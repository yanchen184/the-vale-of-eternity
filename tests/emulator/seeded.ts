/**
 * 測試用的牌序種子。設定後：
 * - 規則模式：本機抽牌時棄牌洗回牌庫改用依種子的洗牌，開局洗牌由 helpers.startRoom 以種子亂數執行；
 * - 伺服器模式：每次呼叫 `gameAction` 帶 `testSeed`，functions emulator 以同一套方式洗牌（functions/src/test-seed.ts）。
 */
import { keyedShuffle } from '@/lib/seeded-random'
import { setReshuffle } from '@/services/round-transition'

export { keyedShuffle, seededRandom } from '@/lib/seeded-random'

let testSeed: number | undefined

/** undefined 恢復隨機洗牌。 */
export function setTestSeed(seed: number | undefined): void {
  testSeed = seed
  setReshuffle(seed === undefined ? undefined : keyedShuffle(seed))
}

export function currentTestSeed(): number | undefined {
  return testSeed
}
