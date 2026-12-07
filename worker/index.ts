/**
 * Worker 入口：/api/ws 是對局伺服器的 WebSocket（轉給全域唯一的 GameRoom），其他路徑是靜態網站。
 * 靜態資源先由 ASSETS 直接回應，只有找不到的請求才進到這裡：根路徑導向遊戲路徑，遊戲路徑下的前端路由回傳 index.html。
 */
import type { Env } from './game-room'

export { GameRoom } from './game-room'

export const BASE = '/the-vale-of-eternity/'
export const SOCKET_PATH = '/api/ws'

function allowedOrigins(env: Env): string[] {
  return String(env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map(value => value.trim())
    .filter(Boolean)
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    if (url.pathname === SOCKET_PATH) {
      if (request.headers.get('Upgrade') !== 'websocket') return new Response('需要 WebSocket', { status: 426 })
      if (!allowedOrigins(env).includes(request.headers.get('Origin') ?? '')) return new Response('來源不允許', { status: 403 })
      return env.GAME_ROOM.get(env.GAME_ROOM.idFromName('global')).fetch(request)
    }
    if (url.pathname.startsWith('/api/')) return new Response('Not Found', { status: 404 })
    if (url.pathname === '/' || url.pathname === BASE.slice(0, -1)) {
      return Response.redirect(new URL(BASE + url.search, url.origin).toString(), 302)
    }
    if (request.method === 'GET' && url.pathname.startsWith(BASE) && !url.pathname.slice(BASE.length).includes('.')) {
      return env.ASSETS.fetch(new Request(new URL(BASE, url.origin), request))
    }
    return new Response('Not Found', { status: 404 })
  },
} satisfies ExportedHandler<Env>
