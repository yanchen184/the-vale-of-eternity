/**
 * 多人模式的玩家身分：Firebase 匿名登入的 uid。
 * database.rules.json 以 auth.uid 比對 playerId，用戶端無法改用別人的 id 寫入。
 */
import { signInAnonymously } from 'firebase/auth'
import { auth } from '@/lib/firebase'

/** 回傳目前瀏覽器的玩家 id；尚未登入時先匿名登入。 */
export async function ensureSignedIn(): Promise<string> {
  await auth.authStateReady()
  if (auth.currentUser) return auth.currentUser.uid
  const { user } = await signInAnonymously(auth)
  return user.uid
}