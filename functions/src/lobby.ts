/**
 * 遊戲王大廳帳號登入：驗大廳簽發的 ES256 票證（公鑰取自大廳的 /.well-known/jwks.json），
 * 換成 Firebase 自訂 token。大廳帳號的 Firebase uid 是「lobby-<大廳帳號 id>」。
 */
import { webcrypto } from 'node:crypto'

const { subtle } = webcrypto

export const DEFAULT_LOBBY_ORIGIN = 'https://game.yanchen.app'
export const LOBBY_AUDIENCE = 'vale'
export const LOBBY_UID_PREFIX = 'lobby-'
export const PLAYER_NAME_MAX_LENGTH = 20

const MAX_TICKET_LENGTH = 4096
const CLOCK_SKEW_SECONDS = 30
const JWKS_TTL_MS = 10 * 60 * 1000
const JWKS_MIN_REFRESH_MS = 60 * 1000
const DEFAULT_NAME = '大廳玩家'
const TICKET_PATTERN = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/
const LOBBY_ID_PATTERN = /^[A-Za-z0-9-]{1,64}$/

export class TicketError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'TicketError'
  }
}

export class LobbyLoginError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'LobbyLoginError'
  }
}

export interface LobbyAccount {
  id: string
  name: string
  email: string | null
  emailVerified: boolean
}

export interface LobbyJwk {
  kid?: string
  kty?: string
  crv?: string
  x?: string
  y?: string
}

export interface VerifyOptions {
  issuer: string
  audience: string
  /** refresh 為 true 時重新取公鑰（大廳換鑰匙後，舊快取找不到新的 kid）。 */
  keys: (refresh?: boolean) => Promise<LobbyJwk[]>
  nowSeconds?: () => number
}

type Json = Record<string, unknown>

const decodeSegment = (segment: string) => Buffer.from(segment, 'base64url')

function decodeJson(segment: string): Json {
  try {
    const value: unknown = JSON.parse(decodeSegment(segment).toString('utf8'))
    if (value === null || typeof value !== 'object') throw new Error('not an object')
    return value as Json
  } catch {
    throw new TicketError('票證格式錯誤')
  }
}

function trimmed(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null
}

export async function verifyTicket(ticket: unknown, options: VerifyOptions): Promise<LobbyAccount> {
  if (typeof ticket !== 'string' || ticket.length > MAX_TICKET_LENGTH || !TICKET_PATTERN.test(ticket)) {
    throw new TicketError('票證格式錯誤')
  }
  const [head, body, signature] = ticket.split('.')
  const header = decodeJson(head)
  if (header.alg !== 'ES256') throw new TicketError('票證演算法不符')

  const matches = (k: LobbyJwk) => k.kid === header.kid
  const jwk = (await options.keys()).find(matches) ?? (await options.keys(true)).find(matches)
  if (!jwk) throw new TicketError('找不到對應的大廳公鑰')

  let valid: boolean
  try {
    const key = await subtle.importKey(
      'jwk',
      { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y },
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify']
    )
    valid = await subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      key,
      decodeSegment(signature),
      new TextEncoder().encode(`${head}.${body}`)
    )
  } catch {
    valid = false
  }
  if (!valid) throw new TicketError('票證簽章無效')

  const payload = decodeJson(body)
  const now = (options.nowSeconds ?? (() => Math.floor(Date.now() / 1000)))()
  if (payload.iss !== options.issuer) throw new TicketError('票證簽發者不符')
  const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud]
  if (!audiences.includes(options.audience)) throw new TicketError('票證不是給這款遊戲的')
  if (typeof payload.exp !== 'number' || payload.exp + CLOCK_SKEW_SECONDS < now) throw new TicketError('票證已過期')
  if (typeof payload.iat === 'number' && payload.iat - CLOCK_SKEW_SECONDS > now) throw new TicketError('票證時間無效')
  if (typeof payload.sub !== 'string' || payload.sub === '') throw new TicketError('票證缺少帳號')

  const email = trimmed(payload.email)?.toLowerCase() ?? null
  return {
    id: payload.sub,
    name: trimmed(payload.name) ?? DEFAULT_NAME,
    email,
    emailVerified: email !== null && payload.email_verified === true,
  }
}

type Fetcher = (url: string) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>

/**
 * 取大廳公鑰並快取 10 分鐘；取不到時丟出 TicketError。
 * refresh 會略過快取重取，但距上次取得不滿 1 分鐘時仍用快取，避免亂填 kid 的票證讓每次請求都打大廳。
 */
export function jwksFetcher(origin: string, fetcher: Fetcher = url => fetch(url)): (refresh?: boolean) => Promise<LobbyJwk[]> {
  let cache: { keys: LobbyJwk[]; expiresAt: number; fetchedAt: number } | null = null
  return async (refresh = false) => {
    const now = Date.now()
    if (cache && (refresh ? now - cache.fetchedAt < JWKS_MIN_REFRESH_MS : cache.expiresAt > now)) return cache.keys
    let res: Awaited<ReturnType<Fetcher>>
    try {
      res = await fetcher(`${origin}/.well-known/jwks.json`)
    } catch {
      throw new TicketError('無法取得大廳公鑰（連線失敗）')
    }
    if (!res.ok) throw new TicketError(`無法取得大廳公鑰（HTTP ${res.status}）`)
    const keys = ((await res.json().catch(() => null)) as { keys?: unknown } | null)?.keys
    if (!Array.isArray(keys)) throw new TicketError('無法取得大廳公鑰（格式錯誤）')
    cache = { keys: keys as LobbyJwk[], expiresAt: now + JWKS_TTL_MS, fetchedAt: now }
    return cache.keys
  }
}

export interface LobbyVerifier {
  issuer: string
  verify: (ticket: unknown) => Promise<LobbyAccount>
}

/** audience 是大廳 src/games.json 的遊戲 id；大廳網址讀 LOBBY_ORIGIN。 */
export function createLobbyVerifier(
  audience: string = LOBBY_AUDIENCE,
  origin: string = process.env.LOBBY_ORIGIN || DEFAULT_LOBBY_ORIGIN,
  fetcher?: Fetcher
): LobbyVerifier {
  const issuer = origin.replace(/\/+$/, '')
  const keys = jwksFetcher(issuer, fetcher)
  return { issuer, verify: ticket => verifyTicket(ticket, { issuer, audience, keys }) }
}

/** lobbyLogin 用到的 firebase-admin Auth 方法。 */
export interface LobbyAuthAdmin {
  getUser(uid: string): Promise<{ displayName?: string }>
  createUser(properties: { uid: string; displayName: string; email?: string; emailVerified?: boolean }): Promise<{ displayName?: string }>
  updateUser(uid: string, properties: { displayName: string }): Promise<unknown>
  createCustomToken(uid: string, claims: Record<string, unknown>): Promise<string>
}

const errorCode = (error: unknown) => (error as { code?: unknown } | null)?.code

/** 票證沒有 email_verified: true 時不寫入 email，避免以他人 email 取得對應身分。 */
async function ensureUser(auth: LobbyAuthAdmin, uid: string, account: LobbyAccount) {
  try {
    return await auth.getUser(uid)
  } catch (error) {
    if (errorCode(error) !== 'auth/user-not-found') throw error
  }
  if (!account.email || !account.emailVerified) return auth.createUser({ uid, displayName: account.name })
  try {
    return await auth.createUser({ uid, displayName: account.name, email: account.email, emailVerified: true })
  } catch (error) {
    if (errorCode(error) !== 'auth/email-already-exists') throw error
    return auth.createUser({ uid, displayName: account.name })
  }
}

/** 依字元（含表情符號）截斷，讓大廳暱稱符合遊戲的名稱長度上限。 */
export function lobbyPlayerName(name: string, maxLength: number = PLAYER_NAME_MAX_LENGTH): string {
  return [...name].slice(0, maxLength).join('')
}

export interface LobbyLoginResult {
  token: string
  uid: string
  name: string
}

export async function lobbyLogin(
  data: unknown,
  deps: { verifier: LobbyVerifier; auth: LobbyAuthAdmin }
): Promise<LobbyLoginResult> {
  const ticket = (data as { ticket?: unknown } | null)?.ticket
  if (typeof ticket !== 'string' || ticket === '') throw new LobbyLoginError('缺少大廳票證')

  let account: LobbyAccount
  try {
    account = await deps.verifier.verify(ticket)
  } catch (error) {
    if (error instanceof TicketError) throw new LobbyLoginError(error.message)
    throw error
  }
  if (!LOBBY_ID_PATTERN.test(account.id)) throw new LobbyLoginError('票證帳號格式不符')

  const uid = `${LOBBY_UID_PREFIX}${account.id}`
  const name = lobbyPlayerName(account.name)
  const user = await ensureUser(deps.auth, uid, { ...account, name })
  if (user.displayName !== name) await deps.auth.updateUser(uid, { displayName: name })
  const token = await deps.auth.createCustomToken(uid, { lobby: true, lobbyName: name })
  return { token, uid, name }
}

/** 大廳帳號的請求一律用 token 內的大廳暱稱，不採用客戶端送來的名字；其他登入方式沿用客戶端名字。 */
export function playerNameFor(token: Record<string, unknown> | undefined, clientName: unknown): unknown {
  if (token?.lobby === true && typeof token.lobbyName === 'string' && token.lobbyName !== '') return token.lobbyName
  return clientName
}
