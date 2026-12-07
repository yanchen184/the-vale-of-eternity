/**
 * 測試用的多人服務：白名單內的動作經 GameServer 執行，呼叫者是參數裡的 playerId；
 * 沒有 playerId 參數的動作由 p0 送出。其他匯出與 @/services/multiplayer-game 相同。
 */
import { multiplayerGameService as local } from '@/services/multiplayer-game'
import { GAME_ACTIONS, createRemoteGameService } from '@/services/game-actions'
import { callAs } from './harness'

export * from '@/services/multiplayer-game'

export const multiplayerGameService = createRemoteGameService(local, request => {
  const index = GAME_ACTIONS[request.method].player
  const id = index === null ? 'p0' : request.args[index]
  return callAs(typeof id === 'string' ? id : 'p0')(request)
})
