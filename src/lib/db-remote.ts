/**
 * 瀏覽器端連到對局伺服器（Cloudflare Worker 的 /api/ws）的 WebSocket 連線。
 * 連線後第一則訊息送大廳票證，伺服器回 welcome（玩家 id 與暱稱）後才能讀取、訂閱、送出遊戲動作。
 * 資料只能經遊戲動作修改，所以 backend 的 write、update、transaction 一律丟錯。
 * 斷線時進行中的請求以「連線中斷」失敗；仍有訂閱時以新票證重連（1、2、4…最多 10 秒），重連後重新訂閱。
 */
import type { DbBackend, QuerySpec, TransactionOutcome } from './db'
import type { GameActionRequest } from '@/services/game-actions'

export interface RemotePlayer {
  id: string
  name: string
}

interface Pending {
  resolve: (value: unknown) => void
  reject: (error: Error) => void
}

interface RemoteSubscription {
  path: string
  query?: QuerySpec
  onChange: (value: unknown) => void
  onError: (error: Error) => void
}

type ServerMessage =
  | { type: 'welcome'; player: RemotePlayer }
  | { type: 'result'; id: string; ok: boolean; value?: unknown; error?: string }
  | { type: 'value'; id: string; value: unknown }
  | { type: 'subError'; id: string; error: string }
  | { type: 'error'; error: string }

export interface RemoteOptions {
  url: string
  /** 每次連線都要一張新票證（伺服器拒絕用過的 jti）。 */
  ticket: () => Promise<string>
  createSocket?: (url: string) => WebSocket
}

const DISCONNECTED = '連線中斷'
const MAX_BACKOFF_MS = 10_000

export class RemoteConnection {
  private socket: WebSocket | null = null
  private welcome: Promise<RemotePlayer> | null = null
  private player: RemotePlayer | null = null
  private readonly pending = new Map<string, Pending>()
  private readonly subscriptions = new Map<string, RemoteSubscription>()
  private nextId = 0
  private backoff = 1000
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private closed = false
  /** 每次丟棄連線就加一；開到一半的連線發現代數變了就放棄，不留下沒人管的 socket。 */
  private generation = 0

  constructor(private readonly options: RemoteOptions) {}

  /** 連線並登入，回傳伺服器認定的玩家；已連線時直接回傳。 */
  connect(): Promise<RemotePlayer> {
    this.closed = false
    if (!this.welcome) {
      const welcome = this.open()
      this.welcome = welcome
      welcome.catch(() => {
        if (this.welcome === welcome) this.welcome = null
      })
    }
    return this.welcome
  }

  /** 關閉連線、取消重連；之後呼叫 connect 會以新票證重新登入。 */
  close(): void {
    this.closed = true
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer)
    this.reconnectTimer = null
    this.socket?.close(1000, 'closed')
    this.dropConnection()
  }

  action(request: GameActionRequest): Promise<unknown> {
    return this.request({ type: 'action', method: request.method, args: request.args })
  }

  read(path: string, query?: QuerySpec): Promise<unknown> {
    return this.request({ type: 'get', path, ...(query ? { query } : {}) })
  }

  subscribe(path: string, query: QuerySpec | undefined, onChange: (value: unknown) => void, onError: (error: Error) => void): () => void {
    const id = this.newId()
    this.subscriptions.set(id, { path, query, onChange, onError })
    this.connect().then(
      () => this.sendSubscription(id),
      error => this.failSubscription(id, error instanceof Error ? error : new Error(String(error)))
    )
    return () => {
      if (!this.subscriptions.delete(id)) return
      if (this.player) this.send({ type: 'unsub', id })
    }
  }

  readonly backend: DbBackend = {
    read: (path, query) => this.read(path, query),
    write: async () => {
      throw new Error('資料只能經遊戲動作修改')
    },
    update: async () => {
      throw new Error('資料只能經遊戲動作修改')
    },
    transaction: async (): Promise<TransactionOutcome> => {
      throw new Error('資料只能經遊戲動作修改')
    },
    subscribe: (path, query, onChange, onError) => this.subscribe(path, query, onChange, onError),
  }

  private newId(): string {
    this.nextId += 1
    return this.nextId.toString(36)
  }

  private async request(message: Record<string, unknown>): Promise<unknown> {
    await this.connect()
    const id = this.newId()
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      if (!this.send({ ...message, id })) {
        this.pending.delete(id)
        reject(new Error(DISCONNECTED))
      }
    })
  }

  private send(message: Record<string, unknown>): boolean {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) return false
    this.socket.send(JSON.stringify(message))
    return true
  }

  private sendSubscription(id: string): void {
    const subscription = this.subscriptions.get(id)
    if (!subscription) return
    this.send({ type: 'sub', id, path: subscription.path, ...(subscription.query ? { query: subscription.query } : {}) })
  }

  private failSubscription(id: string, error: Error): void {
    const subscription = this.subscriptions.get(id)
    if (!subscription) return
    this.subscriptions.delete(id)
    subscription.onError(error)
  }

  private async open(): Promise<RemotePlayer> {
    const generation = this.generation
    const ticket = await this.options.ticket()
    if (generation !== this.generation) throw new Error(DISCONNECTED)
    const socket = (this.options.createSocket ?? (url => new WebSocket(url)))(this.options.url)
    this.socket = socket
    return new Promise<RemotePlayer>((resolve, reject) => {
      let settled = false
      const settle = (error: Error | null, player?: RemotePlayer) => {
        if (settled) return
        settled = true
        if (error) reject(error)
        else resolve(player!)
      }
      socket.addEventListener('open', () => socket.send(JSON.stringify({ type: 'hello', ticket })))
      socket.addEventListener('message', event => {
        let message: ServerMessage
        try {
          message = JSON.parse(String(event.data))
        } catch {
          return
        }
        if (message.type === 'welcome') {
          if (this.socket !== socket) {
            settle(new Error(DISCONNECTED))
            socket.close(1000, 'closed')
            return
          }
          this.player = message.player
          this.backoff = 1000
          settle(null, message.player)
          for (const id of this.subscriptions.keys()) this.sendSubscription(id)
          return
        }
        if (message.type === 'error') {
          settle(new Error(message.error))
          return
        }
        this.handle(message)
      })
      socket.addEventListener('close', () => {
        settle(new Error(DISCONNECTED))
        if (this.socket !== socket) return
        this.dropConnection()
        this.scheduleReconnect()
      })
    })
  }

  private handle(message: ServerMessage): void {
    if (message.type === 'result') {
      const pending = this.pending.get(message.id)
      if (!pending) return
      this.pending.delete(message.id)
      if (message.ok) pending.resolve(message.value ?? null)
      else pending.reject(new Error(message.error ?? '伺服器錯誤'))
    } else if (message.type === 'value') {
      this.subscriptions.get(message.id)?.onChange(message.value)
    } else if (message.type === 'subError') {
      this.failSubscription(message.id, new Error(message.error))
    }
  }

  private dropConnection(): void {
    this.generation += 1
    this.socket = null
    this.welcome = null
    this.player = null
    for (const pending of this.pending.values()) pending.reject(new Error(DISCONNECTED))
    this.pending.clear()
  }

  private scheduleReconnect(): void {
    if (this.closed || this.subscriptions.size === 0 || this.reconnectTimer) return
    const delay = this.backoff
    this.backoff = Math.min(this.backoff * 2, MAX_BACKOFF_MS)
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      this.connect().catch(() => this.scheduleReconnect())
    }, delay)
  }
}
