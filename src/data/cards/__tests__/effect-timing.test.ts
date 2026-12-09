import { describe, expect, it } from 'vitest'
import { BASE_CARDS } from '@/data/cards/base-cards'
import { EffectTrigger, EffectType } from '@/types/cards'
import { CARDS_WITH_ACTIVE_EFFECT, RECOVER_CARD_IDS } from '@/lib/card-scoring'

const ACTIVE_ONLY = CARDS_WITH_ACTIVE_EFFECT.filter(id => !RECOVER_CARD_IDS.includes(id) && id !== 'F002')

describe('卡片資料的效果時機與結算程式一致', () => {
  it.each(ACTIVE_ONLY)('%s 的效果在結算階段（ON_SCORE）', id => {
    const card = BASE_CARDS.find(c => c.id === id)
    expect(card).toBeDefined()
    const triggers = card!.effects.filter(e => e.type !== EffectType.NONE).map(e => e.trigger)
    expect(triggers).toContain(EffectTrigger.ON_SCORE)
    expect(triggers).not.toContain(EffectTrigger.ON_TAME)
    expect(triggers).not.toContain(EffectTrigger.PERMANENT)
  })

  it.each(RECOVER_CARD_IDS)('%s 的收回效果在結算階段（ON_SCORE）', id => {
    const card = BASE_CARDS.find(c => c.id === id)
    const recover = card!.effects.filter(e => e.type === EffectType.RECOVER_CARD)
    expect(recover).toHaveLength(1)
    expect(recover[0].trigger).toBe(EffectTrigger.ON_SCORE)
  })
})
