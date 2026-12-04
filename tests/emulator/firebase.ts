/**
 * 測試用的 `@/lib/firebase`：只連本機 RTDB emulator。
 * 沒有 FIREBASE_DATABASE_EMULATOR_HOST 就直接失敗，不會退回正式資料庫。
 */
import { initializeApp } from 'firebase/app'
import { connectDatabaseEmulator, getDatabase } from 'firebase/database'

const emulatorHost = import.meta.env.VITE_RTDB_EMULATOR_HOST
const match = /^(127\.0\.0\.1|localhost):(\d+)$/.exec(emulatorHost ?? '')
if (!match) {
  throw new Error('只能在本機 RTDB emulator 上執行：缺少 FIREBASE_DATABASE_EMULATOR_HOST')
}

const [, host, port] = match
const app = initializeApp({
  projectId: 'demo-voe',
  databaseURL: `http://${host}:${port}?ns=demo-voe`,
})

export const database = getDatabase(app)
connectDatabaseEmulator(database, host, Number(port))

export default app
