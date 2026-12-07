/**
 * 多人模式的玩家身分：Firebase 匿名登入，或遊戲王大廳帳號（uid 為 lobby-<大廳 id>）。
 * database.rules.json 以 auth.uid 比對 playerId，用戶端無法改用別人的 id 寫入。
 */
import { signInAnonymously, signInWithCustomToken, signOut } from 'firebase/auth'
import { httpsCallable } from 'firebase/functions'
import { auth, functions } from '@/lib/firebase'
import { lobbyLogout, lobbyTicket } from './lobby'

/** 回傳目前瀏覽器的玩家 id；尚未登入時先匿名登入。 */
export async function ensureSignedIn(): Promise<string> {
  await auth.authStateReady()
  if (auth.currentUser) return auth.currentUser.uid
  const { user } = await signInAnonymously(auth)
  return user.uid
}

interface LobbyLoginResult {
  token: string
  uid: string
  name: string
}

/** 以大廳帳號登入：大廳票證經 `lobbyLogin` 換成自訂 token。回傳 uid 與大廳暱稱。 */
export async function signInWithLobby(): Promise<{ uid: string; name: string }> {
  const ticket = await lobbyTicket()
  const { data } = await httpsCallable<{ ticket: string }, LobbyLoginResult>(functions, 'lobbyLogin')({ ticket })
  await signInWithCustomToken(auth, data.token)
  return { uid: data.uid, name: data.name }
}

/** 登出大廳與本遊戲；大廳登出失敗不影響本遊戲登出。 */
export async function signOutLobby(): Promise<void> {
  try {
    await lobbyLogout()
  } catch (error) {
    console.warn('大廳登出失敗', error)
  }
  await signOut(auth)
}

/** 目前登入的大廳暱稱（自訂 token 的 lobbyName claim）；非大廳帳號回傳 null。 */
export async function currentLobbyName(): Promise<string | null> {
  await auth.authStateReady()
  const user = auth.currentUser
  if (!user) return null
  const { claims } = await user.getIdTokenResult()
  return claims.lobby === true && typeof claims.lobbyName === 'string' ? claims.lobbyName : null
}
