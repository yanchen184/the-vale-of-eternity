/**
 * 伺服器版 `@/lib/firebase`：遊戲服務以帶 gameServer claim 的身分連資料庫，
 * 伺服器專用規則只允許這個身分寫入。
 */
import { getApps, initializeApp as initializeAdmin } from 'firebase-admin/app'
import { getAuth as getAdminAuth } from 'firebase-admin/auth'
import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, signInWithCustomToken } from 'firebase/auth'
import { connectDatabaseEmulator, getDatabase } from 'firebase/database'

export const GAME_SERVER_UID = 'game-server'

const projectId = process.env.GCLOUD_PROJECT
const databaseEmulator = process.env.FIREBASE_DATABASE_EMULATOR_HOST

/** emulator 的規則只套用在預設實例 `<project>-default-rtdb`；正式環境用 .env.<project> 的 DATABASE_URL。 */
const databaseURL = databaseEmulator ? `https://${projectId}-default-rtdb.firebaseio.com` : process.env.DATABASE_URL
if (!databaseURL) throw new Error('缺少 DATABASE_URL')

const app = initializeApp({ apiKey: process.env.WEB_API_KEY, projectId, databaseURL }, 'game-server')

export const auth = getAuth(app)
export const database = getDatabase(app)

const authEmulator = process.env.FIREBASE_AUTH_EMULATOR_HOST
if (authEmulator) connectAuthEmulator(auth, `http://${authEmulator}`, { disableWarnings: true })
if (databaseEmulator) {
  const [host, port] = databaseEmulator.split(':')
  connectDatabaseEmulator(database, host, Number(port))
}

let signingIn: Promise<unknown> | null = null

/** 第一次處理動作前以 custom token 登入；之後由 SDK 自行更新 token。 */
export function ensureServerSignedIn(): Promise<unknown> {
  if (auth.currentUser) return Promise.resolve()
  signingIn ??= (async () => {
    if (getApps().length === 0) initializeAdmin()
    const token = await getAdminAuth().createCustomToken(GAME_SERVER_UID, { gameServer: true })
    await signInWithCustomToken(auth, token)
  })().catch(error => {
    signingIn = null
    throw error
  })
  return signingIn
}

export default app