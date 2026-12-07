/**
 * 規則模式的 setup 檔，須排在其他會載入多人服務的 setup 檔之前。
 * 抽牌時棄牌洗回牌庫改用 ./seeded 設定的種子洗牌；沒設種子時照原本隨機洗牌。
 */
import { vi } from 'vitest'

vi.mock('@/services/round-transition', async importOriginal => {
  const actual = await importOriginal<typeof import('@/services/round-transition')>()
  const { seededReshuffle } = await import('./seeded')
  return {
    ...actual,
    drawCards: (...[deck, discard, count]: Parameters<typeof actual.drawCards>) =>
      actual.drawCards(deck, discard, count, seededReshuffle() ?? actual.shuffleItems),
  }
})
