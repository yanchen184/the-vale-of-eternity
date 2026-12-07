/**
 * 多人模式的資料庫身分：Firebase 匿名登入。
 * database.rules.json 以 auth.uid 比對 playerId，用戶端無法改用別人的 id 寫入。
 * 玩家是誰由遊戲王大廳決定（見 lobby.ts）；大廳帳號與匿名 uid 之間沒有伺服器端綁定。
 */
import { signInAnonymously, signOut } from 'firebase/auth'
import { auth } from '@/lib/firebase'
import { lobbyLogout } from './lobby'

/** 回傳目前瀏覽器的玩家 id；尚未登入時先匿名登入。 */
export async function ensureSignedIn(): Promise<string> {
  await auth.authStateReady()
  if (auth.currentUser) return auth.currentUser.uid
  const { user } = await signInAnonymously(auth)
  return user.uid
}

/** 登出大廳與本遊戲；大廳登出失敗不影響本遊戲登出。登出後下一位大廳帳號會拿到新的匿名 uid。 */
export async function signOutLobby(): Promise<void> {
  try {
    await lobbyLogout()
  } catch (error) {
    console.warn('大廳登出失敗', error)
  }
  await signOut(auth)
}
