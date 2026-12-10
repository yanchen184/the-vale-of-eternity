/**
 * 對局伺服器的授權與執行，不依賴 Workers 執行環境（Node 測試可直接用）。
 * 動作：白名單內的 multiplayerGameService 方法，逐一執行；呼叫者身分是驗過的大廳帳號。
 * 讀取：只能讀自己所在房間（games/<gameId>/players/<自己的 id> 存在）的 games/<gameId> 底下。
 */
import { database } from '@/lib/database'
import { READ_DENIED, type QuerySpec } from '@/lib/db'
import type { MemoryBackend } from '@/lib/db-memory'
import { GAME_ACTIONS, isGameAction, type GameActionSpec } from '@/services/game-actions'
import { assertNoHunterWait, multiplayerGameService, type HunterDiscardState } from '@/services/multiplayer-game'

export interface Account {
  id: string
  name: string
}

export class GameServerError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'GameServerError'
  }
}

type ServiceMethod = (...args: unknown[]) => Promise<unknown>

const GAME_ID_PATTERN = /^[A-Za-z0-9_-]+$/
const PATH_SEGMENT_PATTERN = /^[A-Za-z0-9_-]+$/
const MAX_LIMIT = 1000

/** JSON 把陣列內的 undefined 編碼成 null，這裡還原；物件內值為 null 的鍵移除。 */
export function nullToUndefined(value: unknown): unknown {
  if (value === null) return undefined
  if (Array.isArray(value)) return value.map(nullToUndefined)
  if (typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([, v]) => v !== null)
        .map(([k, v]) => [k, nullToUndefined(v)])
    )
  }
  return value
}

/** 檢查路徑格式，回傳路徑段；格式不符時丟錯。 */
function pathSegments(path: unknown): string[] {
  if (typeof path !== 'string') throw new GameServerError('路徑格式錯誤')
  const segments = path.split('/').filter(Boolean)
  if (segments.length === 0 || !segments.every(segment => PATH_SEGMENT_PATTERN.test(segment))) {
    throw new GameServerError('路徑格式錯誤')
  }
  return segments
}

/** 檢查查詢參數，只接受 orderByChild（路徑）與 limitToLast（1–1000 的整數）。 */
export function parseQuery(query: unknown): QuerySpec | undefined {
  if (query === undefined || query === null) return undefined
  if (typeof query !== 'object') throw new GameServerError('查詢格式錯誤')
  const { orderByChild, limitToLast, ...rest } = query as Record<string, unknown>
  if (Object.keys(rest).length > 0) throw new GameServerError('查詢格式錯誤')
  const spec: QuerySpec = {}
  if (orderByChild !== undefined) {
    if (typeof orderByChild !== 'string' || !orderByChild.split('/').every(s => PATH_SEGMENT_PATTERN.test(s))) {
      throw new GameServerError('查詢格式錯誤')
    }
    spec.orderByChild = orderByChild
  }
  if (limitToLast !== undefined) {
    if (typeof limitToLast !== 'number' || !Number.isInteger(limitToLast) || limitToLast < 1 || limitToLast > MAX_LIMIT) {
      throw new GameServerError('查詢格式錯誤')
    }
    spec.limitToLast = limitToLast
  }
  return spec
}

export class GameServer {
  private queue: Promise<unknown> = Promise.resolve()

  /** afterAction 在每個動作結束後（不論成功與否）執行，用來把資料寫回儲存。 */
  constructor(
    private readonly backend: MemoryBackend,
    private readonly afterAction: () => void = () => backend.flush()
  ) {
    database.use(backend)
  }

  private isMember(account: Account, gameId: string): boolean {
    return this.backend.readNow(`games/${gameId}/players/${account.id}`) !== null
  }

  /** 讀取 path 的現值；沒有權限時丟 GameServerError。 */
  read(account: Account, path: unknown, query?: unknown): unknown {
    const segments = pathSegments(path)
    const spec = parseQuery(query)
    if (segments[0] !== 'games' || segments.length < 2 || !this.isMember(account, segments[1])) {
      throw new GameServerError(READ_DENIED)
    }
    return this.backend.readNow(segments.join('/'), spec)
  }

  /** gameId 獵人等待到期的時間戳；沒有等待時為 null。 */
  hunterDeadline(gameId: string): number | null {
    const deadline = this.backend.readNow(`games/${gameId}/hunterDiscard/deadline`)
    return typeof deadline === 'number' ? deadline : null
  }

  /** 獵人等待到期時自動棄第一張；跟遊戲動作排同一個佇列。回傳是否已處理。 */
  expireHunterDiscard(gameId: string, now: number = Date.now()): Promise<boolean> {
    const run = this.queue.then(async () => {
      try {
        return await multiplayerGameService.expireHunterDiscard(gameId, now)
      } finally {
        this.afterAction()
      }
    })
    this.queue = run.catch(() => undefined)
    return run
  }

  /** 執行一個遊戲動作；同一時間只執行一個，回傳服務方法的回傳值（undefined 轉成 null）。 */
  runAction(account: Account, request: { method?: unknown; args?: unknown }): Promise<unknown> {
    const run = this.queue.then(() => this.execute(account, request))
    this.queue = run.catch(() => undefined)
    return run
  }

  private async execute(account: Account, { method, args }: { method?: unknown; args?: unknown }): Promise<unknown> {
    if (!isGameAction(method)) throw new GameServerError('不支援的動作')
    if (!Array.isArray(args)) throw new GameServerError('參數必須是陣列')
    const params = args.map(nullToUndefined)

    const spec: GameActionSpec = GAME_ACTIONS[method]
    if (spec.name !== undefined) params[spec.name] = account.name
    if (spec.player !== null && params[spec.player] !== account.id) {
      throw new GameServerError('只能以自己的身分行動')
    }
    if (spec.room) {
      const gameId = params[0]
      if (typeof gameId !== 'string' || !GAME_ID_PATTERN.test(gameId)) throw new GameServerError('房間代碼格式錯誤')
      if (!this.isMember(account, gameId)) throw new GameServerError('不是這個房間的玩家')
      if (!spec.hunterWait) {
        const hunterDiscard = this.backend.readNow(`games/${gameId}/hunterDiscard`) as HunterDiscardState | null
        const players = this.backend.readNow(`games/${gameId}/players`) as Parameters<typeof assertNoHunterWait>[0]['players']
        try {
          assertNoHunterWait({ hunterDiscard, players: players ?? undefined })
        } catch (error) {
          throw new GameServerError(error instanceof Error ? error.message : String(error))
        }
      }
    }

    const handler = (multiplayerGameService as unknown as Record<string, ServiceMethod>)[method]
    try {
      const result = await handler.apply(multiplayerGameService, params)
      return result ?? null
    } catch (error) {
      throw new GameServerError(error instanceof Error ? error.message : String(error))
    } finally {
      this.afterAction()
    }
  }
}
