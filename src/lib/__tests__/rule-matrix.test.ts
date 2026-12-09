/**
 * L3 規則矩陣：基礎牌庫 70 張，每張牌面上的每個時機（即時、結算、永久、召喚觸發）各對到一個處理方式。
 * 牌面依據：The Vale of Eternity Wiki（wiki.gg）Korean Cards 列表；個別牌的數值結算見 card-scoring.test.ts。
 * L1 不變量：任意場面、石頭、手牌下，結算結果不產生負數石頭、分數不低於 0、費用不低於 0。
 */
import { describe, expect, it } from 'vitest'
import { BASE_CARDS, getCardById } from '@/data/cards/base-cards'
import { StoneType } from '@/types/cards'
import {
  activeEffect, canActivate, instantEffect, stoneValues, summonTriggers,
  AUTO_ACTIVE_CARD_IDS, AUTO_INSTANT_CARD_IDS, CARDS_WITH_ACTIVE_EFFECT, INSTANT_EFFECT_CARD_IDS,
  RECOVER_CARD_IDS, SUMMON_TRIGGER_CARD_IDS, UNIMPLEMENTED_EFFECTS,
  type ScoringCard, type ScoringPlayer,
} from '@/lib/card-scoring'
import { CHOICE_ACTIVE_CARD_IDS, CHOICE_INSTANT_CARD_IDS, GENIE_CARD_ID } from '@/lib/choice-effects'
import { freeSummonEffect } from '@/lib/free-summon'
import { BASE_STONE_LIMIT, countStones, effectiveSummonCost, stoneLimit } from '@/lib/card-rules'

/**
 * auto：伺服器自動結算；choice：玩家選擇後結算；auto+choice：分數自動結算、棄牌由玩家選擇；
 * activateAll：發動場上所有結算效果；free：免費召喚；recover：收回手牌
 */
interface RuleRow {
  instant?: 'auto' | 'choice' | 'auto+choice' | 'activateAll' | 'free' | 'none'
  active?: 'auto' | 'choice' | 'recover'
  /** 場上永久效果：limit 石頭上限、value 石頭價值、cost 召喚費用、summon 每次召喚觸發 */
  permanent?: 'limit' | 'value' | 'cost' | 'summon'
  /** 牌面上還沒自動處理的部分 */
  pending?: true
}

const MATRIX: Readonly<Record<string, RuleRow>> = {
  F001: { permanent: 'limit' },
  F002: { instant: 'auto', active: 'recover' },
  F003: { instant: 'auto' },
  F004: { instant: 'auto' },
  F005: { active: 'auto' },
  F006: { active: 'auto' },
  F007: { instant: 'auto' },
  F008: { instant: 'auto' },
  F009: { active: 'auto' },
  F010: { instant: 'auto' },
  F011: { permanent: 'summon' },
  F012: { permanent: 'value' },
  F013: { active: 'choice' },
  F014: { active: 'choice' },
  F015: { instant: 'auto' },
  W001: { instant: 'auto' },
  W002: { permanent: 'summon' },
  W003: { active: 'auto' },
  W004: { instant: 'auto', active: 'recover' },
  W005: { active: 'auto' },
  W006: { permanent: 'value' },
  W007: { active: 'choice' },
  W008: { active: 'auto' },
  W009: { instant: 'auto' },
  W010: { instant: 'choice' },
  W011: { instant: 'auto+choice' },
  W012: { permanent: 'summon' },
  W013: { instant: 'auto', permanent: 'value' },
  W014: { active: 'auto' },
  W015: { instant: 'auto' },
  E001: { instant: 'free' },
  E003: { active: 'choice' },
  E004: { instant: 'auto', active: 'recover' },
  E005: { instant: 'choice' },
  E006: { permanent: 'summon' },
  E007: { active: 'choice' },
  E008: { active: 'auto' },
  E009: { active: 'auto' },
  E010: { active: 'choice' },
  E011: { instant: 'choice' },
  E012: { active: 'choice' },
  E013: { instant: 'auto' },
  E014: { instant: 'auto' },
  E015: { instant: 'auto' },
  E016: { instant: 'auto' },
  A001: { active: 'auto' },
  A002: { instant: 'auto', permanent: 'cost' },
  A003: { instant: 'auto' },
  A004: { instant: 'auto' },
  A005: { instant: 'activateAll' },
  A006: { instant: 'auto', permanent: 'cost' },
  A007: { instant: 'auto', permanent: 'summon' },
  A008: { active: 'choice' },
  A009: { active: 'auto' },
  A010: { active: 'auto' },
  A011: { active: 'auto' },
  A012: { active: 'auto' },
  A013: { instant: 'auto' },
  A014: { instant: 'auto' },
  A015: { instant: 'auto', active: 'recover' },
  D001: { instant: 'free' },
  D002: { instant: 'auto' },
  D003: { instant: 'auto+choice' },
  D004: { instant: 'auto+choice' },
  D005: { instant: 'auto+choice' },
  D006: { instant: 'auto+choice' },
  D007: { instant: 'choice' },
  D008: { instant: 'choice' },
  D009: { instant: 'auto' },
  D010: { instant: 'auto' },
}

const ids = (pick: (row: RuleRow) => boolean) => Object.keys(MATRIX).filter(id => pick(MATRIX[id])).sort()
const sorted = (list: readonly string[]) => [...list].sort()

function scoringCard(cardId: string): ScoringCard {
  const template = getCardById(cardId)!
  return { cardId, element: template.element, cost: template.cost }
}

describe('L3 規則矩陣：70 張牌每個時機都有處理方式', () => {
  it('矩陣涵蓋基礎牌庫全部 70 張，沒有多也沒有少', () => {
    expect(BASE_CARDS).toHaveLength(70)
    expect(sorted(Object.keys(MATRIX))).toEqual(sorted(BASE_CARDS.map(c => c.id)))
  })

  it('每張牌至少有一個時機', () => {
    for (const [id, row] of Object.entries(MATRIX)) {
      expect(row.instant ?? row.active ?? row.permanent, id).toBeDefined()
    }
  })

  it('即時效果：自動、選擇、免費召喚三種各自對到程式清單', () => {
    expect(ids(r => r.instant !== undefined)).toEqual(sorted(INSTANT_EFFECT_CARD_IDS))
    expect(ids(r => r.instant === 'auto' || r.instant === 'auto+choice')).toEqual(sorted(AUTO_INSTANT_CARD_IDS))
    expect(ids(r => r.instant === 'choice' || r.instant === 'auto+choice')).toEqual(sorted(CHOICE_INSTANT_CARD_IDS))
    expect(ids(r => r.instant === 'activateAll')).toEqual([GENIE_CARD_ID])
    expect(ids(r => r.instant === 'free')).toEqual(BASE_CARDS.filter(c => freeSummonEffect(c)).map(c => c.id).sort())
  })

  it('結算效果：自動、選擇、收回三種各自對到程式清單', () => {
    expect(ids(r => r.active !== undefined)).toEqual(sorted(CARDS_WITH_ACTIVE_EFFECT))
    expect(ids(r => r.active === 'auto')).toEqual(sorted(AUTO_ACTIVE_CARD_IDS))
    expect(ids(r => r.active === 'choice')).toEqual(sorted(CHOICE_ACTIVE_CARD_IDS))
    expect(ids(r => r.active === 'recover')).toEqual(sorted(RECOVER_CARD_IDS))
  })

  it('永久效果：召喚觸發、石頭上限、石頭價值、召喚費用各自生效', () => {
    expect(ids(r => r.permanent === 'summon')).toEqual(sorted(SUMMON_TRIGGER_CARD_IDS))
    for (const id of ids(r => r.permanent === 'limit')) {
      expect(stoneLimit([getCardById(id)!]), id).toBeGreaterThan(BASE_STONE_LIMIT)
    }
    const base = stoneValues([])
    for (const id of ids(r => r.permanent === 'value')) {
      expect(stoneValues([scoringCard(id)]), id).not.toEqual(base)
    }
    for (const id of ids(r => r.permanent === 'cost')) {
      const cheaper = BASE_CARDS.some(c => effectiveSummonCost(c, c.cost, [getCardById(id)!]) < c.cost)
      expect(cheaper, id).toBe(true)
    }
    const others = BASE_CARDS.filter(c => !MATRIX[c.id].permanent)
    for (const c of others) {
      expect(stoneLimit([c]), c.id).toBe(BASE_STONE_LIMIT)
      expect(stoneValues([scoringCard(c.id)]), c.id).toEqual(base)
    }
  })

  it('未自動處理的部分全部列在 UNIMPLEMENTED_EFFECTS', () => {
    expect(ids(r => r.pending === true)).toEqual(sorted(Object.keys(UNIMPLEMENTED_EFFECTS)))
  })

  it('自動即時效果在一般場面都有結算結果', () => {
    for (const id of AUTO_INSTANT_CARD_IDS) {
      const player: ScoringPlayer = { field: [scoringCard(id)], handCount: 2, stones: { [StoneType.THREE]: 1 }, score: 10 }
      expect(instantEffect(id, player), id).not.toBeNull()
    }
  })

  it('自動結算效果持有所需石頭時都能發動', () => {
    const stones = { [StoneType.ONE]: 1, [StoneType.THREE]: 1, [StoneType.SIX]: 1 }
    for (const id of AUTO_ACTIVE_CARD_IDS) {
      expect(canActivate(id, stones), id).toBe(true)
      const player: ScoringPlayer = { field: [scoringCard(id)], handCount: 2, stones, score: 10 }
      expect(activeEffect(id, player, [5]), id).not.toBeNull()
    }
  })
})

/** 固定種子的亂數，讓失敗可重現。 */
function rng(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

const STONE_TYPES = Object.values(StoneType)

function randomPlayer(next: () => number): ScoringPlayer {
  const fieldSize = Math.floor(next() * 9)
  const field = Array.from({ length: fieldSize }, () => scoringCard(BASE_CARDS[Math.floor(next() * BASE_CARDS.length)].id))
  const stones = Object.fromEntries(STONE_TYPES.map(t => [t, Math.floor(next() * 4)]))
  return { field, handCount: Math.floor(next() * 9), stones, score: Math.floor(next() * 80) }
}

function expectSaneOutcome(label: string, player: ScoringPlayer, outcome: { scoreDelta: number; stones: Record<string, number | undefined>; draw: number }): void {
  expect(Number.isInteger(outcome.scoreDelta), label).toBe(true)
  expect(player.score + outcome.scoreDelta, label).toBeGreaterThanOrEqual(0)
  expect(outcome.draw, label).toBeGreaterThanOrEqual(0)
  for (const [type, n] of Object.entries(outcome.stones)) {
    expect(Number.isInteger(n ?? 0) && (n ?? 0) >= 0, `${label} ${type}=${n}`).toBe(true)
  }
}

describe('L1 不變量：任意狀態下的結算結果', () => {
  const RUNS = 400

  it('即時效果：分數只增不減、石頭不為負', () => {
    const next = rng(20261208)
    for (let i = 0; i < RUNS; i++) {
      const player = randomPlayer(next)
      for (const id of AUTO_INSTANT_CARD_IDS) {
        const self = { ...player, field: [...player.field, scoringCard(id)] }
        const outcome = instantEffect(id, self)!
        expectSaneOutcome(`#${i} ${id}`, self, outcome)
        expect(outcome.scoreDelta, `#${i} ${id}`).toBeGreaterThanOrEqual(0)
      }
    }
  })

  it('E014 石魔像：換成 6 點石前後顆數相同', () => {
    const next = rng(7)
    for (let i = 0; i < RUNS; i++) {
      const player = randomPlayer(next)
      expect(countStones(instantEffect('E014', player)!.stones)).toBe(countStones(player.stones))
    }
  })

  it('結算效果：能發動才結算，結算後分數不低於 0、石頭不為負', () => {
    const next = rng(42)
    for (let i = 0; i < RUNS; i++) {
      const player = randomPlayer(next)
      const opponents = [Math.floor(next() * 80)]
      for (const id of AUTO_ACTIVE_CARD_IDS) {
        const outcome = activeEffect(id, player, opponents)
        if (!canActivate(id, player.stones)) {
          expect(outcome, `#${i} ${id}`).toBeNull()
          continue
        }
        expectSaneOutcome(`#${i} ${id}`, player, outcome!)
      }
    }
  })

  it('召喚觸發：只加分或加石頭', () => {
    const next = rng(99)
    for (let i = 0; i < RUNS; i++) {
      const player = randomPlayer(next)
      const summoned = scoringCard(BASE_CARDS[Math.floor(next() * BASE_CARDS.length)].id)
      const triggerers = SUMMON_TRIGGER_CARD_IDS.map(scoringCard)
      const outcome = summonTriggers(summoned, player.stones, triggerers, player.stones)
      expectSaneOutcome(`#${i}`, player, outcome)
      expect(outcome.scoreDelta).toBeGreaterThanOrEqual(0)
      expect(countStones(outcome.stones)).toBeGreaterThanOrEqual(countStones(player.stones))
    }
  })

  it('召喚費用介於 0 與牌面費用之間；石頭上限不低於 4', () => {
    const next = rng(5)
    for (let i = 0; i < RUNS; i++) {
      const field = Array.from({ length: Math.floor(next() * 9) }, () => BASE_CARDS[Math.floor(next() * BASE_CARDS.length)])
      expect(stoneLimit(field)).toBeGreaterThanOrEqual(BASE_STONE_LIMIT)
      for (const c of BASE_CARDS) {
        const cost = effectiveSummonCost(c, c.cost, field)
        expect(cost, `#${i} ${c.id}`).toBeGreaterThanOrEqual(0)
        expect(cost, `#${i} ${c.id}`).toBeLessThanOrEqual(c.cost)
      }
    }
  })
})
