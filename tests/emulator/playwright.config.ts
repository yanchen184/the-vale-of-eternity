import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: '.',
  testMatch: '*.ui.ts',
  timeout: 90_000,
  workers: 1,
  reporter: 'list',
  outputDir: '../../node_modules/.cache/emulator-ui',
  use: {
    baseURL: 'http://127.0.0.1:5199/the-vale-of-eternity/',
    viewport: { width: 1440, height: 900 },
  },
  webServer: {
    command: 'npx vite --config tests/emulator/vite.config.ts --host 127.0.0.1 --port 5199 --strictPort',
    cwd: '../..',
    url: 'http://127.0.0.1:5199/the-vale-of-eternity/',
    reuseExistingServer: false,
  },
})
