import { defineConfig } from '@playwright/test'

/**
 * 正式站錄影：兩個大廳帳號各開一個瀏覽器打完一局，每個瀏覽器錄一支影片。
 * VDD_ACCOUNTS：帳號 JSON 檔路徑，內容 { a: { name, email, password }, b: {...} }。
 * VDD_OUT：影片輸出資料夾，放在 repo 以外。
 */
export default defineConfig({
  testDir: '.',
  testMatch: '*.vdd.ts',
  timeout: 2_400_000,
  workers: 1,
  reporter: 'list',
  use: { actionTimeout: 30_000, navigationTimeout: 45_000 },
  outputDir: process.env.VDD_OUT ? `${process.env.VDD_OUT}/results` : undefined,
})
