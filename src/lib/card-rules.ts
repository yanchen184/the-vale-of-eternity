import { EffectTrigger, EffectType, StoneType, type CardTemplate, type Element } from '@/types/cards'
import type { StoneCounts } from '@/lib/stone-payment'

export const BASE_STONE_LIMIT = 4

type RuleCard = Pick<CardTemplate, 'element' | 'effects'>

function permanentEffects(cards: readonly RuleCard[], type: EffectType) {
  return cards.flatMap(card =>
    card.effects.filter(effect => effect.type === type && effect.trigger === EffectTrigger.PERMANENT)
  )
}

/** 石頭總顆數（不論面額與種類） */
export function countStones(stones: StoneCounts | null | undefined): number {
  return Object.values(StoneType).reduce(
    (sum, type) => sum + Math.max(0, Math.floor(stones?.[type] ?? 0)),
    0
  )
}

/** 持有石頭的顆數上限：4，加上場上 INCREASE_STONE_LIMIT 永久效果 */
export function stoneLimit(fieldCards: readonly RuleCard[]): number {
  return permanentEffects(fieldCards, EffectType.INCREASE_STONE_LIMIT).reduce(
    (limit, effect) => limit + (effect.value ?? 0),
    BASE_STONE_LIMIT
  )
}

/** 超過上限、必須先丟掉的顆數 */
export function excessStones(stones: StoneCounts | null | undefined, limit: number): number {
  return Math.max(0, countStones(stones) - limit)
}

function appliesTo(effect: { targetElement?: Element }, card: { element?: Element }): boolean {
  return !effect.targetElement || effect.targetElement === card.element
}

/**
 * 召喚費用。場上有 REDUCE_COST（固定費用）效果適用時，費用固定為其 value，不再受降費影響；
 * 否則套用 DECREASE_COST 永久效果，可疊加，最低 0。
 * 沒有 targetElement 的效果套用到所有牌；有的只套用到同屬性的牌。
 */
export function effectiveSummonCost(
  card: { element?: Element },
  baseCost: number,
  fieldCards: readonly RuleCard[]
): number {
  const fixedCosts = permanentEffects(fieldCards, EffectType.REDUCE_COST)
    .filter(effect => appliesTo(effect, card))
    .map(effect => effect.value ?? 0)
  if (fixedCosts.length > 0) return Math.min(...fixedCosts)

  const reduction = permanentEffects(fieldCards, EffectType.DECREASE_COST)
    .filter(effect => appliesTo(effect, card))
    .reduce((sum, effect) => sum + (effect.value ?? 0), 0)
  return Math.max(0, baseCost - reduction)
}
