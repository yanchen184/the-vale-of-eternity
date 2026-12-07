/**
 * 遊戲王大廳的統一登入：載入大廳 SDK，取得給本遊戲（aud=vale）的票證，
 * 再由 Cloud Function `lobbyLogin` 換成 Firebase 自訂 token。
 */
export const LOBBY_GAME_ID = 'vale'
export const LOBBY_UID_PREFIX = 'lobby-'
const DEFAULT_LOBBY_ORIGIN = 'https://game.yanchen.app'

export interface LobbyUser {
  id: string
  name: string
}

interface LobbySdk {
  session(): Promise<{ user: LobbyUser | null }>
  ticket(gameId: string): Promise<{ ticket: string }>
  loginUrl(returnTo?: string): string
  logout(): Promise<unknown>
}

export function lobbyOrigin(): string {
  return (import.meta.env.VITE_LOBBY_ORIGIN || DEFAULT_LOBBY_ORIGIN).replace(/\/$/, '')
}

export function isLobbyUid(uid: string | null | undefined): boolean {
  return typeof uid === 'string' && uid.startsWith(LOBBY_UID_PREFIX)
}

/** 把大廳 SDK 或 `lobbyLogin` 的錯誤轉成給玩家看的訊息。 */
export function describeLobbyError(error: unknown): string {
  const { code, message, status } = (error ?? {}) as { code?: string; message?: string; status?: number }
  if (code === 'functions/unauthenticated' && message) return message.replace(/\s*\[\d{3}\]$/, '')
  if (code === 'functions/unavailable' || code === 'functions/internal') return '登入服務暫時無法使用，請稍後再試'
  if (typeof status === 'number' && message) return message
  return '無法連到遊戲王大廳，請稍後再試'
}

let sdkPromise: Promise<LobbySdk> | null = null

function loadSdk(): Promise<LobbySdk> {
  if (!sdkPromise) {
    const url = `${lobbyOrigin()}/sdk/yc-game-auth.js`
    sdkPromise = (import(/* @vite-ignore */ url) as Promise<LobbySdk>).catch(error => {
      sdkPromise = null
      throw error
    })
  }
  return sdkPromise
}

/** 大廳目前登入的帳號；未登入回傳 null。 */
export async function lobbySession(): Promise<LobbyUser | null> {
  return (await (await loadSdk()).session()).user
}

/** 給本遊戲的大廳票證（5 分鐘有效）。 */
export async function lobbyTicket(): Promise<string> {
  return (await (await loadSdk()).ticket(LOBBY_GAME_ID)).ticket
}

/** 轉到大廳登入頁，登入後回到目前頁面。 */
export async function goToLobbyLogin(): Promise<void> {
  window.location.assign((await loadSdk()).loginUrl(window.location.href))
}

/** 登出大廳（所有 yanchen.app 遊戲）。 */
export async function lobbyLogout(): Promise<void> {
  await (await loadSdk()).logout()
}
