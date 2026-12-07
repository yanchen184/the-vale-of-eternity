/**
 * 畫面測試用的 Worker 入口（tests/server/wrangler.ui.toml），只在本機 wrangler dev 執行。
 * 與正式入口相同，另加 /__test/db/<路徑>：GET 讀取、PATCH 合併寫入，不經授權，給測試讀取與佈置對局。
 */
import worker from '../../worker/index'
import { GameRoom, type Env } from '../../worker/game-room'

const TEST_DB_PREFIX = '/__test/db/'

export class TestGameRoom extends GameRoom {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url)
    if (!url.pathname.startsWith(TEST_DB_PREFIX)) return super.fetch(request)
    const path = decodeURIComponent(url.pathname.slice(TEST_DB_PREFIX.length))
    if (request.method === 'PATCH') {
      await this.backend.update(path, (await request.json()) as Record<string, unknown>)
      this.backend.flush()
      this.broadcast()
      return new Response(null, { status: 204 })
    }
    return Response.json(this.backend.readNow(path) ?? null)
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (new URL(request.url).pathname.startsWith(TEST_DB_PREFIX)) {
      return env.GAME_ROOM.get(env.GAME_ROOM.idFromName('global')).fetch(request)
    }
    return worker.fetch(request, env)
  },
} satisfies ExportedHandler<Env>
