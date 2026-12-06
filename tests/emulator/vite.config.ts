import path from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const root = path.resolve(__dirname, '../..')

export default defineConfig({
  root,
  base: '/the-vale-of-eternity/',
  plugins: [react()],
  assetsInclude: ['**/*.webp'],
  cacheDir: path.resolve(root, 'node_modules/.vite-emulator'),
  define: {
    'import.meta.env.VITE_RTDB_EMULATOR_HOST': JSON.stringify(process.env.FIREBASE_DATABASE_EMULATOR_HOST),
    'import.meta.env.VITE_AUTH_EMULATOR_HOST': JSON.stringify(process.env.FIREBASE_AUTH_EMULATOR_HOST),
  },
  resolve: {
    alias: [
      { find: '@/lib/firebase', replacement: path.resolve(__dirname, 'firebase.ts') },
      { find: '@', replacement: path.resolve(root, 'src') },
    ],
  },
})
