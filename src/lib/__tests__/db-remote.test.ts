/** RemoteConnection 以假 WebSocket 驗證：登入、請求回覆、斷線時進行中的請求失敗、重連後重新訂閱。 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RemoteConnection } from '../db-remote'

class FakeSocket {
  readyState: number = WebSocket.CONNECTING
  readonly sent: Record<string, unknown>[] = []
  private readonly listeners = new Map<string, ((event: { data?: unknown }) => void)[]>()

  addEventListener(type: string, listener: (event: { data?: unknown }) => void): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener])
  }

  send(data: string): void {
    this.sent.push(JSON.parse(data))
  }

  close(): void {
    if (this.readyState === WebSocket.CLOSED) return
    this.readyState = WebSocket.CLOSED
    queueMicrotask(() => this.emit('close'))
  }

  open(): void {
    this.readyState = WebSocket.OPEN
    this.emit('open')
  }

  receive(message: unknown): void {
    this.emit('message', { data: JSON.stringify(message) })
  }

  serverClose(): void {
    this.readyState = WebSocket.CLOSED
    this.emit('close')
  }

  private emit(type: string, event: { data?: unknown } = {}): void {
    for (const listener of this.listeners.get(type) ?? []) listener(event)
  }
}

const flush = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve()
}

function setup() {
  const sockets: FakeSocket[] = []
  let tickets = 0
  const connection = new RemoteConnection({
    url: 'ws://test/api/ws',
    ticket: async () => `ticket-${++tickets}`,
    createSocket: () => {
      const socket = new FakeSocket()
      sockets.push(socket)
      return socket as unknown as WebSocket
    },
  })
  const welcome = async (socket: FakeSocket) => {
    socket.open()
    socket.receive({ type: 'welcome', player: { id: 'p1', name: '甲' } })
    await flush()
  }
  return { connection, sockets, welcome }
}

describe('RemoteConnection', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('動作在伺服器回覆 result 後完成', async () => {
    const { connection, sockets, welcome } = setup()
    const result = connection.action({ method: 'returnCoinToBank', args: ['g', 'p1', 'ONE'] } as never)
    await flush()
    await welcome(sockets[0])
    const sent = sockets[0].sent.find(m => m.type === 'action')!
    sockets[0].receive({ type: 'result', id: sent.id, ok: true, value: null })
    await expect(result).resolves.toBeNull()
  })

  it('送出後斷線：進行中的動作以連線中斷失敗', async () => {
    const { connection, sockets, welcome } = setup()
    connection.subscribe('games/g', undefined, () => {}, () => {})
    await flush()
    await welcome(sockets[0])
    const result = connection.action({ method: 'returnCoinToBank', args: [] } as never)
    await flush()
    sockets[0].serverClose()
    await expect(result).rejects.toThrow('連線中斷')
  })

  it('登入完成前關閉連線：等待中的連線以連線中斷失敗', async () => {
    const { connection, sockets } = setup()
    const connecting = connection.connect()
    await flush()
    sockets[0].open()
    connection.close()
    await vi.advanceTimersByTimeAsync(0)
    await expect(connecting).rejects.toThrow('連線中斷')
  })

  it('取票證期間連線被關閉：放棄這次連線、不開 socket', async () => {
    let giveTicket!: (ticket: string) => void
    const sockets: FakeSocket[] = []
    const connection = new RemoteConnection({
      url: 'ws://test/api/ws',
      ticket: () => new Promise(resolve => { giveTicket = resolve }),
      createSocket: () => {
        const socket = new FakeSocket()
        sockets.push(socket)
        return socket as unknown as WebSocket
      },
    })
    const connecting = connection.connect()
    connection.close()
    giveTicket('ticket-1')
    await expect(connecting).rejects.toThrow('連線中斷')
    expect(sockets).toHaveLength(0)
  })

  it('斷線後重連並重新訂閱，之後的動作正常完成', async () => {
    const { connection, sockets, welcome } = setup()
    const values: unknown[] = []
    connection.subscribe('games/g', undefined, value => values.push(value), () => {})
    await flush()
    await welcome(sockets[0])
    sockets[0].serverClose()
    await vi.advanceTimersByTimeAsync(1000)
    await welcome(sockets[1])
    expect(sockets[1].sent.filter(m => m.type === 'sub')).toHaveLength(1)
    const result = connection.action({ method: 'returnCoinToBank', args: [] } as never)
    await flush()
    const sent = sockets[1].sent.find(m => m.type === 'action')!
    sockets[1].receive({ type: 'result', id: sent.id, ok: true, value: 1 })
    await expect(result).resolves.toBe(1)
  })
})
