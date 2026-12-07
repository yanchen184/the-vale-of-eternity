import { resolve } from 'path'
import { defineConfig } from 'vitest/config'

const root = resolve(__dirname, '../..')

/** 對局伺服器測試：遊戲動作經 worker/game-server.ts 授權，資料在記憶體，不需外部服務。 */
export default defineConfig({
  root,
  resolve: {
    alias: [{ find: '@', replacement: resolve(root, 'src') }],
  },
  test: {
    environment: 'node',
    include: ['tests/server/**/*.test.ts'],
    setupFiles: ['tests/server/seeded-reshuffle.ts'],
    silent: true,
    testTimeout: 60000,
  },
})
