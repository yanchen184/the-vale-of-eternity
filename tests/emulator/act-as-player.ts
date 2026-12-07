/**
 * 讓服務方法以參數裡的玩家身分送出，規則照正式環境檢查。
 * 測試玩家 id 一律是 `p` 加數字（p0..p3），外人用 `outsider`；另外也認 registerLobbyPlayer 登記過的大廳帳號。
 *
 * 每位玩家各有一條連線與房間訂閱，別人的寫入要等伺服器推過來才進快取。
 * 呼叫前先讀一個不在房間訂閱範圍內的路徑（會真的問伺服器）：同一條連線的回應排在先前的推送之後，
 * 讀完時這位玩家的快取已包含之前所有已確認的寫入。
 */
import { get, ref } from 'firebase/database'
import { actAs, database, isLobbyPlayer } from './firebase'
import { multiplayerGameService } from '@/services/multiplayer-game'

const TEST_PLAYER = /^(p\d+|outsider)$/

const service = multiplayerGameService as unknown as Record<string, unknown>
const prototype = Object.getPrototypeOf(multiplayerGameService) as object

async function catchUp(): Promise<void> {
  await get(ref(database, 'roomCodes/syncBarrier'))
}

for (const name of Object.getOwnPropertyNames(prototype)) {
  const method = service[name]
  if (name === 'constructor' || typeof method !== 'function') continue
  const playerOf = (args: unknown[]) => args.find((arg): arg is string => typeof arg === 'string' && (TEST_PLAYER.test(arg) || isLobbyPlayer(arg)))
  if (method.constructor.name !== 'AsyncFunction') {
    service[name] = function (this: unknown, ...args: unknown[]) {
      const playerId = playerOf(args)
      if (playerId) actAs(playerId)
      return (method as (...a: unknown[]) => unknown).apply(multiplayerGameService, args)
    }
    continue
  }
  service[name] = async function (this: unknown, ...args: unknown[]) {
    const playerId = playerOf(args)
    if (playerId) actAs(playerId)
    await catchUp()
    if (playerId) actAs(playerId)
    return (method as (...a: unknown[]) => unknown).apply(multiplayerGameService, args)
  }
}
