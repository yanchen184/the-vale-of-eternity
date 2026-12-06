/**
 * 測試用的 `@/lib/firebase`：只連本機 RTDB 與 Auth emulator。
 * 沒有 FIREBASE_DATABASE_EMULATOR_HOST 就直接失敗，不會退回正式資料庫。
 */
import { initializeApp, type FirebaseApp } from 'firebase/app'
import { connectAuthEmulator, getAuth } from 'firebase/auth'
import { connectDatabaseEmulator, getDatabase, type Database } from 'firebase/database'
import { connectFunctionsEmulator, getFunctions } from 'firebase/functions'

const PROJECT_ID = 'demo-voe'
/** firebase.json 的 database.rules 只套用在預設實例 `<project>-default-rtdb`。 */
const DATABASE_NAMESPACE = `${PROJECT_ID}-default-rtdb`

function parseHost(value: string | undefined, name: string): [string, number] {
  const match = /^(127\.0\.0\.1|localhost):(\d+)$/.exec(value ?? '')
  if (!match) throw new Error(`只能在本機 emulator 上執行：缺少 ${name}`)
  return [match[1], Number(match[2])]
}

const [dbHost, dbPort] = parseHost(import.meta.env.VITE_RTDB_EMULATOR_HOST, 'FIREBASE_DATABASE_EMULATOR_HOST')
const authEmulatorHost = import.meta.env.VITE_AUTH_EMULATOR_HOST

function createApp(name?: string): FirebaseApp {
  const options = { projectId: PROJECT_ID, apiKey: 'demo-key', databaseURL: `http://${dbHost}:${dbPort}?ns=${DATABASE_NAMESPACE}` }
  return name ? initializeApp(options, name) : initializeApp(options)
}

type MockToken = { sub: string; lobby?: boolean; lobbyName?: string }

function connectDatabase(app: FirebaseApp, mockUserToken?: string | MockToken): Database {
  const db = getDatabase(app)
  connectDatabaseEmulator(db, dbHost, dbPort, mockUserToken ? { mockUserToken } : {})
  return db
}

const app = createApp()

export const auth = getAuth(app)
if (authEmulatorHost) {
  const [authHost, authPort] = parseHost(authEmulatorHost, 'FIREBASE_AUTH_EMULATOR_HOST')
  connectAuthEmulator(auth, `http://${authHost}:${authPort}`, { disableWarnings: true })
}

export const functions = getFunctions(app, 'asia-southeast1')
const functionsEmulatorHost = import.meta.env.VITE_FUNCTIONS_EMULATOR_HOST
if (functionsEmulatorHost) {
  const [functionsHost, functionsPort] = parseHost(functionsEmulatorHost, 'FIREBASE_FUNCTIONS_EMULATOR_HOST')
  connectFunctionsEmulator(functions, functionsHost, functionsPort)
}

/** 瀏覽器內由匿名登入帶身分；Node 測試由 actAs 切換。 */
export let database: Database = connectDatabase(app)

/** 不受規則限制的連線，只給測試佈置與讀取狀態用。 */
export const adminDatabase: Database = connectDatabase(createApp('admin'), 'owner')

/** 沒有登入的連線。 */
export const guestDatabase: Database = connectDatabase(createApp('guest'))

const identities = new Map<string, Database>()
const lobbyPlayers = new Map<string, string>()

/** 登記後，actAs(uid) 一律以大廳帳號（暱稱 lobbyName）送出。 */
export function registerLobbyPlayer(uid: string, lobbyName: string): void {
  lobbyPlayers.set(uid, lobbyName)
}

export function isLobbyPlayer(uid: string): boolean {
  return lobbyPlayers.has(uid)
}

/** registerLobbyPlayer 登記的大廳暱稱；不是大廳帳號時為 undefined。 */
export function lobbyNameOf(uid: string): string | undefined {
  return lobbyPlayers.get(uid)
}

/** 之後的 `database` 操作都以 uid 身分送出（emulator 的 mock token）。 */
export function actAs(uid: string): void {
  const lobbyName = lobbyPlayers.get(uid)
  if (lobbyName !== undefined) {
    actAsLobby(uid, lobbyName)
    return
  }
  let db = identities.get(uid)
  if (!db) {
    db = connectDatabase(createApp(`uid:${uid}`), { sub: uid })
    identities.set(uid, db)
  }
  database = db
}

/** 以大廳帳號的身分送出：token 帶 `lobby: true` 與大廳暱稱 `lobbyName`。 */
export function actAsLobby(uid: string, lobbyName: string): void {
  const key = `lobby:${uid}:${lobbyName}`
  let db = identities.get(key)
  if (!db) {
    db = connectDatabase(createApp(key), { sub: uid, lobby: true, lobbyName })
    identities.set(key, db)
  }
  database = db
}

export default app
