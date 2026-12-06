/**
 * 回合結束（ON_SCORE）效果的純計算版本，供結算 transaction 使用。
 * 支援目前標為已實作的結算效果型別；數值規則與 EffectProcessor 相同。
 */
import { getBaseCardById } from '@/data/cards'
import type { CardEffect, CardTemplate } from '@/types/cards'
import { EffectTrigger, EffectType, Element, StoneType } from '@/types/cards'
import type { CardInstanceData, PlayerState, StonePool } from './multiplayer-game'

export interface OnScoreEffectOutcome {
  readonly stones: StonePool
  readonly score: number
  readonly scoreChange: number
  readonly stonesGained: number
  readonly allSuccessful: boolean
}

type Cards = Readonly<Record<string, CardInstanceData>>

function fieldTemplates(field: readonly string[], cards: Cards): CardTemplate[] {
  return field
    .map(id => (cards[id] ? getBaseCardById(cards[id].cardId) : undefined))
    .filter((t): t is CardTemplate => !!t)
}

function addStones(stones: StonePool, gained: readonly { type: StoneType; amount: number }[], times = 1): StonePool {
  const next = { ...stones }
  for (const { type, amount } of gained) next[type] = (next[type] || 0) + amount * times
  return next
}

function conditionalAreaCount(triggerCardId: string, templates: readonly CardTemplate[]): number {
  switch (triggerCardId) {
    case 'F003': {
      const costs = new Set(templates.map(t => t.cost))
      return [1, 2, 3, 4].every(cost => costs.has(cost)) ? 1 : 0
    }
    case 'F005':
      return 1
    case 'F008':
      return templates.filter(t => t.cost <= 2).length
    default:
      return templates.length
  }
}

function perElementScore(triggerCardId: string, templates: readonly CardTemplate[]): number | null {
  switch (triggerCardId) {
    case 'F010':
      return templates.filter(t => t.element === Element.FIRE).length * 2
    case 'W015':
      return templates.filter(t => t.element === Element.WATER).length * 3
    case 'A012':
      return templates.filter(t => t.effects.some(e => e.trigger === EffectTrigger.ON_SCORE)).length
    default:
      return null
  }
}

interface RunningState {
  stones: StonePool
  score: number
  scoreChange: number
  stonesGained: number
}

/** 套用單一效果；無法執行時回傳 null，狀態不變。 */
function applyOne(
  effect: CardEffect,
  state: RunningState,
  triggerCardId: string,
  templates: readonly CardTemplate[],
  fieldSize: number
): RunningState | null {
  switch (effect.type) {
    case EffectType.EARN_STONES: {
      if (!effect.stones?.length) return null
      const gained = effect.stones.reduce((sum, s) => sum + s.amount, 0)
      return { ...state, stones: addStones(state.stones, effect.stones), stonesGained: state.stonesGained + gained }
    }
    case EffectType.EXCHANGE_STONES: {
      if (triggerCardId !== 'F009') return state
      if ((state.stones[StoneType.ONE] || 0) < 1) return null
      const points = effect.value || 3
      return {
        ...state,
        stones: { ...state.stones, [StoneType.ONE]: state.stones[StoneType.ONE] - 1 },
        score: state.score + points,
        scoreChange: state.scoreChange + points,
      }
    }
    case EffectType.CONDITIONAL_AREA: {
      const points = conditionalAreaCount(triggerCardId, templates) * (effect.value || 1)
      return { ...state, score: state.score + points, scoreChange: state.scoreChange + points }
    }
    case EffectType.EARN_PER_ELEMENT: {
      const points = perElementScore(triggerCardId, templates)
      if (points !== null) {
        return { ...state, score: state.score + points, scoreChange: state.scoreChange + points }
      }
      if (!effect.stones?.length) return null
      const gained = effect.stones.reduce((sum, s) => sum + s.amount * fieldSize, 0)
      return { ...state, stones: addStones(state.stones, effect.stones, fieldSize), stonesGained: state.stonesGained + gained }
    }
    default:
      return null
  }
}

/** 依序套用一張牌的回合結束效果，回傳新的石頭與分數；不修改傳入的玩家資料。 */
export function applyOnScoreEffects(
  player: Readonly<PlayerState>,
  cards: Cards,
  cardInstanceId: string,
  effects: readonly CardEffect[],
  emptyPool: StonePool
): OnScoreEffectOutcome {
  const triggerCardId = cards[cardInstanceId]?.cardId ?? ''
  const field = Array.isArray(player.field) ? player.field : []
  const templates = fieldTemplates(field, cards)
  let state: RunningState = {
    stones: { ...emptyPool, ...(player.stones || {}) },
    score: player.score || 0,
    scoreChange: 0,
    stonesGained: 0,
  }
  let allSuccessful = true
  for (const effect of effects) {
    const next = applyOne(effect, state, triggerCardId, templates, field.length)
    if (next) state = next
    else allSuccessful = false
  }
  return { ...state, allSuccessful }
}
