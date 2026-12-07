// 把 dist/ 複製到 .site/the-vale-of-eternity/，讓 Worker 靜態資源的路徑與 vite base 一致。
import { cpSync, rmSync } from 'node:fs'

rmSync('.site', { recursive: true, force: true })
cpSync('dist', '.site/the-vale-of-eternity', { recursive: true })
