/**
 * 多人模式由伺服器自動結算的卡牌效果。
 * 牌面依據：The Vale of Eternity Wiki（wiki.gg）的 Korean Cards 列表。
 * 需要玩家選擇的效果見 src/lib/choice-effects.ts；尚未處理的見 UNIMPLEMENTED_EFFECTS。
 */
import { Element, StoneType } from '@/types/cards'
import type { StoneCounts } from '@/lib/stone-payment'

export interface ScoringCard {
  cardId: string
  element: Element
  /** 卡片上印的費用 */
  cost: number
}

export interface ScoringPlayer {
  /** 場上的牌；即時效果時包含剛召喚的這張 */
  field: readonly ScoringCard[]
  /** 手牌張數；即時效果時不含剛召喚的這張 */
  handCount: number
  stones: StoneCounts
  score: number
}

export interface EffectOutcome {
  scoreDelta: number
  stones: StoneCounts
  draw: number
  /** 天狗放回牌庫頂、波瑞阿斯回手牌 */
  moveSelf?: 'HAND' | 'DECK_TOP'
  details: string[]
}

const STONE_NAMES: Readonly<Record<StoneType, string>> = {
  [StoneType.ONE]: '1 點石',
  [StoneType.THREE]: '3 點石',
  [StoneType.SIX]: '6 點石',
  [StoneType.WATER]: '水石',
  [StoneType.FIRE]: '火石',
  [StoneType.EARTH]: '土石',
  [StoneType.WIND]: '風石',
}

function held(stones: StoneCounts, type: StoneType): number {
  return Math.max(0, Math.floor(stones[type] ?? 0))
}

function totalStones(stones: StoneCounts): number {
  return Object.values(StoneType).reduce((sum, type) => sum + held(stones, type), 0)
}

function emptyOutcome(stones: StoneCounts): EffectOutcome {
  return { scoreDelta: 0, stones: { ...stones }, draw: 0, details: [] }
}

function addScore(outcome: EffectOutcome, points: number): EffectOutcome {
  if (points === 0) return outcome
  const detail = points > 0 ? `獲得 ${points} 分` : `失去 ${-points} 分`
  return { ...outcome, scoreDelta: outcome.scoreDelta + points, details: [...outcome.details, detail] }
}

function addStones(outcome: EffectOutcome, type: StoneType, amount: number): EffectOutcome {
  if (amount === 0) return outcome
  const detail = amount > 0 ? `獲得 ${amount} 顆${STONE_NAMES[type]}` : `棄掉 ${-amount} 顆${STONE_NAMES[type]}`
  return {
    ...outcome,
    stones: { ...outcome.stones, [type]: held(outcome.stones, type) + amount },
    details: [...outcome.details, detail],
  }
}

function addDraw(outcome: EffectOutcome, count: number): EffectOutcome {
  return { ...outcome, draw: outcome.draw + count, details: [...outcome.details, `抽 ${count} 張牌`] }
}

const has = (field: readonly ScoringCard[], cardId: string) => field.some(card => card.cardId === cardId)
const countElement = (field: readonly ScoringCard[], element: Element) => field.filter(card => card.element === element).length
const familyCount = (field: readonly ScoringCard[]) => new Set(field.map(card => card.element)).size

/** 依場上的阿耆尼（1 點石 +1）、水之巨人（3、6 點石 +1）、獬豸（3、6 點石價值互換）算出的石頭價值。 */
export function stoneValues(field: readonly ScoringCard[]): Readonly<Record<StoneType, number>> {
  const bonus = has(field, 'W013') ? 1 : 0
  const three = 3 + bonus
  const six = 6 + bonus
  const swapped = has(field, 'W006')
  return {
    [StoneType.ONE]: has(field, 'F012') ? 2 : 1,
    [StoneType.THREE]: swapped ? six : three,
    [StoneType.SIX]: swapped ? three : six,
    [StoneType.WATER]: 1,
    [StoneType.FIRE]: 1,
    [StoneType.EARTH]: 1,
    [StoneType.WIND]: 1,
  }
}

function stoneWorth(player: ScoringPlayer, types: readonly StoneType[]): number {
  const values = stoneValues(player.field)
  return types.reduce((sum, type) => sum + held(player.stones, type) * values[type], 0)
}

type Resolver = (player: ScoringPlayer, start: EffectOutcome) => EffectOutcome

const points = (calc: (player: ScoringPlayer) => number): Resolver =>
  (player, start) => addScore(start, calc(player))

const gainStones = (type: StoneType, amount: number): Resolver =>
  (_player, start) => addStones(start, type, amount)

const draw = (count: number): Resolver => (_player, start) => addDraw(start, count)

const INSTANT_EFFECTS: Readonly<Record<string, Resolver>> = {
  F002: gainStones(StoneType.ONE, 2),
  F003: points(p => [1, 2, 3, 4].every(cost => p.field.some(card => card.cost === cost)) ? 10 : 0),
  F004: points(p => p.handCount),
  F007: points(p => p.field.length),
  F008: points(p => 2 * p.field.filter(card => card.cost <= 2).length),
  F010: points(p => 2 * countElement(p.field, Element.FIRE)),
  F015: points(p => 2 * familyCount(p.field)),
  W001: (p, start) => {
    const worth = stoneWorth(p, Object.values(StoneType))
    const discarded = Object.values(StoneType).reduce((o, type) => addStones(o, type, -held(p.stones, type)), start)
    return addScore(discarded, worth)
  },
  W004: gainStones(StoneType.THREE, 1),
  W009: points(p => stoneWorth(p, [StoneType.THREE])),
  W011: points(() => 7),
  W013: gainStones(StoneType.THREE, 2),
  W015: points(p => 3 * countElement(p.field, Element.WATER)),
  E004: points(() => 6),
  E013: points(p => stoneWorth(p, [StoneType.SIX])),
  E014: (p, start) => {
    const total = totalStones(p.stones)
    return {
      ...start,
      stones: { [StoneType.SIX]: total },
      details: [...start.details, `所有石頭（${total} 顆）換成 6 點石`],
    }
  },
  E015: points(p => 3 * familyCount(p.field)),
  E016: points(p => 4 * countElement(p.field, Element.EARTH)),
  A015: draw(1),
  A002: draw(1),
  A003: (_p, start) => ({ ...addScore(start, 6), moveSelf: 'DECK_TOP' }),
  A004: (p, start) => ({ ...addScore(start, countElement(p.field, Element.WIND)), moveSelf: 'HAND' }),
  A006: draw(1),
  A007: draw(1),
  A013: points(p => 2 * p.handCount),
  A014: points(p => 2 * p.field.length),
  D002: points(p => 5 * countElement(p.field, Element.DRAGON)),
  D003: points(() => 7),
  D004: points(() => 7),
  D005: points(() => 8),
  D006: points(() => 8),
  D009: (_p, start) => {
    const stones = [StoneType.ONE, StoneType.THREE, StoneType.SIX].reduce((o, type) => addStones(o, type, 1), start)
    return addDraw(addScore(stones, 3), 1)
  },
  D010: points(p => 4 * familyCount(p.field)),
}

interface ActiveEffect {
  resolve: Resolver
  /** 需要先棄石頭的效果，持有不足時不能發動 */
  requires?: StoneType
}

/** 「귀환」：結算時把這張牌收回手牌。 */
export const RECOVER_CARD_IDS: readonly string[] = ['F002', 'W004', 'E004', 'A015']

const ACTIVE_EFFECTS: Readonly<Record<string, ActiveEffect>> = {
  F005: { resolve: (_p, s) => addScore(addStones(s, StoneType.ONE, 1), 1) },
  F006: { resolve: gainStones(StoneType.ONE, 4) },
  F009: { resolve: (_p, s) => addScore(addStones(s, StoneType.ONE, -1), 3), requires: StoneType.ONE },
  W003: { resolve: points(p => held(p.stones, StoneType.THREE)) },
  W005: { resolve: points(p => countElement(p.field, Element.DRAGON) === 0 ? 2 : 0) },
  W008: { resolve: gainStones(StoneType.THREE, 1) },
  W014: { resolve: (_p, s) => addScore(addStones(s, StoneType.THREE, -1), 5), requires: StoneType.THREE },
  E008: { resolve: points(p => held(p.stones, StoneType.SIX) > 0 ? 3 : 0) },
  A001: { resolve: points(p => p.field.length === p.handCount ? 3 : 0) },
  A009: { resolve: points(p => familyCount(p.field)) },
  A011: { resolve: (p, s) => p.handCount >= 6 ? addStones(s, StoneType.SIX, 1) : addScore(s, 2) },
  A012: { resolve: points(p => p.field.filter(card => CARDS_WITH_ACTIVE_EFFECT.includes(card.cardId)).length) },
  A010: { resolve: draw(1) },
}

/** 牌面上有 <active> 效果的牌（含需要選擇、尚未自動結算的），芙蕾雅計數用。 */
export const CARDS_WITH_ACTIVE_EFFECT: readonly string[] = [
  'F002', 'F005', 'F006', 'F009', 'F013', 'F014',
  'W003', 'W004', 'W005', 'W007', 'W008', 'W014',
  'E003', 'E007', 'E008', 'E009', 'E010', 'E012', 'E004',
  'A015', 'A001', 'A008', 'A009', 'A011', 'A012', 'A010',
]

/** 牌面上有 <inst> 效果的牌（含免費召喚與需要選擇的），阿斯莫德、巴洛格選收回目標用。 */
export const INSTANT_EFFECT_CARD_IDS: readonly string[] = [
  'F002', 'F003', 'F004', 'F007', 'F008', 'F010', 'F015',
  'W001', 'W004', 'W009', 'W010', 'W011', 'W013', 'W015',
  'E001', 'E004', 'E005', 'E011', 'E013', 'E014', 'E015', 'E016',
  'A015', 'A002', 'A003', 'A004', 'A005', 'A006', 'A007', 'A013', 'A014',
  'D001', 'D002', 'D003', 'D004', 'D005', 'D006', 'D007', 'D008', 'D009', 'D010',
]

/** 目前不自動結算的效果；需要選擇的效果見 src/lib/choice-effects.ts。 */
export const UNIMPLEMENTED_EFFECTS: Readonly<Record<string, string>> = {
  W011: '利維坦：指定玩家棄一張龍（+7 分已自動結算）',
  A005: '精靈：發動所有可發動的結算效果',
  A008: '高階精靈：選擇複製一個結算效果',
  D003: '餘燼：指定玩家棄一張水屬性牌（+7 分已自動結算）',
  D004: '瑪麗娜：指定玩家棄一張火屬性牌（+7 分已自動結算）',
  D005: '巨石：指定玩家棄一張風屬性牌（+8 分已自動結算）',
  D006: '疾風：指定玩家棄一張土屬性牌（+8 分已自動結算）',
  D008: '焦土：選擇複製一個即時效果',
}

/** 召喚後要結算的即時效果；沒有自動結算的即時效果時回傳 null。 */
export function instantEffect(cardId: string, player: ScoringPlayer): EffectOutcome | null {
  const resolve = INSTANT_EFFECTS[cardId]
  return resolve ? resolve(player, emptyOutcome(player.stones)) : null
}

/**
 * 場上永久效果對這次召喚的反應：鳳凰（付的 1 點石每顆 +1）、河童（付 3 點石 +2）、石像鬼（付 6 點石 +3）、
 * 風精靈（+1）、海神之子（召喚水屬性得 2 顆 3 點石）。免費召喚視為沒有付石頭。
 */
export function summonTriggers(
  summoned: ScoringCard,
  payment: StoneCounts,
  triggerers: readonly ScoringCard[],
  stones: StoneCounts
): EffectOutcome {
  return triggerers.reduce((outcome, card) => {
    switch (card.cardId) {
      case 'F011': return addScore(outcome, held(payment, StoneType.ONE))
      case 'W002': return addScore(outcome, held(payment, StoneType.THREE) > 0 ? 2 : 0)
      case 'E006': return addScore(outcome, held(payment, StoneType.SIX) > 0 ? 3 : 0)
      case 'A007': return addScore(outcome, 1)
      case 'W012': return summoned.element === Element.WATER ? addStones(outcome, StoneType.THREE, 2) : outcome
      default: return outcome
    }
  }, emptyOutcome(stones))
}

/** 結算階段會列為待處理的牌：有自動結算的結算效果或收回效果。 */
export function hasActiveEffect(cardId: string): boolean {
  return cardId in ACTIVE_EFFECTS || cardId === 'E009' || RECOVER_CARD_IDS.includes(cardId)
}

/** 結算效果目前能否發動；需要棄石頭的效果要持有該石頭。 */
export function canActivate(cardId: string, stones: StoneCounts): boolean {
  if (!hasActiveEffect(cardId)) return false
  const required = ACTIVE_EFFECTS[cardId]?.requires
  return !required || held(stones, required) > 0
}

/** 結算效果發動；哥布林士兵在沒有對手分數較高時扣 4 分，最低到 0。 */
export function activeEffect(cardId: string, player: ScoringPlayer, opponentScores: readonly number[]): EffectOutcome | null {
  if (cardId === 'E009') {
    const higher = opponentScores.some(score => score > player.score)
    const delta = higher ? 4 : -Math.min(4, player.score)
    return addScore(emptyOutcome(player.stones), delta)
  }
  const effect = ACTIVE_EFFECTS[cardId]
  if (!effect || !canActivate(cardId, player.stones)) return null
  return effect.resolve(player, emptyOutcome(player.stones))
}

export const AUTO_INSTANT_CARD_IDS: readonly string[] = Object.keys(INSTANT_EFFECTS)
export const AUTO_ACTIVE_CARD_IDS: readonly string[] = [...Object.keys(ACTIVE_EFFECTS), 'E009']
export const SUMMON_TRIGGER_CARD_IDS: readonly string[] = ['F011', 'W002', 'E006', 'A007', 'W012']
