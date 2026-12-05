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

/**
 * 剛召喚到場上的 summonedId 發動免費召喚時可選的牌；條件不成立（沒有可召喚的牌或場地滿）回傳 null。
 * zones 為 summonedId 已在場上、已離開手牌後的狀態。
 */
export function freeSummonOptions(
  summonedId: string,
  zones: SummonZones,
  maxField: number,
  cardOf: (instanceId: string) => FreeSummonCard | undefined
): FreeSummonOptions | null {
  const effect = freeSummonEffect(cardOf(summonedId))
  if (!effect) return null
  const matches = (id: string) => !effect.targetElement || cardOf(id)?.element === effect.targetElement

  if (effect.discard === 'SELF') {
    const targets = zones.hand.filter(matches)
    return targets.length > 0 ? { discard: 'SELF', discardCandidates: [], targets } : null
  }

  const targets = zones.hand.filter(matches)
  const canResolve = zones.field.length < maxField && zones.hand.length >= 2 && targets.length > 0
  return canResolve ? { discard: 'HAND_CARD', discardCandidates: [...zones.hand], targets } : null
}

/**
 * 依 choice 結算 summonedId 的免費召喚（可連鎖），回傳結算後的手牌與場上。
 * 條件成立時必須選擇；條件不成立時，strict 為 true 則拒絕召喚，否則效果不發動。
 */
export function resolveFreeSummon(
  summonedId: string,
  zones: SummonZones,
  maxField: number,
  cardOf: (instanceId: string) => FreeSummonCard | undefined,
  choice: FreeSummonChoice | undefined,
  strict: boolean
): SummonOutcome {
  const outcome: SummonOutcome = { hand: [...zones.hand], field: [...zones.field], discarded: [], freeSummoned: [] }
  if (!freeSummonEffect(cardOf(summonedId))) {
    if (choice) throw new Error('這張牌沒有免費召喚效果')
    return outcome
  }

  const options = freeSummonOptions(summonedId, zones, maxField, cardOf)
  if (!options) {
    if (choice) throw new Error('免費召喚的條件不成立')
    if (strict) throw new Error('免費召喚效果無法完成，不能召喚這張牌')
    return outcome
  }
  if (!choice) throw new Error('必須選擇要免費召喚的牌')

  const { targetId, discardId } = choice
  if (options.discard === 'HAND_CARD') {
    if (!discardId || !options.discardCandidates.includes(discardId)) throw new Error('必須選 1 張手牌棄掉')
    if (discardId === targetId) throw new Error('棄掉的牌和免費召喚的牌不能是同一張')
  } else if (discardId) {
    throw new Error('這張牌棄掉的是自己，不用選手牌')
  }
  if (!options.targets.includes(targetId)) throw new Error('不能免費召喚這張牌')

  const discarded = options.discard === 'SELF' ? summonedId : discardId!
  const next: SummonZones = {
    hand: zones.hand.filter(id => id !== targetId && id !== discarded),
    field: [...zones.field.filter(id => id !== discarded), targetId],
  }
  const chained = resolveFreeSummon(targetId, next, maxField, cardOf, choice.then, strict)
  return {
    hand: chained.hand,
    field: chained.field,
    discarded: [discarded, ...chained.discarded],
    freeSummoned: [targetId, ...chained.freeSummoned],
  }
}
