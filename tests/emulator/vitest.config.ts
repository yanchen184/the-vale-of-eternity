import { resolve } from 'path'
import { defineConfig } from 'vitest/config'

const root = resolve(__dirname, '../..')

export default defineConfig({
  root,
  resolve: {
    alias: [
      { find: '@/lib/firebase', replacement: resolve(__dirname, 'firebase.ts') },
      { find: '@', replacement: resolve(root, 'src') },
    ],
  },
  test: {
    environment: 'node',
    include: ['tests/emulator/**/*.test.ts'],
    exclude: ['tests/emulator/server/**'],
    setupFiles: ['tests/emulator/seeded-reshuffle.ts', 'tests/emulator/act-as-player.ts'],
    env: {
      VITE_RTDB_EMULATOR_HOST: process.env.FIREBASE_DATABASE_EMULATOR_HOST ?? '',
      VITE_AUTH_EMULATOR_HOST: process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '',
    },
    silent: true,
    testTimeout: 30000,
  },
})
