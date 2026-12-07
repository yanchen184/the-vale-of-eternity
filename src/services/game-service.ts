/**
 * 頁面使用的多人遊戲服務：白名單內的動作送到對局伺服器執行，其餘（訂閱、讀取、計分）在瀏覽器執行，
 * 讀取經 gameConnection 向伺服器取資料。
 */
import { multiplayerGameService as localService } from './multiplayer-game'
import { createRemoteGameService } from './game-actions'
import { gameConnection } from './game-connection'

export const multiplayerGameService = createRemoteGameService(localService, request => gameConnection.action(request))
