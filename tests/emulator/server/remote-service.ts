/**
 * 伺服器模式測試用的 `@/services/multiplayer-game`：白名單內的動作經 `gameAction` 執行，
 * 呼叫者是參數裡的 playerId；沒有 playerId 參數的動作由 p0 送出。
 * 讀取類方法以 p0 身分直接讀資料庫。
 */
import { actAs } from '../firebase'
import { multiplayerGameService as local } from '../../../src/services/multiplayer-game'
import { GAME_ACTIONS, createRemoteGameService } from '@/services/game-actions'
import { callerFor } from './callers'

export * from '../../../src/services/multiplayer-game'

actAs('p0')

export const multiplayerGameService = createRemoteGameService(local, request => {
  const index = GAME_ACTIONS[request.method].player
  const uid = index === null ? 'p0' : request.args[index]
  return callerFor(typeof uid === 'string' ? uid : null)(request)
})