import { StoneType } from '@/types/cards'

export type StoneCounts = Partial<Record<StoneType, number>>

export const STONE_PAYMENT_VALUES: Readonly<Record<StoneType, number>> = {
  [StoneType.ONE]: 1,
  [StoneType.THREE]: 3,
  [StoneType.SIX]: 6,
  [StoneType.WATER]: 1,
  [StoneType.FIRE]: 1,
  [StoneType.EARTH]: 1,
  [StoneType.WIND]: 1,
}

const ELEMENT_STONES: readonly StoneType[] = [
  StoneType.WATER,
  StoneType.FIRE,
  StoneType.EARTH,
  StoneType.WIND,
]

interface Candidate {
  payment: StoneCounts
  overpay: number
  elementCount: number
  stoneCount: number
}

function isBetter(a: Candidate, b: Candidate | null): boolean {
  if (!b) return true
  if (a.overpay !== b.overpay) return a.overpay < b.overpay
  if (a.elementCount !== b.elementCount) return a.elementCount < b.elementCount
  return a.stoneCount < b.stoneCount
}

function count(stones: StoneCounts, type: StoneType): number {
  return Math.max(0, Math.floor(stones[type] ?? 0))
}

/**
 * 依原版規則選出召喚付款：付出的石頭總值至少等於費用，不找零。
 * 選擇順序：溢付最少 → 元素石最少 → 石頭顆數最少。付不起回傳 null。
 */
export function selectStonePayment(stones: StoneCounts, cost: number): StoneCounts | null {
  if (cost <= 0) return {}

  const ones = count(stones, StoneType.ONE)
  const threes = count(stones, StoneType.THREE)
  const sixes = count(stones, StoneType.SIX)
  const elementsHeld = ELEMENT_STONES.map(type => ({ type, held: count(stones, type) }))
  const elementTotal = elementsHeld.reduce((sum, e) => sum + e.held, 0)

  let best: Candidate | null = null

  for (let s = 0; s <= sixes; s++) {
    for (let t = 0; t <= threes; t++) {
      for (let o = 0; o <= ones; o++) {
        for (let e = 0; e <= elementTotal; e++) {
          const value = s * 6 + t * 3 + o + e
          if (value < cost) continue
          const candidate: Candidate = {
            payment: { [StoneType.SIX]: s, [StoneType.THREE]: t, [StoneType.ONE]: o },
            overpay: value - cost,
            elementCount: e,
            stoneCount: s + t + o + e,
          }
          if (isBetter(candidate, best)) {
            let remaining = e
            const payment: StoneCounts = { ...candidate.payment }
            for (const { type, held } of elementsHeld) {
              const used = Math.min(held, remaining)
              payment[type] = used
              remaining -= used
            }
            best = { ...candidate, payment }
          }
          break
        }
      }
    }
  }

  if (!best) return null

  return Object.fromEntries(
    Object.entries(best.payment).filter(([, amount]) => (amount ?? 0) > 0)
  ) as StoneCounts
}

function addStones<T extends StoneCounts>(stones: T, payment: StoneCounts, sign: 1 | -1): T {
  const result = { ...stones }
  for (const [type, amount] of Object.entries(payment) as [StoneType, number][]) {
    result[type] = ((result[type] ?? 0) + sign * amount) as T[StoneType]
  }
  return result
}

export function applyStonePayment<T extends StoneCounts>(stones: T, payment: StoneCounts): T {
  return addStones(stones, payment, -1)
}

export function refundStonePayment<T extends StoneCounts>(stones: T, payment: StoneCounts): T {
  return addStones(stones, payment, 1)
}
