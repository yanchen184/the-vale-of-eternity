import { EffectTrigger, EffectType, type CardEffect, type CardTemplate } from '@/types/cards'

/** 免費召喚的選擇。被召喚的牌本身也有免費召喚時，用 then 接著選。 */
export interface FreeSummonChoice {
  targetId: string
  /** 幼年森靈 E001：先棄掉的手牌 */
  discardId?: string
  then?: FreeSummonChoice
}

export type FreeSummonCard = Pick<CardTemplate, 'element' | 'effects'>

export interface SummonZones {
  hand: readonly string[]
  field: readonly string[]
}

export interface FreeSummonOptions {
  discard: 'SELF' | 'HAND_CARD'
  /** 可以棄掉的手牌（HAND_CARD 才有） */
  discardCandidates: string[]
  /** 可以免費召喚的手牌；HAND_CARD 時不能和棄掉的是同一張 */
  targets: string[]
}

export interface SummonOutcome extends SummonZones {
  /** 依序棄掉的牌（自己棄掉的龍蛋、幼年森靈棄掉的手牌） */
  discarded: string[]
  /** 依序免費召喚的牌 */
  freeSummoned: string[]
}

export function freeSummonEffect(card: FreeSummonCard | undefined): CardEffect | undefined {
  return card?.effects.find(
    effect => effect.type === EffectType.FREE_SUMMON && effect.trigger === EffectTrigger.ON_TAME
  )
}

type CardLookup = (instanceId: string) => FreeSummonCard | undefined

/** 被召喚的牌其他即時效果能否在 zones 狀態下完成；沒有傳入時視為都能完成。 */
export type InstantCheck = (summonedId: string, zones: SummonZones) => boolean

const ALWAYS: InstantCheck = () => true

interface FreeSummonPick {
  targetId: string
  discardId?: string
}

/** summonedId 以 pick 結算免費召喚後的手牌與場上。 */
export function afterFreeSummon(summonedId: string, zones: SummonZones, pick: FreeSummonPick): SummonZones {
  const discarded = pick.discardId ?? summonedId
  return {
    hand: zones.hand.filter(id => id !== pick.targetId && id !== discarded),
    field: [...zones.field.filter(id => id !== discarded), pick.targetId],
  }
}

/** 照 choice 走完免費召喚連鎖後，最後上場的牌與手牌、場上；沒有 choice 時就是 summonedId 本身。 */
export function freeSummonChainEnd(
  summonedId: string,
  zones: SummonZones,
  choice: FreeSummonChoice | undefined
): { lastId: string; zones: SummonZones } {
  if (!choice) return { lastId: summonedId, zones }
  const next = afterFreeSummon(summonedId, zones, choice)
  return freeSummonChainEnd(choice.targetId, next, choice.then)
}

/**
 * summonedId 的免費召喚可以選的 (棄牌, 目標) 組合。
 * 目標本身也有免費召喚時，只保留整條連鎖都能完成的目標（fr:365、art:52：即時效果無法完整執行就不能召喚）。
 */
function completablePicks(
  summonedId: string,
  zones: SummonZones,
  maxField: number,
  cardOf: CardLookup,
  instantOk: InstantCheck
): FreeSummonPick[] {
  const effect = freeSummonEffect(cardOf(summonedId))
  if (!effect) return []
  const targets = zones.hand.filter(id => !effect.targetElement || cardOf(id)?.element === effect.targetElement)

  let picks: FreeSummonPick[]
  if (effect.discard === 'SELF') {
    picks = targets.map(targetId => ({ targetId }))
  } else {
    if (zones.field.length >= maxField) return []
    picks = zones.hand.flatMap(discardId => targets.filter(id => id !== discardId).map(targetId => ({ targetId, discardId })))
  }
  return picks.filter(pick => canComplete(pick.targetId, afterFreeSummon(summonedId, zones, pick), maxField, cardOf, instantOk))
}

function canComplete(summonedId: string, zones: SummonZones, maxField: number, cardOf: CardLookup, instantOk: InstantCheck): boolean {
  return freeSummonEffect(cardOf(summonedId))
    ? completablePicks(summonedId, zones, maxField, cardOf, instantOk).length > 0
    : instantOk(summonedId, zones)
}

/**
 * 剛召喚到場上的 summonedId 發動免費召喚時可選的牌；沒有能完成的選法（沒有可召喚的牌、場地滿、連鎖無法完成）回傳 null。
 * zones 為 summonedId 已在場上、已離開手牌後的狀態。
 */
export function freeSummonOptions(
  summonedId: string,
  zones: SummonZones,
  maxField: number,
  cardOf: CardLookup,
  instantOk: InstantCheck = ALWAYS
): FreeSummonOptions | null {
  const effect = freeSummonEffect(cardOf(summonedId))
  const picks = completablePicks(summonedId, zones, maxField, cardOf, instantOk)
  if (!effect || picks.length === 0) return null
  const unique = (ids: (string | undefined)[]) => [...new Set(ids.filter((id): id is string => id !== undefined))]
  return effect.discard === 'SELF'
    ? { discard: 'SELF', discardCandidates: [], targets: unique(picks.map(p => p.targetId)) }
    : { discard: 'HAND_CARD', discardCandidates: unique(picks.map(p => p.discardId)), targets: unique(picks.map(p => p.targetId)) }
}

/** 已選定棄牌（HAND_CARD）或不需棄牌（SELF）時，可以免費召喚的牌。 */
export function freeSummonTargets(
  summonedId: string,
  zones: SummonZones,
  maxField: number,
  cardOf: CardLookup,
  discardId?: string,
  instantOk: InstantCheck = ALWAYS
): string[] {
  return completablePicks(summonedId, zones, maxField, cardOf, instantOk)
    .filter(pick => pick.discardId === discardId)
    .map(pick => pick.targetId)
}

/**
 * 依 choice 結算 summonedId 的免費召喚（可連鎖），回傳結算後的手牌與場上。
 * 條件成立時必須選擇；條件不成立時拒絕召喚（fr:365，即時效果無法完整執行就不能召喚）。
 */
export function resolveFreeSummon(
  summonedId: string,
  zones: SummonZones,
  maxField: number,
  cardOf: CardLookup,
  choice: FreeSummonChoice | undefined,
  instantOk: InstantCheck = ALWAYS
): SummonOutcome {
  const outcome: SummonOutcome = { hand: [...zones.hand], field: [...zones.field], discarded: [], freeSummoned: [] }
  if (!freeSummonEffect(cardOf(summonedId))) {
    if (choice) throw new Error('這張牌沒有免費召喚效果')
    return outcome
  }

  const options = freeSummonOptions(summonedId, zones, maxField, cardOf, instantOk)
  if (!options) {
    if (choice) throw new Error('免費召喚的條件不成立')
    throw new Error('免費召喚效果無法完成，不能召喚這張牌')
  }
  if (!choice) throw new Error('必須選擇要免費召喚的牌')

  const { targetId, discardId } = choice
  if (options.discard === 'HAND_CARD') {
    if (!discardId || !zones.hand.includes(discardId)) throw new Error('必須選 1 張手牌棄掉')
    if (discardId === targetId) throw new Error('棄掉的牌和免費召喚的牌不能是同一張')
  } else if (discardId) {
    throw new Error('這張牌棄掉的是自己，不用選手牌')
  }
  if (!freeSummonTargets(summonedId, zones, maxField, cardOf, discardId, instantOk).includes(targetId)) {
    throw new Error('不能免費召喚這張牌')
  }

  const discarded = discardId ?? summonedId
  const chained = resolveFreeSummon(targetId, afterFreeSummon(summonedId, zones, choice), maxField, cardOf, choice.then, instantOk)
  return {
    hand: chained.hand,
    field: chained.field,
    discarded: [discarded, ...chained.discarded],
    freeSummoned: [targetId, ...chained.freeSummoned],
  }
}