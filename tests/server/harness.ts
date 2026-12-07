/**
 * 測試在同一個行程內跑對局伺服器：資料在記憶體（MemoryBackend），動作經 worker 的 GameServer 授權後執行。
 * 請求與回應都先轉成 JSON 再還原，與 WebSocket 上傳送的內容相同。
 */
import { database } from '@/lib/database'
import { MemoryBackend } from '@/lib/db-memory'
import type { GameActionRequest } from '@/services/game-actions'
import { GameServer, type Account } from '../../worker/game-server'

export const backend = new MemoryBackend()
export const server = new GameServer(backend)

/** 不經授權直接讀寫記憶體資料，只給測試佈置與讀取狀態用。 */
export const adminDatabase = database

const lobbyNames = new Map<string, string>()

/** 登記大廳帳號的暱稱；沒登記的測試玩家（p0、p1…）暱稱是 id 的大寫（P0、P1…）。 */
export function registerLobbyPlayer(id: string, name: string): void {
  lobbyNames.set(id, name)
}

export function accountOf(id: string): Account {
  return { id, name: lobbyNames.get(id) ?? id.toUpperCase() }
}

const wire = <T>(value: T): T => (value === undefined ? value : JSON.parse(JSON.stringify(value)))

/** 以 id 的大廳帳號送出一個遊戲動作。 */
export function callAs(id: string): (request: GameActionRequest) => Promise<unknown> {
  return async request => wire(await server.runAction(accountOf(id), wire(request)))
}

/** 以 id 的大廳帳號讀取，與 WebSocket 的 get 相同的權限檢查。 */
export function readAs(id: string, path: string): unknown {
  return wire(server.read(accountOf(id), path))
}
