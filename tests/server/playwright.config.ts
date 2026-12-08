import { defineConfig } from '@playwright/test'

const CACHE = 'node_modules/.cache/vale-ui'
const SITE = `${CACHE}/site/the-vale-of-eternity`
/** VALE_UI_REUSE_BUILD=1：沿用上次建好的前端，只重啟對局伺服器。 */
const REUSE_BUILD = process.env.VALE_UI_REUSE_BUILD === '1'

/**
 * 遊戲頁只在大廳登入後開放；大廳 cookie 不帶 Domain，遊戲頁與測試大廳都開在 localhost 才會送出。
 * 對局伺服器是本機 wrangler dev：前端以測試大廳的位置建置，Durable Object 的資料每次啟動前清空。
 */
export default defineConfig({
  testDir: '.',
  testMatch: '*.ui.ts',
  timeout: 90_000,
  workers: 1,
  reporter: 'list',
  outputDir: '../../node_modules/.cache/vale-ui/results',
  use: {
    baseURL: 'http://localhost:5199/the-vale-of-eternity/',
    viewport: { width: 1440, height: 900 },
  },
  webServer: [
    {
      command: 'node tests/lobby/fakeLobby.mjs --public tests/lobby/public --db node_modules/.cache/vale-ui-lobby/lobby.sqlite --port 8799 --reset',
      cwd: '../..',
      url: 'http://localhost:8799/api/session',
      reuseExistingServer: false,
    },
    {
      command: [
        `node -e "require('fs').rmSync('${CACHE}/state',{recursive:true,force:true})"`,
        ...(REUSE_BUILD ? [] : [`node -e "require('fs').rmSync('${CACHE}/site',{recursive:true,force:true})"`, `npx vite build --logLevel warn --outDir ${SITE}`]),
        `npx wrangler dev --config tests/server/wrangler.ui.toml --ip localhost --port 5199 --persist-to ${CACHE}/state --log-level warn`,
      ].join(' && '),
      cwd: '../..',
      url: 'http://localhost:5199/the-vale-of-eternity/',
      timeout: 600_000,
      reuseExistingServer: false,
      env: { VITE_LOBBY_ORIGIN: 'http://localhost:8799' },
    },
  ],
})
