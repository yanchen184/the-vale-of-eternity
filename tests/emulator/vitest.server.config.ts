import { readFileSync } from 'fs'
import { resolve } from 'path'
import { defineConfig } from 'vitest/config'

const root = resolve(__dirname, '../..')
const serverConfig = JSON.parse(readFileSync(resolve(root, 'firebase.server.json'), 'utf8'))

/** 伺服器權威模式：firebase.server.json 的規則與 functions emulator，遊戲動作一律經 `gameAction`。 */
export default defineConfig({
  root,
  resolve: {
    alias: [
      { find: /^@\/services\/multiplayer-game$/, replacement: resolve(__dirname, 'server/remote-service.ts') },
      { find: '@/lib/firebase', replacement: resolve(__dirname, 'firebase.ts') },
      { find: '@', replacement: resolve(root, 'src') },
    ],
  },
  test: {
    environment: 'node',
    include: [
      'tests/emulator/full-game.test.ts',
      'tests/emulator/lobby-full-game.test.ts',
      'tests/emulator/current-state.test.ts',
      'tests/emulator/rule-fixes.test.ts',
      'tests/emulator/choice-effects.test.ts',
      'tests/emulator/server/**/*.test.ts',
    ],
    env: {
      VITE_RTDB_EMULATOR_HOST: process.env.FIREBASE_DATABASE_EMULATOR_HOST ?? '',
      VITE_AUTH_EMULATOR_HOST: process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '',
      VITE_FUNCTIONS_EMULATOR_HOST: `127.0.0.1:${serverConfig.emulators.functions.port}`,
    },
    silent: true,
    testTimeout: 60000,
  },
})