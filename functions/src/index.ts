import { HttpsError, onCall } from 'firebase-functions/https'
import { logger } from 'firebase-functions'
import { get, ref } from 'firebase/database'
import { getApps, initializeApp as initializeAdmin } from 'firebase-admin/app'
import { getAuth as getAdminAuth } from 'firebase-admin/auth'
import { GAME_ACTIONS, isGameAction, type GameActionSpec } from '@/services/game-actions'
import { multiplayerGameService } from '@/services/multiplayer-game'
import { createLobbyVerifier, lobbyLogin as exchangeLobbyTicket, LobbyLoginError, playerNameFor } from './lobby'
import { database, ensureServerSignedIn } from './server-firebase'
import { emulatorTestSeed, withTestSeed } from './test-seed'

type ServiceMethod = (...args: unknown[]) => Promise<unknown>

/** callable 用戶端把 undefined（含物件與陣列內的）編碼成 null，這裡還原。 */
function nullToUndefined(value: unknown): unknown {
  if (value === null) return undefined
  if (Array.isArray(value)) return value.map(nullToUndefined)
  if (typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([, v]) => v !== null)
        .map(([k, v]) => [k, nullToUndefined(v)])
    )
  }
  return value
}

/**
 * 執行白名單內的遊戲動作。呼叫者身分取自 Firebase Auth，
 * 遊戲規則（輪到誰、階段、石頭、交易）由共用的 multiplayerGameService 檢查。
 */
export const gameAction = onCall({ region: 'asia-southeast1' }, async request => {
  const uid = request.auth?.uid
  if (!uid) throw new HttpsError('unauthenticated', '需要登入')

  const { method, args } = (request.data ?? {}) as { method?: unknown; args?: unknown }
  if (!isGameAction(method)) throw new HttpsError('invalid-argument', '不支援的動作')
  if (!Array.isArray(args)) throw new HttpsError('invalid-argument', '參數必須是陣列')
  const params = args.map(nullToUndefined)

  const spec: GameActionSpec = GAME_ACTIONS[method]
  if (spec.name !== undefined) {
    params[spec.name] = playerNameFor(request.auth?.token, params[spec.name])
  }
  if (spec.player !== null && params[spec.player] !== uid) {
    throw new HttpsError('permission-denied', '只能以自己的身分行動')
  }

  await ensureServerSignedIn()

  if (spec.room) {
    const gameId = params[0]
    if (typeof gameId !== 'string' || !/^[A-Za-z0-9_-]+$/.test(gameId)) {
      throw new HttpsError('invalid-argument', '房間代碼格式錯誤')
    }
    const member = await get(ref(database, `games/${gameId}/players/${uid}`))
    if (!member.exists()) throw new HttpsError('permission-denied', '不是這個房間的玩家')
  }

  const handler = (multiplayerGameService as unknown as Record<string, ServiceMethod>)[method]
  try {
    const seed = emulatorTestSeed(request.data, process.env)
    const result = await withTestSeed(seed, method === 'startGame', () => handler.apply(multiplayerGameService, params))
    return result ?? null
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    logger.info('gameAction rejected', { method, uid, message })
    throw new HttpsError('failed-precondition', message)
  }
})

const lobbyVerifier = createLobbyVerifier()

/** 用遊戲王大廳的票證換 Firebase 自訂 token（uid `lobby-<大廳帳號 id>`，claims `lobby`、`lobbyName`）。 */
export const lobbyLogin = onCall({ region: 'asia-southeast1' }, async request => {
  if (getApps().length === 0) initializeAdmin()
  try {
    return await exchangeLobbyTicket(request.data, { verifier: lobbyVerifier, auth: getAdminAuth() })
  } catch (error) {
    if (error instanceof LobbyLoginError) {
      logger.info('lobbyLogin rejected', { message: error.message })
      throw new HttpsError('unauthenticated', error.message)
    }
    throw error
  }
})
