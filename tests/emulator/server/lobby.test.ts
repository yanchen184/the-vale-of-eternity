/**
 * `lobbyLogin`：用大廳票證換 Firebase 自訂 token，以及大廳帳號經 `gameAction` 建房、加入時的名稱。
 * 本檔在 localhost:8799 起一個假大廳，只提供 /.well-known/jwks.json；
 * functions emulator 由 functions/.env.demo-voe 的 LOBBY_ORIGIN 指向它。
 */
import { createServer, type Server } from 'http'
import { webcrypto } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, signInWithCustomToken, type Auth } from 'firebase/auth'
import { connectFunctionsEmulator, getFunctions, httpsCallable, type Functions } from 'firebase/functions'
import type { GameActionRequest } from '@/services/game-actions'
import { readGame, readPlayer } from '../helpers'

const LOBBY_PORT = 8799
const ISSUER = `http://localhost:${LOBBY_PORT}`
const KID = 'emulator-lobby-key'

const authHost = import.meta.env.VITE_AUTH_EMULATOR_HOST as string
const [fnHost, fnPort] = (import.meta.env.VITE_FUNCTIONS_EMULATOR_HOST as string).split(':')

let server: Server
let privateKey: webcrypto.CryptoKey
let otherKey: webcrypto.CryptoKey

const b64 = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')

async function sign(payload: Record<string, unknown>, key = privateKey, kid = KID): Promise<string> {
  const now = Math.floor(Date.now() / 1000)
  const body = `${b64({ alg: 'ES256', typ: 'JWT', kid })}.${b64({ iss: ISSUER, aud: 'vale', iat: now, exp: now + 120, ...payload })}`
  const signature = await webcrypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(body))
  return `${body}.${Buffer.from(signature).toString('base64url')}`
}

let clients = 0
function client(): { auth: Auth; functions: Functions } {
  const app = initializeApp({ projectId: 'demo-voe', apiKey: 'demo-key' }, `lobby-client-${clients++}`)
  const auth = getAuth(app)
  connectAuthEmulator(auth, `http://${authHost}`, { disableWarnings: true })
  const functions = getFunctions(app, 'asia-southeast1')
  connectFunctionsEmulator(functions, fnHost, Number(fnPort))
  return { auth, functions }
}

interface LoginResult { token: string; uid: string; name: string }

async function lobbyLogin(ticket: unknown): Promise<LoginResult> {
  const { functions } = client()
  return (await httpsCallable<unknown, LoginResult>(functions, 'lobbyLogin')({ ticket })).data
}

/** 以大廳帳號登入，回傳 gameAction 呼叫器與 uid。 */
async function signInLobby(sub: string, name: string) {
  const result = await lobbyLogin(await sign({ sub, name }))
  const { auth, functions } = client()
  await signInWithCustomToken(auth, result.token)
  const call = httpsCallable<GameActionRequest, unknown>(functions, 'gameAction')
  return { ...result, auth, act: async (request: GameActionRequest) => (await call(request)).data }
}

beforeAll(async () => {
  const pair = await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
  privateKey = pair.privateKey
  otherKey = (await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])).privateKey
  const jwk = await webcrypto.subtle.exportKey('jwk', pair.publicKey)
  const jwks = JSON.stringify({ keys: [{ kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y, kid: KID, alg: 'ES256', use: 'sig' }] })
  server = createServer((req, res) => {
    if (req.url === '/.well-known/jwks.json') {
      res.writeHead(200, { 'content-type': 'application/json' }).end(jwks)
    } else {
      res.writeHead(404).end()
    }
  })
  await new Promise<void>(resolve => server.listen(LOBBY_PORT, 'localhost', resolve))
})

afterAll(() => new Promise<void>(resolve => server.close(() => resolve())))

describe('lobbyLogin', () => {
  it('LOBBY-S1 有效票證換到 uid lobby-<id> 的 token，claims 帶 lobby 與大廳暱稱', async () => {
    const { uid, name, auth } = await signInLobby('emu-alice', '愛麗絲')
    expect([uid, name]).toEqual(['lobby-emu-alice', '愛麗絲'])
    const claims = (await auth.currentUser!.getIdTokenResult()).claims
    expect([claims.lobby, claims.lobbyName, auth.currentUser!.uid]).toEqual([true, '愛麗絲', 'lobby-emu-alice'])
  })

  it('LOBBY-S2 同一大廳帳號再登入沿用同一個 uid，暱稱更新', async () => {
    await signInLobby('emu-bob', '鮑伯')
    const again = await signInLobby('emu-bob', '鮑伯二號')
    expect([again.uid, again.name]).toEqual(['lobby-emu-bob', '鮑伯二號'])
  })

  it.each([
    ['給別款遊戲的票證', () => sign({ sub: 'emu-x', aud: 'auto-chess' }), '票證不是給這款遊戲的'],
    ['過期票證', () => sign({ sub: 'emu-x', exp: Math.floor(Date.now() / 1000) - 600 }), '票證已過期'],
    ['別把鑰匙簽的票證', () => sign({ sub: 'emu-x' }, otherKey), '票證簽章無效'],
    ['簽發者不符', () => sign({ sub: 'emu-x', iss: 'https://evil.example' }), '票證簽發者不符'],
    ['竄改內容', async () => { const [h, , s] = (await sign({ sub: 'emu-x' })).split('.'); return `${h}.${b64({ iss: ISSUER, aud: 'vale', sub: 'admin', exp: 9999999999 })}.${s}` }, '票證簽章無效'],
    ['不是 JWT', async () => 'not-a-ticket', '票證格式錯誤'],
    ['沒有票證', async () => undefined, '缺少大廳票證'],
  ])('LOBBY-S3 錯票被拒：%s', async (_label, make, message) => {
    await expect(lobbyLogin(await make())).rejects.toMatchObject({ code: 'functions/unauthenticated', message })
  })
})

describe('大廳帳號經 gameAction 的名稱', () => {
  it('LOBBY-S4 建房、加入時送別的名字，伺服器一律存大廳暱稱', async () => {
    const host = await signInLobby('emu-host', '房主')
    const { gameId, roomCode } = (await host.act({ method: 'createRoom', args: [host.uid, '管理員', 2] })) as { gameId: string; roomCode: string }
    const guest = await signInLobby('emu-guest', '客人')
    await guest.act({ method: 'joinRoom', args: [roomCode, guest.uid, '房主'] })
    expect((await readPlayer(gameId, host.uid)).name).toBe('房主')
    expect((await readPlayer(gameId, guest.uid)).name).toBe('客人')
    expect((await readGame(gameId)).playerIds).toEqual([host.uid, guest.uid])
  })

  it('LOBBY-S5 大廳帳號不能冒充別人，也不能對沒加入的房間下指令', async () => {
    const host = await signInLobby('emu-host2', '房主二')
    const { gameId } = (await host.act({ method: 'createRoom', args: [host.uid, '房主二', 2] })) as { gameId: string }
    const outsider = await signInLobby('emu-outsider', '外人')
    await expect(outsider.act({ method: 'createRoom', args: [host.uid, '外人', 2] })).rejects.toMatchObject({ code: 'functions/permission-denied' })
    await expect(outsider.act({ method: 'startGame', args: [gameId, outsider.uid] })).rejects.toMatchObject({ code: 'functions/permission-denied' })
    expect((await readGame(gameId)).status).toBe('WAITING')
  })

  it('LOBBY-S6 登出後不能再以大廳帳號下指令', async () => {
    const player = await signInLobby('emu-leaver', '要走的人')
    await player.auth.signOut()
    await expect(player.act({ method: 'createRoom', args: [player.uid, '要走的人', 2] })).rejects.toMatchObject({ code: 'functions/unauthenticated' })
  })
})
