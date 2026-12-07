import { keyedShuffle, seededRandom } from '@/lib/seeded-random'
import { setReshuffle } from '@/services/round-transition'

/**
 * 只在 functions emulator（FUNCTIONS_EMULATOR=true）讀取請求帶的 testSeed，正式環境一律忽略。
 */
export function emulatorTestSeed(data: unknown, env: NodeJS.ProcessEnv): number | undefined {
  if (env.FUNCTIONS_EMULATOR !== 'true') return undefined
  const seed = (data as { testSeed?: unknown } | null | undefined)?.testSeed
  return Number.isSafeInteger(seed) ? (seed as number) : undefined
}

/**
 * 以固定種子執行一個動作：棄牌洗回牌庫改用依牌內容排序的洗牌；seedStart 為 true 時（開局）Math.random 也改用固定種子。
 * 結束後還原。
 */
export async function withTestSeed<T>(seed: number | undefined, seedStart: boolean, run: () => Promise<T>): Promise<T> {
  if (seed === undefined) return run()
  const random = Math.random
  setReshuffle(keyedShuffle(seed))
  if (seedStart) Math.random = seededRandom(seed)
  try {
    return await run()
  } finally {
    Math.random = random
    setReshuffle(undefined)
  }
}
