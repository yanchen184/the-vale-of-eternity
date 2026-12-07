/**
 * 多人模式的玩家身分：對局伺服器驗過大廳票證後回傳的大廳帳號 id。
 * 伺服器以這個 id 檢查每個動作的 playerId，用戶端無法改用別人的身分。
 */
import { gameConnection } from './game-connection'
import { lobbyLogout } from './lobby'

/** 回傳目前大廳帳號的玩家 id；尚未連上對局伺服器時先連線登入。 */
export async function ensureSignedIn(): Promise<string> {
  return (await gameConnection.connect()).id
}

/** 登出大廳並關閉對局連線；大廳登出失敗不影響關閉連線。 */
export async function signOutLobby(): Promise<void> {
  try {
    await lobbyLogout()
  } catch (error) {
    console.warn('大廳登出失敗', error)
  }
  gameConnection.close()
}
