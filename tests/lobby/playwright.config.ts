import { defineConfig } from '@playwright/test'
import { FAKE_LOBBY_DB, GAME_BASE, GAME_PORT, LOBBY_ORIGIN, LOBBY_PORT, LOBBY_PUBLIC } from './lobbyTarget'

/** 需在 `firebase emulators:exec --config firebase.lobby.json` 內執行（見 package.json 的 test:lobby）。 */
export default defineConfig({
  testDir: '.',
  testMatch: '*.ui.ts',
  timeout: 900_000,
  workers: 1,
  reporter: 'list',
  outputDir: '../../node_modules/.cache/lobby-ui/results',
  use: {
    baseURL: GAME_BASE,
    actionTimeout: 30_000,
    viewport: { width: 1440, height: 900 },
    locale: 'zh-TW',
  },
  webServer: [
    {
      command: `node tests/lobby/fakeLobby.mjs --public "${LOBBY_PUBLIC}" --db ${FAKE_LOBBY_DB} --port ${LOBBY_PORT} --reset`,
      cwd: '../..',
      url: `${LOBBY_ORIGIN}/api/session`,
      reuseExistingServer: false,
    },
    {
      command: `npx vite --config tests/emulator/vite.config.ts --host localhost --port ${GAME_PORT} --strictPort`,
      cwd: '../..',
      url: GAME_BASE,
      reuseExistingServer: false,
      env: { EMULATOR_FUNCTIONS: 'true', VITE_LOBBY_ORIGIN: LOBBY_ORIGIN },
    },
  ],
})
