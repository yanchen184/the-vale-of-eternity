/**
 * 需要玩家選擇的卡牌效果：由呼叫端傳入選擇，這裡驗證並算出結果。
 * 牌面依據：The Vale of Eternity Wiki（wiki.gg）的 Korean Cards 列表。
 */
import { Element, ELEMENT_NAMES_TW, StoneType } from '@/types/cards'
import type { StoneCounts } from '@/lib/stone-payment'
import {
  AUTO_ACTIVE_CARD_IDS,
  AUTO_INSTANT_CARD_IDS,
  INSTANT_EFFECT_CARD_IDS,
  RECOVER_CARD_IDS,
  activeEffect,
  instantEffect,
  type EffectOutcome,
  type ScoringCard,
  type ScoringPlayer,
} from '@/lib/card-scoring'

export interface ChoiceCard extends ScoringCard {
  instanceId: string
  name: string
  /** 其他玩家場上的牌：該玩家的 id */
  ownerId?: string
}

export interface ChoiceOpponent {
  playerId: string
  score: number
  /** 該玩家場上的牌，獵人選棄牌目標用 */
  field?: readonly ChoiceCard[]
}

export interface ChoiceContext {
  /** 正在結算效果的玩家 */
  playerId?: string
  /** 正在結算效果的這張牌 */
  self: ChoiceCard
  /** 場上的牌，包含 self */
  field: readonly ChoiceCard[]
  hand: readonly ChoiceCard[]
  discard: readonly ChoiceCard[]
  stones: StoneCounts
  score: number
  opponents: readonly ChoiceOpponent[]
}

/** 玩家的選擇；各卡用到的欄位見 CHOICE_SPECS。 */
export interface EffectChoice {
  option?: string
  options?: string[]
  cardIds?: string[]
  targetPlayerId?: string
  /** 高階精靈、焦炎龍複製的效果本身需要選擇時的選擇 */
  copy?: EffectChoice
}

export interface ChoiceResult {
  outcome: EffectOutcome
  discardFromHand: string[]
  discardFromField: string[]
  /** 收回手牌的場上牌 */
  recoverFromField: string[]
  /** 從棄牌堆拿回手牌 */
  takeFromDiscard: string[]
  steal?: { playerId: string; points: number }
  /** 由其他玩家棄掉的場上牌 */
  discardFromPlayer?: { playerId: string; cardIds: string[] }
  /** 獵人：被指定的玩家場上有 2 張以上符合的牌，由該玩家自己選 1 張棄掉 */
  hunterDiscard?: { playerId: string; candidateIds: string[] }
  /** 精靈 A005：發動場上所有可發動的結算效果 */
  activateAll?: boolean
}

export type ChoiceSource = 'hand' | 'field' | 'discard'

/** 選牌類效果：從哪裡選、可選哪些、張數範圍。 */
export interface CardChoiceSpec {
  source: ChoiceSource
  min: number
  max: number
  eligible: (card: ChoiceCard, ctx: ChoiceContext) => boolean
}

export const HYDRA_OPTIONS = ['SIX', 'DRAW', 'THREES', 'POINTS'] as const
export const SNAIL_OPTIONS = ['THREE_TO_SIX', 'SIX_TO_THREES'] as const
export const BASILISK_OPTIONS = ['LOSE_0', 'LOSE_1', 'LOSE_2'] as const

/** 選項在畫面上的文字 */
export const CHOICE_OPTION_LABELS: Readonly<Record<string, string>> = {
  SIX: '獲得 1 顆 6 點石',
  DRAW: '抽 1 張牌',
  THREES: '獲得 2 顆 3 點石',
  POINTS: '獲得 4 分',
  THREE_TO_SIX: '交出 1 顆 3 點石，換 1 顆 6 點石',
  SIX_TO_THREES: '交出 1 顆 6 點石，換 3 顆 3 點石',
  LOSE_0: '失去 0 分，獲得 1 顆 1 點石',
  LOSE_1: '失去 1 分，獲得 1 顆 3 點石',
  LOSE_2: '失去 2 分，獲得 1 顆 6 點石',
}

const BASILISK: Readonly<Record<string, { lose: number; stone: StoneType }>> = {
  LOSE_0: { lose: 0, stone: StoneType.ONE },
  LOSE_1: { lose: 1, stone: StoneType.THREE },
  LOSE_2: { lose: 2, stone: StoneType.SIX },
}

const hasInstant = (card: ChoiceCard) => INSTANT_EFFECT_CARD_IDS.includes(card.cardId)
const isOther = (card: ChoiceCard, ctx: ChoiceContext) => card.instanceId !== ctx.self.instanceId

const scoringPlayerOf = (ctx: ChoiceContext): ScoringPlayer =>
  ({ field: ctx.field, handCount: ctx.hand.length, stones: ctx.stones, score: ctx.score })
const opponentScores = (ctx: ChoiceContext) => ctx.opponents.map(o => o.score)

/** 精靈：召喚時發動場上所有可發動的結算效果 */
export const GENIE_CARD_ID = 'A005'

/** 獵人：分數之外，指定玩家棄掉場上 1 張該屬性的牌 */
export const HUNTER_TARGET_ELEMENTS: Readonly<Record<string, Element>> = {
  W011: Element.DRAGON,
  D003: Element.WATER,
  D004: Element.FIRE,
  D005: Element.WIND,
  D006: Element.EARTH,
}

/** 焦炎龍不複製的即時效果：免費召喚（E001、D001）、獵人（W011、D003–D006）、其他焦炎龍。 */
export const UNCOPYABLE_INSTANT_CARD_IDS: readonly string[] = ['E001', 'D001', 'W011', 'D003', 'D004', 'D005', 'D006', 'D008']

/** 高階精靈能複製的場上另一張牌的結算效果：要能由高階精靈完整執行，不複製另一張高階精靈。 */
function copyableActive(card: ChoiceCard, ctx: ChoiceContext): boolean {
  if (!isOther(card, ctx) || card.cardId === 'A008') return false
  if (RECOVER_CARD_IDS.includes(card.cardId)) return true
  if (CHOICE_ACTIVE_CARD_IDS.includes(card.cardId)) return choiceEffectAvailable(card.cardId, ctx)
  return AUTO_ACTIVE_CARD_IDS.includes(card.cardId) && activeEffect(card.cardId, scoringPlayerOf(ctx), opponentScores(ctx)) !== null
}

/** 焦炎龍能複製的場上另一張牌的即時效果。 */
function copyableInstant(card: ChoiceCard, ctx: ChoiceContext): boolean {
  if (!isOther(card, ctx) || UNCOPYABLE_INSTANT_CARD_IDS.includes(card.cardId)) return false
  if (CHOICE_INSTANT_CARD_IDS.includes(card.cardId)) return choiceEffectAvailable(card.cardId, ctx)
  return card.cardId === GENIE_CARD_ID || AUTO_INSTANT_CARD_IDS.includes(card.cardId)
}

const hasUncopyableInstant = (ctx: ChoiceContext) =>
  ctx.field.some(card => isOther(card, ctx) && UNCOPYABLE_INSTANT_CARD_IDS.includes(card.cardId))

export const CARD_CHOICE_SPECS: Readonly<Record<string, CardChoiceSpec>> = {
  F013: { source: 'field', min: 1, max: 1, eligible: card => card.cost <= 2 && hasInstant(card) },
  F014: { source: 'field', min: 1, max: 1, eligible: card => card.element === Element.FIRE && hasInstant(card) },
  E005: { source: 'hand', min: 1, max: 1, eligible: () => true },
  E010: { source: 'hand', min: 1, max: 1, eligible: () => true },
  E011: { source: 'field', min: 0, max: 3, eligible: isOther },
  E012: { source: 'discard', min: 1, max: 1, eligible: card => card.element === Element.EARTH },
  D007: { source: 'field', min: 1, max: 1, eligible: isOther },
  A008: { source: 'field', min: 1, max: 1, eligible: copyableActive },
  D008: { source: 'field', min: 1, max: 1, eligible: copyableInstant },
}

/** 獵人能指定的玩家（含自己）與各自場上符合屬性的牌；沒有符合的牌的玩家不列入。 */
export function hunterTargetPlayers(cardId: string, ctx: ChoiceContext): ChoiceOpponent[] {
  const element = HUNTER_TARGET_ELEMENTS[cardId]
  if (element === undefined) return []
  const own = ctx.field.filter(card => isOther(card, ctx) && card.element === element)
  const others = ctx.opponents.map(o => ({ ...o, field: (o.field ?? []).filter(card => card.element === element) }))
  return [{ playerId: ctx.playerId ?? '', score: ctx.score, field: own }, ...others]
    .filter(p => p.field.length > 0)
}

/** 召喚時要玩家選擇的即時效果 */
export const CHOICE_INSTANT_CARD_IDS: readonly string[] = ['W010', 'E005', 'E011', 'D007', 'D008', ...Object.keys(HUNTER_TARGET_ELEMENTS)]
/** 結算時要玩家選擇的結算效果 */
export const CHOICE_ACTIVE_CARD_IDS: readonly string[] = ['F013', 'F014', 'W007', 'E003', 'E007', 'E010', 'E012', 'A008']
/** 複製別張牌效果的牌 */
export const COPY_CARD_IDS: readonly string[] = ['A008', 'D008']

const STONE_NAMES: Readonly<Partial<Record<StoneType, string>>> = {
  [StoneType.ONE]: '1 點石',
  [StoneType.THREE]: '3 點石',
  [StoneType.SIX]: '6 點石',
}

function held(stones: StoneCounts, type: StoneType): number {
  return Math.max(0, Math.floor(stones[type] ?? 0))
}

function cardsIn(source: ChoiceSource, ctx: ChoiceContext): readonly ChoiceCard[] {
  switch (source) {
    case 'hand': return ctx.hand
    case 'field': return ctx.field
    case 'discard': return ctx.discard
  }
}

/** 選牌類效果目前可選的牌 */
export function choiceTargets(cardId: string, ctx: ChoiceContext): ChoiceCard[] {
  const spec = CARD_CHOICE_SPECS[cardId]
  return spec ? cardsIn(spec.source, ctx).filter(card => spec.eligible(card, ctx)) : []
}

/** 效果能否完整執行；不能時即時效果的牌不能召喚、結算效果不能發動。 */
export function choiceEffectAvailable(cardId: string, ctx: ChoiceContext): boolean {
  if (cardId === 'D008' && hasUncopyableInstant(ctx)) return true
  const spec = CARD_CHOICE_SPECS[cardId]
  if (spec) return choiceTargets(cardId, ctx).length >= spec.min
  if (HUNTER_TARGET_ELEMENTS[cardId] !== undefined) return hunterTargetPlayers(cardId, ctx).length > 0
  switch (cardId) {
    case 'W007': return held(ctx.stones, StoneType.THREE) > 0 || held(ctx.stones, StoneType.SIX) > 0
    case 'E003': return ctx.opponents.length > 0
    case 'W010':
    case 'E007': return true
    default: return false
  }
}

export interface ChoiceZones {
  hand: readonly string[]
  field: readonly string[]
  discard?: readonly string[]
  /** 其他玩家場上的牌 */
  others?: readonly { playerId: string; field: readonly string[] }[]
}

export type ChoiceCardLookup = (instanceId: string) => ChoiceCard | undefined

/** 以 instanceId 的手牌、場上、棄牌堆組出 ChoiceContext；找不到 selfId 時回傳 null。 */
export function zoneChoiceContext(
  selfId: string,
  zones: ChoiceZones,
  cardOf: ChoiceCardLookup,
  rest: Partial<Pick<ChoiceContext, 'playerId' | 'stones' | 'score' | 'opponents'>> = {}
): ChoiceContext | null {
  const self = cardOf(selfId)
  if (!self) return null
  const lookup = (ids: readonly string[] = []) => ids.flatMap(id => {
    const card = cardOf(id)
    return card ? [card] : []
  })
  const fieldOf = (playerId: string) => zones.others?.find(o => o.playerId === playerId)?.field
  const opponents = rest.opponents ?? (zones.others ?? []).map(o => ({ playerId: o.playerId, score: 0 }))
  return {
    ...(rest.playerId === undefined ? {} : { playerId: rest.playerId }),
    self,
    field: lookup(zones.field),
    hand: lookup(zones.hand),
    discard: lookup(zones.discard),
    stones: rest.stones ?? {},
    score: rest.score ?? 0,
    opponents: opponents.map(o => {
      const field = fieldOf(o.playerId)
      return field ? { ...o, field: lookup(field) } : o
    }),
  }
}

/**
 * 召喚到場上的 selfId 的選擇型即時效果能否完成；不是選擇型即時效果時回傳 true。
 * 這類效果的條件只跟手牌與各玩家場上有關，zones 為召喚後的狀態。
 */
export function instantChoiceAvailable(selfId: string, zones: ChoiceZones, cardOf: ChoiceCardLookup): boolean {
  const self = cardOf(selfId)
  if (!self || !CHOICE_INSTANT_CARD_IDS.includes(self.cardId)) return true
  const ctx = zoneChoiceContext(selfId, zones, cardOf)
  return ctx !== null && choiceEffectAvailable(self.cardId, ctx)
}

/** 畫面要讓玩家做的選擇；選項已濾掉目前無法執行的。 */
export type ChoicePrompt =
  | { kind: 'cards'; source: ChoiceSource; targets: ChoiceCard[]; min: number; max: number }
  | { kind: 'option'; options: string[]; count: 1 | 2 }
  /** element：獵人，玩家選好後由被指定的玩家棄掉場上 1 張該屬性的牌 */
  | { kind: 'player'; players: ChoiceOpponent[]; element?: Element }

export function choicePrompt(cardId: string, ctx: ChoiceContext): ChoicePrompt | null {
  if (!choiceEffectAvailable(cardId, ctx)) return null
  const spec = CARD_CHOICE_SPECS[cardId]
  if (spec) {
    const targets = choiceTargets(cardId, ctx)
    return targets.length === 0
      ? { kind: 'cards', source: spec.source, targets, min: 0, max: 0 }
      : { kind: 'cards', source: spec.source, targets, min: spec.min, max: spec.max }
  }
  switch (cardId) {
    case 'W007': {
      const options = SNAIL_OPTIONS.filter(o =>
        held(ctx.stones, o === 'THREE_TO_SIX' ? StoneType.THREE : StoneType.SIX) > 0)
      return { kind: 'option', options, count: 1 }
    }
    case 'W010': return { kind: 'option', options: [...HYDRA_OPTIONS], count: 2 }
    case 'E007': return { kind: 'option', options: BASILISK_OPTIONS.filter(o => BASILISK[o].lose <= ctx.score), count: 1 }
    case 'E003': return { kind: 'player', players: [...ctx.opponents] }
    default:
      return HUNTER_TARGET_ELEMENTS[cardId] === undefined
        ? null
        : { kind: 'player', players: hunterTargetPlayers(cardId, ctx), element: HUNTER_TARGET_ELEMENTS[cardId] }
  }
}

/** 複製的效果本身需要選擇的牌：高階精靈複製結算效果、焦炎龍複製即時效果。 */
function nestedChoiceIds(cardId: string): readonly string[] {
  return cardId === 'A008' ? CHOICE_ACTIVE_CARD_IDS : CHOICE_INSTANT_CARD_IDS
}

/** 高階精靈、焦炎龍選定複製目標後，複製的效果還要玩家做的選擇；不需要時回傳 null。 */
export function copiedChoicePrompt(cardId: string, ctx: ChoiceContext, targetInstanceId: string): ChoicePrompt | null {
  const target = choiceTargets(cardId, ctx).find(card => card.instanceId === targetInstanceId)
  if (!target || !nestedChoiceIds(cardId).includes(target.cardId)) return null
  return choicePrompt(target.cardId, ctx)
}

class Builder {
  private result: ChoiceResult

  constructor(stones: StoneCounts) {
    this.result = {
      outcome: { scoreDelta: 0, stones: { ...stones }, draw: 0, details: [] },
      discardFromHand: [], discardFromField: [], recoverFromField: [], takeFromDiscard: [],
    }
  }

  score(points: number, detail?: string): this {
    if (points === 0) return this
    const text = detail ?? (points > 0 ? `獲得 ${points} 分` : `失去 ${-points} 分`)
    const outcome = this.result.outcome
    this.result = { ...this.result, outcome: { ...outcome, scoreDelta: outcome.scoreDelta + points, details: [...outcome.details, text] } }
    return this
  }

  stones(type: StoneType, amount: number): this {
    const outcome = this.result.outcome
    const detail = amount > 0 ? `獲得 ${amount} 顆${STONE_NAMES[type]}` : `交出 ${-amount} 顆${STONE_NAMES[type]}`
    this.result = {
      ...this.result,
      outcome: { ...outcome, stones: { ...outcome.stones, [type]: held(outcome.stones, type) + amount }, details: [...outcome.details, detail] },
    }
    return this
  }

  draw(count: number): this {
    const outcome = this.result.outcome
    this.result = { ...this.result, outcome: { ...outcome, draw: outcome.draw + count, details: [...outcome.details, `抽 ${count} 張牌`] } }
    return this
  }

  move(key: 'discardFromHand' | 'discardFromField' | 'recoverFromField' | 'takeFromDiscard', ids: string[], detail: string): this {
    const outcome = this.result.outcome
    this.result = { ...this.result, [key]: [...this.result[key], ...ids], outcome: { ...outcome, details: [...outcome.details, detail] } }
    return this
  }

  steal(playerId: string, points: number): this {
    this.result = { ...this.result, steal: { playerId, points } }
    return this.score(points, `從對手奪得 ${points} 分`)
  }

  build(): ChoiceResult {
    return this.result
  }
}

function pickCards(cardId: string, ctx: ChoiceContext, choice: EffectChoice): ChoiceCard[] {
  const spec = CARD_CHOICE_SPECS[cardId]
  const ids = choice.cardIds ?? []
  if (new Set(ids).size !== ids.length) throw new Error('選擇的牌重複')
  if (ids.length < spec.min || ids.length > spec.max) {
    throw new Error(spec.min === spec.max ? `請選擇 ${spec.min} 張牌` : `請選擇 ${spec.min} 到 ${spec.max} 張牌`)
  }
  const eligible = choiceTargets(cardId, ctx)
  return ids.map(id => {
    const card = eligible.find(c => c.instanceId === id)
    if (!card) throw new Error('選擇的牌不符合效果條件')
    return card
  })
}

function oneOf<T extends string>(value: string | undefined, allowed: readonly T[]): T {
  if (!value || !allowed.includes(value as T)) throw new Error('請選擇效果選項')
  return value as T
}

const names = (cards: readonly ChoiceCard[]) => cards.map(c => c.name).join('、')

const MAX_CHOICE_ITEMS = 10
const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function optionalString(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'string') throw new Error('選擇格式不正確')
  return value
}

function optionalStrings(value: unknown): string[] | undefined {
  if (value === undefined || value === null) return undefined
  if (!Array.isArray(value) || value.length > MAX_CHOICE_ITEMS || !value.every(v => typeof v === 'string')) {
    throw new Error('選擇格式不正確')
  }
  return [...value]
}

/** 把外部傳入的選擇整理成 EffectChoice；格式不對時拋錯。copy 只允許一層。 */
export function normalizeChoice(raw: unknown, nested = false): EffectChoice | undefined {
  if (raw === undefined || raw === null) return undefined
  if (!isPlainObject(raw)) throw new Error('選擇格式不正確')
  if (nested && raw.copy !== undefined && raw.copy !== null) throw new Error('選擇格式不正確')
  const choice: EffectChoice = {}
  const copy = nested ? undefined : normalizeChoice(raw.copy, true)
  if (copy !== undefined) choice.copy = copy
  const option = optionalString(raw.option)
  const options = optionalStrings(raw.options)
  const cardIds = optionalStrings(raw.cardIds)
  const targetPlayerId = optionalString(raw.targetPlayerId)
  if (option !== undefined) choice.option = option
  if (options !== undefined) choice.options = options
  if (cardIds !== undefined) choice.cardIds = cardIds
  if (targetPlayerId !== undefined) choice.targetPlayerId = targetPlayerId
  return choice
}

/** 召喚時各張牌的選擇，以牌的 instanceId 為鍵。 */
export function normalizeChoices(raw: unknown): Record<string, EffectChoice> {
  if (raw === undefined || raw === null) return {}
  if (!isPlainObject(raw) || Object.keys(raw).length > MAX_CHOICE_ITEMS) throw new Error('選擇格式不正確')
  const result: Record<string, EffectChoice> = {}
  for (const [id, value] of Object.entries(raw)) {
    const choice = normalizeChoice(value)
    if (choice) result[id] = choice
  }
  return result
}

const withLeadingDetail = (result: ChoiceResult, detail: string): ChoiceResult =>
  ({ ...result, outcome: { ...result.outcome, details: [detail, ...result.outcome.details] } })

/**
 * 高階精靈複製結算效果、焦炎龍複製即時效果，由這張牌執行：
 * 複製到收回效果時收回的是這張牌，複製到天狗、波瑞阿斯時移動的也是這張牌。
 */
function resolveCopy(cardId: string, ctx: ChoiceContext, choice: EffectChoice): ChoiceResult {
  const b = new Builder(ctx.stones)
  if (choiceTargets(cardId, ctx).length === 0) {
    if ((choice.cardIds ?? []).length > 0 || choice.copy) throw new Error('選擇的牌不符合效果條件')
    return b.build()
  }
  const [target] = pickCards(cardId, ctx, choice)
  const label = `複製${target.name}的效果`
  if (nestedChoiceIds(cardId).includes(target.cardId)) {
    return withLeadingDetail(resolveChoiceEffect(target.cardId, ctx, choice.copy), label)
  }
  if (choice.copy) throw new Error('這個效果不需要再選擇')
  if (target.cardId === GENIE_CARD_ID) {
    return { ...withLeadingDetail(b.build(), `${label}：發動場上所有可發動的結算效果`), activateAll: true }
  }
  if (cardId === 'A008' && RECOVER_CARD_IDS.includes(target.cardId)) {
    return b.move('recoverFromField', [ctx.self.instanceId], `${label}：收回${ctx.self.name}`).build()
  }
  const player = scoringPlayerOf(ctx)
  const outcome = cardId === 'A008'
    ? activeEffect(target.cardId, player, opponentScores(ctx))
    : instantEffect(target.cardId, player)
  if (!outcome) throw new Error('目前無法完整執行這張牌的效果')
  return withLeadingDetail({ ...b.build(), outcome }, label)
}

/** 獵人：只有 1 張符合的牌時直接棄掉；2 張以上時交給被指定的玩家自己選。 */
function resolveHunter(cardId: string, ctx: ChoiceContext, c: EffectChoice, b: Builder): ChoiceResult {
  const target = hunterTargetPlayers(cardId, ctx).find(p => p.playerId === c.targetPlayerId)
  if (!target) throw new Error(`請選擇場上有${ELEMENT_NAMES_TW[HUNTER_TARGET_ELEMENTS[cardId]]}屬性牌的玩家`)
  const candidates = target.field ?? []
  const isSelf = target.playerId === (ctx.playerId ?? '')
  if (candidates.length > 1) {
    const result = b.build()
    return {
      ...result,
      hunterDiscard: { playerId: target.playerId, candidateIds: candidates.map(card => card.instanceId) },
      outcome: { ...result.outcome, details: [...result.outcome.details, isSelf ? '由自己選擇棄掉的牌' : '由被指定的玩家選擇棄掉的牌'] },
    }
  }
  const [card] = candidates
  if (isSelf) return b.move('discardFromField', [card.instanceId], `棄掉自己場上的 ${card.name}`).build()
  const result = b.build()
  return {
    ...result,
    discardFromPlayer: { playerId: target.playerId, cardIds: [card.instanceId] },
    outcome: { ...result.outcome, details: [...result.outcome.details, `對手棄掉場上的 ${card.name}`] },
  }
}

/** 驗證選擇並算出效果結果；選擇不合法或效果無法執行時拋錯。 */
export function resolveChoiceEffect(cardId: string, ctx: ChoiceContext, choice: EffectChoice | undefined): ChoiceResult {
  if (!choiceEffectAvailable(cardId, ctx)) throw new Error('目前無法完整執行這張牌的效果')
  const c = choice ?? {}
  const b = new Builder(ctx.stones)
  switch (cardId) {
    case 'W007': {
      const option = oneOf(c.option, SNAIL_OPTIONS)
      if (option === 'THREE_TO_SIX') {
        if (held(ctx.stones, StoneType.THREE) < 1) throw new Error('沒有 3 點石可以交換')
        return b.stones(StoneType.THREE, -1).stones(StoneType.SIX, 1).build()
      }
      if (held(ctx.stones, StoneType.SIX) < 1) throw new Error('沒有 6 點石可以交換')
      return b.stones(StoneType.SIX, -1).stones(StoneType.THREE, 3).build()
    }
    case 'W010': {
      const options = c.options ?? []
      if (options.length !== 2 || new Set(options).size !== 2) throw new Error('請選擇兩個不同的選項')
      for (const option of options) {
        switch (oneOf(option, HYDRA_OPTIONS)) {
          case 'SIX': b.stones(StoneType.SIX, 1); break
          case 'DRAW': b.draw(1); break
          case 'THREES': b.stones(StoneType.THREE, 2); break
          case 'POINTS': b.score(4); break
        }
      }
      return b.build()
    }
    case 'E003': {
      const target = ctx.opponents.find(o => o.playerId === c.targetPlayerId)
      if (!target) throw new Error('請選擇一位對手')
      return b.steal(target.playerId, Math.min(1, target.score)).build()
    }
    case 'E007': {
      const { lose, stone } = BASILISK[oneOf(c.option, BASILISK_OPTIONS)]
      if (ctx.score < lose) throw new Error(`分數不足 ${lose} 分`)
      return b.score(-lose).stones(stone, 1).build()
    }
    case 'E005': {
      const cards = pickCards(cardId, ctx, c)
      return b.move('discardFromHand', cards.map(x => x.instanceId), `棄掉手牌 ${names(cards)}`).score(cards[0].cost).build()
    }
    case 'E010': {
      const cards = pickCards(cardId, ctx, c)
      return b.move('discardFromHand', cards.map(x => x.instanceId), `棄掉手牌 ${names(cards)}`).stones(StoneType.SIX, 1).build()
    }
    case 'E011': {
      const cards = pickCards(cardId, ctx, c)
      return cards.length === 0 ? b.build() : b.move('discardFromField', cards.map(x => x.instanceId), `棄掉場上的 ${names(cards)}`).build()
    }
    case 'E012': {
      const cards = pickCards(cardId, ctx, c)
      return b.move('takeFromDiscard', cards.map(x => x.instanceId), `從棄牌堆拿回 ${names(cards)}`).build()
    }
    case 'F013':
    case 'F014': {
      const cards = pickCards(cardId, ctx, c)
      return b.move('recoverFromField', cards.map(x => x.instanceId), `收回 ${names(cards)}`).build()
    }
    case 'D007': {
      const cards = pickCards(cardId, ctx, c)
      return b.move('recoverFromField', cards.map(x => x.instanceId), `收回 ${names(cards)}`).score(cards[0].cost).build()
    }
    case 'A008':
    case 'D008':
      return resolveCopy(cardId, ctx, c)
    case 'W011':
    case 'D003':
    case 'D004':
    case 'D005':
    case 'D006': {
      return resolveHunter(cardId, ctx, c, b)
    }
    default:
      throw new Error('這張牌沒有需要選擇的效果')
  }
}
