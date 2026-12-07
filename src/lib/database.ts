/**
 * 遊戲共用的資料庫實例。瀏覽器在 main.tsx 接上 db-remote（經 WebSocket 讀伺服器資料），
 * 伺服器（worker/）與測試接上 db-memory。
 */
import { Database } from './db'

export const database = new Database()
