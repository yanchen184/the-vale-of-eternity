import { defineConfig } from '@playwright/test'

/** 遊戲頁只在大廳登入後開放；大廳 cookie 不帶 Domain，遊戲頁與測試大廳都開在 localhost 才會送出。 */
export default defineConfig({
  testDir: '.',
  testMatch: '*.ui.ts',
  timeout: 90_000,
  workers: 1,
  reporter: 'list',
  outputDir: '../../node_modules/.cache/emulator-ui',
  use: {
    baseURL: 'http://localhost:5199/the-vale-of-eternity/',
    viewport: { width: 1440, height: 900 },
  },
  webServer: [
    {
      command: 'node tests/lobby/fakeLobby.mjs --public tests/lobby/public --db node_modules/.cache/emulator-ui-lobby/lobby.sqlite --port 8799 --reset',
      cwd: '../..',
      url: 'http://localhost:8799/api/session',
      reuseExistingServer: false,
    },
    {
      command: 'npx vite --config tests/emulator/vite.config.ts --host localhost --port 5199 --strictPort',
      cwd: '../..',
      url: 'http://localhost:5199/the-vale-of-eternity/',
      reuseExistingServer: false,
      env: { VITE_LOBBY_ORIGIN: 'http://localhost:8799' },
    },
  ],
})
