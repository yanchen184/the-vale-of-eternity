import { readFileSync } from 'node:fs'
import path from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const root = path.resolve(__dirname, '../..')
/** VITE_SERVER_ACTIONS=true 時頁面改經 functions emulator 的 `gameAction`。 */
const serverActions = process.env.VITE_SERVER_ACTIONS === 'true'
const serverConfig = JSON.parse(readFileSync(path.resolve(root, 'firebase.server.json'), 'utf8'))

export default defineConfig({
  root,
  base: '/the-vale-of-eternity/',
  plugins: [react()],
  assetsInclude: ['**/*.webp'],
  cacheDir: path.resolve(root, 'node_modules/.vite-emulator'),
  define: {
    'import.meta.env.VITE_RTDB_EMULATOR_HOST': JSON.stringify(process.env.FIREBASE_DATABASE_EMULATOR_HOST),
    'import.meta.env.VITE_AUTH_EMULATOR_HOST': JSON.stringify(process.env.FIREBASE_AUTH_EMULATOR_HOST),
    'import.meta.env.VITE_FUNCTIONS_EMULATOR_HOST': JSON.stringify(serverActions ? `127.0.0.1:${serverConfig.emulators.functions.port}` : ''),
    'import.meta.env.VITE_SERVER_ACTIONS': JSON.stringify(String(serverActions)),
  },
  resolve: {
    alias: [
      { find: '@/lib/firebase', replacement: path.resolve(__dirname, 'firebase.ts') },
      { find: '@', replacement: path.resolve(root, 'src') },
    ],
  },
})
