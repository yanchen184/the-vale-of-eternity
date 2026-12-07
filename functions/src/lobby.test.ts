// @vitest-environment node
import { webcrypto } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import {
  createLobbyVerifier,
  jwksFetcher,
  LobbyLoginError,
  lobbyLogin,
  lobbyPlayerName,
  playerNameFor,
  TicketError,
  verifyTicket,
  type LobbyAuthAdmin,
  type LobbyJwk,
  type LobbyVerifier,
} from './lobby'

const { subtle } = webcrypto
const ISSUER = 'http://lobby.test'
const KID = 'test-key'
const GAME = 'vale'

const b64url = (input: string | Buffer) => Buffer.from(input).toString('base64url')
const now = () => Math.floor(Date.now() / 1000)

interface Keys {
  privateKey: CryptoKey
  jwks: LobbyJwk[]
}

async function makeKeys(): Promise<Keys> {
  const pair = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
  const jwk = await subtle.exportKey('jwk', pair.publicKey)
  return { privateKey: pair.privateKey, jwks: [{ ...jwk, kid: KID }] }
}

async function sign(privateKey: CryptoKey, payload: object, header: object = { alg: 'ES256', typ: 'JWT', kid: KID }) {
  const head = b64url(JSON.stringify(header))
  const body = b64url(JSON.stringify(payload))
  const sig = await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, privateKey, new TextEncoder().encode(`${head}.${body}`))
  return `${head}.${body}.${b64url(Buffer.from(sig))}`
}

const basePayload = (overrides: Record<string, unknown> = {}) => ({
  iss: ISSUER,
  sub: 'user-123',
  aud: GAME,
  name: '王小明',
  email: 'Ming@Example.com',
  iat: now(),
  exp: now() + 300,
  ...overrides,
})

type UserRecord = { uid: string; displayName?: string; email?: string; emailVerified?: boolean }

function fakeAdminAuth(existing: UserRecord[] = [], takenEmails: string[] = []) {
  const users = new Map(existing.map(user => [user.uid, user]))
  const created: UserRecord[] = []
  const updated: UserRecord[] = []
  const auth: LobbyAuthAdmin = {
    async getUser(uid) {
      const user = users.get(uid)
      if (!user) throw Object.assign(new Error('not found'), { code: 'auth/user-not-found' })
      return user
    },
    async createUser(props) {
      if (props.email && takenEmails.includes(props.email)) {
        throw Object.assign(new Error('taken'), { code: 'auth/email-already-exists' })
      }
      users.set(props.uid, props)
      created.push(props)
      return props
    },
    async updateUser(uid, props) {
      users.set(uid, { ...users.get(uid)!, ...props })
      updated.push({ uid, ...props })
    },
    async createCustomToken(uid, claims) {
      return `token:${uid}:${JSON.stringify(claims)}`
    },
  }
  return { auth, created, updated }
}

const verifierFor = (keys: Keys): LobbyVerifier => ({
  issuer: ISSUER,
  verify: ticket => verifyTicket(ticket, { issuer: ISSUER, audience: GAME, keys: async () => keys.jwks }),
})

async function login(payload: object, existing: UserRecord[] = [], takenEmails: string[] = []) {
  const keys = await makeKeys()
  const fake = fakeAdminAuth(existing, takenEmails)
  const result = await lobbyLogin({ ticket: await sign(keys.privateKey, payload) }, { verifier: verifierFor(keys), auth: fake.auth })
  return { result, ...fake }
}

describe('lobbyLogin', () => {
  it('有效票證、email 未驗證：建立不含 email 的 lobby-<id> 帳號並回傳帶大廳暱稱的自訂 token', async () => {
    const { result, created, updated } = await login(basePayload())
    expect(result).toEqual({
      uid: 'lobby-user-123',
      name: '王小明',
      token: 'token:lobby-user-123:{"lobby":true,"lobbyName":"王小明"}',
    })
    expect(created).toEqual([{ uid: 'lobby-user-123', displayName: '王小明' }])
    expect(updated).toEqual([])
  })

  it('票證 email_verified 為 true：寫入 email 並標記已驗證', async () => {
    const { created } = await login(basePayload({ email_verified: true }))
    expect(created).toEqual([{ uid: 'lobby-user-123', displayName: '王小明', email: 'ming@example.com', emailVerified: true }])
  })

  it.each([false, 'true', 1, null])('票證 email_verified 為 %j：視為未驗證，不寫入 email', async value => {
    const { created } = await login(basePayload({ email_verified: value }))
    expect(created).toEqual([{ uid: 'lobby-user-123', displayName: '王小明' }])
  })

  it('既有帳號：不重建，顯示名稱同步成大廳暱稱', async () => {
    const { created, updated } = await login(basePayload(), [{ uid: 'lobby-user-123', displayName: '舊暱稱' }])
    expect(created).toEqual([])
    expect(updated).toEqual([{ uid: 'lobby-user-123', displayName: '王小明' }])
  })

  it('既有帳號名稱相同：不更新', async () => {
    const { updated } = await login(basePayload(), [{ uid: 'lobby-user-123', displayName: '王小明' }])
    expect(updated).toEqual([])
  })

  it('已驗證的 email 已被其他帳號使用：改建無 email 的大廳帳號', async () => {
    const { created } = await login(basePayload({ email_verified: true }), [], ['ming@example.com'])
    expect(created).toEqual([{ uid: 'lobby-user-123', displayName: '王小明' }])
  })

  it('大廳暱稱超過 20 字：帳號名稱與 token 的 lobbyName 都截成 20 字', async () => {
    const long = '一二三四五六七八九十一二三四五六七八九十多'
    const { result, created } = await login(basePayload({ name: long }))
    expect(result.name).toBe('一二三四五六七八九十一二三四五六七八九十')
    expect(result.token).toContain('"lobbyName":"一二三四五六七八九十一二三四五六七八九十"')
    expect(created[0].displayName).toBe(result.name)
  })

  async function rejects(payloadOrTicket: object | string, message: string, tamper = false) {
    const keys = await makeKeys()
    let ticket = typeof payloadOrTicket === 'string' ? payloadOrTicket : await sign(keys.privateKey, payloadOrTicket)
    if (tamper) {
      const [head, , sig] = ticket.split('.')
      ticket = `${head}.${b64url(JSON.stringify(basePayload({ sub: 'someone-else' })))}.${sig}`
    }
    const fake = fakeAdminAuth()
    const error = await lobbyLogin({ ticket }, { verifier: verifierFor(keys), auth: fake.auth }).catch(e => e)
    expect(error).toBeInstanceOf(LobbyLoginError)
    expect(error.message).toBe(message)
    expect(fake.created).toEqual([])
  }

  it('票證給別款遊戲（情書）：拒絕', () => rejects(basePayload({ aud: 'love-letter' }), '票證不是給這款遊戲的'))
  it('竄改 payload：簽章無效', () => rejects(basePayload(), '票證簽章無效', true))
  it('過期票證：拒絕', () => rejects(basePayload({ iat: now() - 900, exp: now() - 600 }), '票證已過期'))
  it('缺 exp：視為過期', () => rejects(basePayload({ exp: undefined }), '票證已過期'))
  it('簽發時間在未來：拒絕', () => rejects(basePayload({ iat: now() + 600 }), '票證時間無效'))
  it('簽發者不符：拒絕', () => rejects(basePayload({ iss: 'https://evil.test' }), '票證簽發者不符'))
  it('帳號 id 含非法字元：拒絕', () => rejects(basePayload({ sub: '../admin' }), '票證帳號格式不符'))
  it('缺帳號：拒絕', () => rejects(basePayload({ sub: '' }), '票證缺少帳號'))
  it('不是 JWT：格式錯誤', () => rejects('not-a-ticket', '票證格式錯誤'))
  it('header 不是 JSON：格式錯誤', () => rejects('bm90LWpzb24.e30.c2ln', '票證格式錯誤'))

  it('缺票證：拒絕', async () => {
    const verifier: LobbyVerifier = { issuer: ISSUER, verify: async () => ({ id: 'x', name: 'x', email: null, emailVerified: false }) }
    await expect(lobbyLogin({}, { verifier, auth: fakeAdminAuth().auth })).rejects.toThrow('缺少大廳票證')
    await expect(lobbyLogin(null, { verifier, auth: fakeAdminAuth().auth })).rejects.toThrow('缺少大廳票證')
  })

  it('驗證器丟出非票證錯誤：原樣拋出', async () => {
    const boom = new Error('boom')
    const verifier: LobbyVerifier = { issuer: ISSUER, verify: async () => { throw boom } }
    await expect(lobbyLogin({ ticket: 'a.b.c' }, { verifier, auth: fakeAdminAuth().auth })).rejects.toBe(boom)
  })
})

describe('verifyTicket', () => {
  it('aud 陣列含本遊戲：接受', async () => {
    const keys = await makeKeys()
    const account = await verifierFor(keys).verify(await sign(keys.privateKey, basePayload({ aud: ['memory', GAME] })))
    expect(account.id).toBe('user-123')
  })

  it('演算法不是 ES256：拒絕', async () => {
    const keys = await makeKeys()
    const ticket = await sign(keys.privateKey, basePayload(), { alg: 'none', kid: KID })
    await expect(verifierFor(keys).verify(ticket)).rejects.toThrow('票證演算法不符')
  })

  it('找不到公鑰 kid：拒絕', async () => {
    const keys = await makeKeys()
    const ticket = await sign(keys.privateKey, basePayload(), { alg: 'ES256', kid: 'other' })
    await expect(verifierFor(keys).verify(ticket)).rejects.toThrow('找不到對應的大廳公鑰')
  })

  it('用另一把私鑰簽：簽章無效', async () => {
    const [keys, other] = await Promise.all([makeKeys(), makeKeys()])
    const ticket = await sign(other.privateKey, basePayload())
    await expect(verifierFor(keys).verify(ticket)).rejects.toThrow('票證簽章無效')
  })
})

describe('jwksFetcher', () => {
  const response = (ok: boolean, status: number, body: unknown) => ({ ok, status, json: async () => body })

  it('連線失敗', async () => {
    const keys = jwksFetcher(ISSUER, async () => { throw new Error('ECONNREFUSED') })
    const error = await keys().catch(e => e)
    expect(error).toBeInstanceOf(TicketError)
    expect(error.message).toBe('無法取得大廳公鑰（連線失敗）')
  })

  it('HTTP 錯誤、格式錯誤與 10 分鐘快取', async () => {
    await expect(jwksFetcher(ISSUER, async () => response(false, 503, null))()).rejects.toThrow('無法取得大廳公鑰（HTTP 503）')
    await expect(jwksFetcher(ISSUER, async () => response(true, 200, {}))()).rejects.toThrow('無法取得大廳公鑰（格式錯誤）')
    let calls = 0
    const good = jwksFetcher(ISSUER, async () => {
      calls += 1
      return response(true, 200, { keys: [{ kid: KID }] })
    })
    await good()
    await good()
    expect(calls).toBe(1)
    await good(true)
    expect(calls).toBe(1)
  })

  it('refresh 在快取超過 1 分鐘後重取', async () => {
    vi.useFakeTimers()
    try {
      let calls = 0
      const keys = jwksFetcher(ISSUER, async () => {
        calls += 1
        return response(true, 200, { keys: [{ kid: `k${calls}` }] })
      })
      await keys()
      vi.advanceTimersByTime(61_000)
      expect((await keys()).map(k => k.kid)).toEqual(['k1'])
      expect((await keys(true)).map(k => k.kid)).toEqual(['k2'])
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('大廳換鑰匙', () => {
  it('快取裡沒有票證的 kid 時重取一次公鑰', async () => {
    const [oldKeys, newKeys] = await Promise.all([makeKeys(), makeKeys()])
    const rotated = newKeys.jwks.map(k => ({ ...k, kid: 'new-key' }))
    const requests: boolean[] = []
    const keys = async (refresh = false) => {
      requests.push(refresh)
      return refresh ? rotated : oldKeys.jwks
    }
    const ticket = await sign(newKeys.privateKey, basePayload(), { alg: 'ES256', typ: 'JWT', kid: 'new-key' })
    expect((await verifyTicket(ticket, { issuer: ISSUER, audience: GAME, keys })).id).toBe('user-123')
    expect(requests).toEqual([false, true])
  })
})

describe('createLobbyVerifier', () => {
  it('以 origin 當簽發者並去掉結尾斜線；缺名稱與 email 時用預設值', async () => {
    const keys = await makeKeys()
    const verifier = createLobbyVerifier(GAME, `${ISSUER}/`, async url => {
      expect(url).toBe(`${ISSUER}/.well-known/jwks.json`)
      return { ok: true, status: 200, json: async () => ({ keys: keys.jwks }) }
    })
    expect(verifier.issuer).toBe(ISSUER)
    expect(await verifier.verify(await sign(keys.privateKey, basePayload()))).toEqual({
      id: 'user-123',
      name: '王小明',
      email: 'ming@example.com',
      emailVerified: false,
    })
    expect(await verifier.verify(await sign(keys.privateKey, basePayload({ name: '  ', email: '' })))).toEqual({
      id: 'user-123',
      name: '大廳玩家',
      email: null,
      emailVerified: false,
    })
  })

  it('預設 audience 是 vale', async () => {
    const keys = await makeKeys()
    const verifier = createLobbyVerifier(undefined, ISSUER, async () => ({ ok: true, status: 200, json: async () => ({ keys: keys.jwks }) }))
    await expect(verifier.verify(await sign(keys.privateKey, basePayload({ aud: 'auto-chess' })))).rejects.toThrow('票證不是給這款遊戲的')
  })
})

describe('名稱', () => {
  it('playerNameFor：大廳 token 用大廳暱稱，其他登入用客戶端名字', () => {
    expect(playerNameFor({ lobby: true, lobbyName: '王小明' }, '冒名者')).toBe('王小明')
    expect(playerNameFor({ lobby: true }, '訪客')).toBe('訪客')
    expect(playerNameFor({ lobbyName: '王小明' }, '訪客')).toBe('訪客')
    expect(playerNameFor({}, '訪客')).toBe('訪客')
    expect(playerNameFor(undefined, '訪客')).toBe('訪客')
  })

  it('lobbyPlayerName：依字元截斷', () => {
    expect(lobbyPlayerName('王小明')).toBe('王小明')
    expect(lobbyPlayerName('😀😀😀', 2)).toBe('😀😀')
  })
})
