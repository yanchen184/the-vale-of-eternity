/** 畫面測試的測試大廳與對局伺服器位置；VALE_UI_LOBBY_PORT、VALE_UI_GAME_PORT 可改埠，預設 8799、5199。 */
const LOBBY_PORT = process.env.VALE_UI_LOBBY_PORT || '8799'
const GAME_PORT = process.env.VALE_UI_GAME_PORT || '5199'

export const UI_LOBBY_PORT = LOBBY_PORT
export const UI_GAME_PORT = GAME_PORT
export const UI_LOBBY_ORIGIN = `http://localhost:${LOBBY_PORT}`
export const UI_GAME_ORIGIN = `http://localhost:${GAME_PORT}`
