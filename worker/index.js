/**
 * 靜態網站的路徑處理。資源先由 ASSETS 直接回應，只有找不到的請求才進到這裡：
 * 根路徑導向遊戲路徑，遊戲路徑下的前端路由回傳 index.html。
 */
export const BASE = '/the-vale-of-eternity/'

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    if (url.pathname === '/' || url.pathname === BASE.slice(0, -1)) {
      return Response.redirect(new URL(BASE + url.search, url.origin).toString(), 302)
    }
    if (request.method === 'GET' && url.pathname.startsWith(BASE) && !url.pathname.slice(BASE.length).includes('.')) {
      return env.ASSETS.fetch(new Request(new URL(BASE, url.origin), request))
    }
    return new Response('Not Found', { status: 404 })
  },
}
