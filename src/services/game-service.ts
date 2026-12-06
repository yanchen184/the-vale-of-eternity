/**
 * 頁面使用的多人遊戲服務。
 * VITE_SERVER_ACTIONS=true 時，寫入動作改由 Cloud Function `gameAction` 執行；訂閱與讀取仍直接連資料庫。
 */
import { httpsCallable } from 'firebase/functions'
import { functions } from '@/lib/firebase'
import { multiplayerGameService as localService } from './multiplayer-game'
import { createRemoteGameService, type GameActionRequest } from './game-actions'

export const SERVER_ACTIONS = import.meta.env.VITE_SERVER_ACTIONS === 'true'

const gameAction = httpsCallable<GameActionRequest, unknown>(functions, 'gameAction')

export const multiplayerGameService = SERVER_ACTIONS
  ? createRemoteGameService(localService, request => gameAction(request).then(result => result.data))
  : localService
