/**
 * 全部對局共用一個 Durable Object：資料存在它的 SQLite（nodes 表，一列是一個 games/<id> 或 roomCodes/<code>），
 * 用戶端以 WebSocket 連線，第一則訊息必須是大廳票證（hello），驗過且 jti 沒用過才能動作、讀取、訂閱。
 * WebSocket 走 Hibernation API；每條連線的帳號與訂閱存在 attachment，喚醒後照樣可用。
 * 獵人等待被指定的玩家選牌時，到期時間存在 deadlines 表，用 Durable Object alarm 到期自動棄牌。
 */
import { DurableObject } from 'cloudflare:workers'
import { MemoryBackend, type Persistence } from '@/lib/db-memory'
import { GameServer, GameServerError, parseQuery, type Account } from './game-server'
import { createLobbyVerifier, DEFAULT_LOBBY_ORIGIN, TicketError, type LobbyVerifier } from './lobby-ticket'
import { TicketLedger } from './ticket-ledger'

export interface Env {
  ASSETS: Fetcher
  GAME_ROOM: DurableObjectNamespace<GameRoom>
  LOBBY_ORIGIN?: string
  ALLOWED_ORIGINS?: string
}

interface Attachment {
  account: Account | null
  subs: Record<string, { path: string; query?: unknown }>
}

type ClientMessage =
  | { type: 'hello'; ticket?: unknown }
  | { type: 'action'; id?: unknown; method?: unknown; args?: unknown }
  | { type: 'sub'; id?: unknown; path?: unknown; query?: unknown }
  | { type: 'unsub'; id?: unknown }
  | { type: 'get'; id?: unknown; path?: unknown; query?: unknown }

export const MAX_MESSAGE_BYTES = 64 * 1024
const MAX_SUBSCRIPTIONS = 20
const REQUEST_ID_PATTERN = /^[A-Za-z0-9_-]{1,32}$/

const errorMessage = (error: unknown) => (error instanceof GameServerError || error instanceof TicketError ? error.message : '伺服器錯誤')

export class GameRoom extends DurableObject<Env> {
  protected readonly backend: MemoryBackend
  private readonly server: GameServer
  private readonly verifier: LobbyVerifier
  private readonly tickets: TicketLedger
  /** 每條連線每個訂閱上次送出的值（JSON），只用來省掉重複推送；喚醒後清空不影響正確性。 */
  private readonly lastSent = new WeakMap<WebSocket, Map<string, string>>()

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    const sql = ctx.storage.sql
    sql.exec('CREATE TABLE IF NOT EXISTS nodes (key TEXT PRIMARY KEY, json TEXT NOT NULL)')
    sql.exec('CREATE TABLE IF NOT EXISTS deadlines (game_id TEXT PRIMARY KEY, at INTEGER NOT NULL)')
    const persistence: Persistence = {
      load: key => {
        const row = sql.exec<{ json: string }>('SELECT json FROM nodes WHERE key = ?', key).toArray()[0]
        return row ? JSON.parse(row.json) : null
      },
      save: (key, value) => {
        if (value === null) sql.exec('DELETE FROM nodes WHERE key = ?', key)
        else sql.exec('INSERT OR REPLACE INTO nodes (key, json) VALUES (?, ?)', key, JSON.stringify(value))
      },
    }
    this.backend = new MemoryBackend(persistence)
    this.server = new GameServer(this.backend)
    this.verifier = createLobbyVerifier(env.LOBBY_ORIGIN || DEFAULT_LOBBY_ORIGIN)
    this.tickets = new TicketLedger(sql)
  }

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('需要 WebSocket', { status: 426 })
    const { 0: client, 1: socket } = new WebSocketPair()
    this.ctx.acceptWebSocket(socket)
    socket.serializeAttachment({ account: null, subs: {} } satisfies Attachment)
    return new Response(null, { status: 101, webSocket: client })
  }

  async webSocketMessage(socket: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    const text = typeof raw === 'string' ? raw : new TextDecoder().decode(raw)
    if (text.length > MAX_MESSAGE_BYTES) return this.fail(socket, '訊息太大')
    let message: ClientMessage
    try {
      message = JSON.parse(text)
    } catch {
      return this.fail(socket, '訊息格式錯誤')
    }
    if (message === null || typeof message !== 'object') return this.fail(socket, '訊息格式錯誤')

    const attachment = socket.deserializeAttachment() as Attachment
    if (message.type === 'hello') return this.hello(socket, attachment, message.ticket)
    const account = attachment.account
    if (!account) return this.fail(socket, '尚未登入')
    if (typeof message.id !== 'string' || !REQUEST_ID_PATTERN.test(message.id)) return this.fail(socket, '訊息格式錯誤')
    const id = message.id

    switch (message.type) {
      case 'action': {
        let reply: { ok: true; value: unknown } | { ok: false; error: string }
        try {
          reply = { ok: true, value: await this.server.runAction(account, { method: message.method, args: message.args }) }
        } catch (error) {
          reply = { ok: false, error: errorMessage(error) }
        }
        // 先推送訂閱的新值再回覆結果：用戶端收到結果時，畫面上的資料已包含這次動作
        this.broadcast()
        this.send(socket, { type: 'result', id, ...reply })
        const gameId = Array.isArray(message.args) ? message.args[0] : undefined
        if (typeof gameId === 'string') await this.syncDeadline(gameId)
        return
      }
      case 'get':
        try {
          this.send(socket, { type: 'result', id, ok: true, value: this.server.read(account, message.path, message.query) })
        } catch (error) {
          this.send(socket, { type: 'result', id, ok: false, error: errorMessage(error) })
        }
        return
      case 'sub':
        return this.subscribe(socket, attachment, account, id, message.path, message.query)
      case 'unsub': {
        const { [id]: _removed, ...subs } = attachment.subs
        socket.serializeAttachment({ ...attachment, subs } satisfies Attachment)
        this.lastSent.get(socket)?.delete(id)
        return
      }
      default:
        return this.fail(socket, '不支援的訊息')
    }
  }

  /** 依 gameId 目前的獵人等待更新 deadlines 表，並把 alarm 排到最早的到期時間。 */
  private async syncDeadline(gameId: string): Promise<void> {
    const sql = this.ctx.storage.sql
    const at = this.server.hunterDeadline(gameId)
    if (at === null) sql.exec('DELETE FROM deadlines WHERE game_id = ?', gameId)
    else sql.exec('INSERT OR REPLACE INTO deadlines (game_id, at) VALUES (?, ?)', gameId, at)
    await this.scheduleAlarm()
  }

  private async scheduleAlarm(): Promise<void> {
    const row = this.ctx.storage.sql.exec<{ at: number | null }>('SELECT MIN(at) AS at FROM deadlines').toArray()[0]
    if (row?.at == null) await this.ctx.storage.deleteAlarm()
    else await this.ctx.storage.setAlarm(row.at)
  }

  /** 到期的獵人等待：被指定的玩家逾時或斷線，自動棄第一張候選牌。 */
  async alarm(): Promise<void> {
    const now = Date.now()
    const due = this.ctx.storage.sql
      .exec<{ game_id: string }>('SELECT game_id FROM deadlines WHERE at <= ?', now)
      .toArray()
    for (const { game_id: gameId } of due) {
      await this.server.expireHunterDiscard(gameId, now)
      const at = this.server.hunterDeadline(gameId)
      if (at === null) this.ctx.storage.sql.exec('DELETE FROM deadlines WHERE game_id = ?', gameId)
      else this.ctx.storage.sql.exec('INSERT OR REPLACE INTO deadlines (game_id, at) VALUES (?, ?)', gameId, at)
    }
    if (due.length > 0) this.broadcast()
    await this.scheduleAlarm()
  }

  private async hello(socket: WebSocket, attachment: Attachment, ticket: unknown): Promise<void> {
    if (attachment.account) return this.fail(socket, '已經登入')
    try {
      const player = await this.verifier.verify(ticket)
      if (!this.tickets.consume(player.ticket.id, player.ticket.expiresAt)) throw new TicketError('票證已使用過')
      const account: Account = { id: player.id, name: player.name }
      socket.serializeAttachment({ account, subs: {} } satisfies Attachment)
      this.send(socket, { type: 'welcome', player: account })
    } catch (error) {
      this.fail(socket, errorMessage(error))
    }
  }

  private subscribe(socket: WebSocket, attachment: Attachment, account: Account, id: string, path: unknown, query: unknown): void {
    if (!(id in attachment.subs) && Object.keys(attachment.subs).length >= MAX_SUBSCRIPTIONS) {
      return this.send(socket, { type: 'subError', id, error: '訂閱數量過多' })
    }
    let value: unknown
    try {
      parseQuery(query)
      value = this.server.read(account, path, query)
    } catch (error) {
      return this.send(socket, { type: 'subError', id, error: errorMessage(error) })
    }
    const subs = { ...attachment.subs, [id]: { path: path as string, ...(query == null ? {} : { query }) } }
    socket.serializeAttachment({ ...attachment, subs } satisfies Attachment)
    this.pushValue(socket, id, value)
  }

  private pushValue(socket: WebSocket, id: string, value: unknown): void {
    const serialized = JSON.stringify(value ?? null)
    const sent = this.lastSent.get(socket) ?? new Map<string, string>()
    this.lastSent.set(socket, sent)
    if (sent.get(id) === serialized) return
    sent.set(id, serialized)
    this.send(socket, { type: 'value', id, value: value ?? null })
  }

  /** 動作後重算每條連線的訂閱，值有變才送；已失去讀取權限的訂閱改送 subError 並移除。 */
  protected broadcast(): void {
    for (const socket of this.ctx.getWebSockets()) {
      const attachment = socket.deserializeAttachment() as Attachment
      if (!attachment.account) continue
      let subs = attachment.subs
      for (const [id, sub] of Object.entries(attachment.subs)) {
        try {
          this.pushValue(socket, id, this.server.read(attachment.account, sub.path, sub.query))
        } catch (error) {
          this.send(socket, { type: 'subError', id, error: errorMessage(error) })
          const { [id]: _removed, ...rest } = subs
          subs = rest
          this.lastSent.get(socket)?.delete(id)
        }
      }
      if (subs !== attachment.subs) socket.serializeAttachment({ ...attachment, subs } satisfies Attachment)
    }
  }

  private send(socket: WebSocket, message: unknown): void {
    try {
      socket.send(JSON.stringify(message))
    } catch {
      // 連線已關閉時 send 會丟錯，忽略即可，webSocketClose 會清理
    }
  }

  private fail(socket: WebSocket, error: string): void {
    this.send(socket, { type: 'error', error })
    socket.close(1008, 'policy violation')
  }

  async webSocketClose(socket: WebSocket, code: number): Promise<void> {
    this.lastSent.delete(socket)
    try {
      socket.close(code === 1005 ? 1000 : code, 'closed')
    } catch {
      // 已關閉
    }
  }
}
