/**
 * 每位測試玩家各自登入 Auth emulator，以自己的 ID token 呼叫 `gameAction`。
 * Auth emulator 接受未簽章的 custom token。registerLobbyPlayer 登記過的 uid 帶大廳 claims（lobby、lobbyName）。
 */
import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, signInWithCustomToken, type Auth } from 'firebase/auth'
import { connectFunctionsEmulator, getFunctions, httpsCallable, type HttpsCallable } from 'firebase/functions'
import type { GameActionRequest } from '@/services/game-actions'
import { lobbyNameOf } from '../firebase'
import { currentTestSeed } from '../seeded'

function hostPort(value: string, name: string): [string, number] {
  const match = /^(127\.0\.0\.1|localhost):(\d+)$/.exec(value)
  if (!match) throw new Error(`只能在本機 emulator 上執行：缺少 ${name}`)
  return [match[1], Number(match[2])]
}

const authHost = import.meta.env.VITE_AUTH_EMULATOR_HOST as string
const functionsHost = import.meta.env.VITE_FUNCTIONS_EMULATOR_HOST as string
hostPort(authHost, 'FIREBASE_AUTH_EMULATOR_HOST')
const [fnHost, fnPort] = hostPort(functionsHost, 'functions emulator')

const base64url = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')

function unsignedCustomToken(uid: string): string {
  const lobbyName = lobbyNameOf(uid)
  const now = Math.floor(Date.now() / 1000)
  const payload = {
    iss: 'test@demo-voe.iam.gserviceaccount.com',
    sub: 'test@demo-voe.iam.gserviceaccount.com',
    aud: 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit',
    iat: now,
    exp: now + 3600,
    uid,
    ...(lobbyName === undefined ? {} : { claims: { lobby: true, lobbyName } }),
  }
  return `${base64url({ alg: 'none', typ: 'JWT' })}.${base64url(payload)}.`
}

interface Caller {
  auth: Auth
  call: HttpsCallable<GameActionRequest, unknown>
  ready: Promise<unknown>
}

const callers = new Map<string, Caller>()

/** uid 為 null 時不登入。 */
export function callerFor(uid: string | null): (request: GameActionRequest) => Promise<unknown> {
  const key = uid ?? '(guest)'
  let caller = callers.get(key)
  if (!caller) {
    const app = initializeApp({ projectId: 'demo-voe', apiKey: 'demo-key' }, `server-caller:${key}`)
    const auth = getAuth(app)
    connectAuthEmulator(auth, `http://${authHost}`, { disableWarnings: true })
    const functions = getFunctions(app, 'asia-southeast1')
    connectFunctionsEmulator(functions, fnHost, fnPort)
    const ready = uid ? signInWithCustomToken(auth, unsignedCustomToken(uid)) : Promise.resolve()
    caller = { auth, call: httpsCallable<GameActionRequest, unknown>(functions, 'gameAction'), ready }
    callers.set(key, caller)
  }
  const { call, ready } = caller
  return async request => {
    await ready
    const testSeed = currentTestSeed()
    return (await call(testSeed === undefined ? request : { ...request, testSeed })).data
  }
}