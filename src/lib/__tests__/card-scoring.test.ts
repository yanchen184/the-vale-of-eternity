import { describe, it, expect } from 'vitest'
import { Element, StoneType } from '@/types/cards'
import { getCardById } from '@/data/cards/base-cards'
import {
  activeEffect,
  canActivate,
  hasActiveEffect,
  instantEffect,
  stoneValues,
  summonTriggers,
  AUTO_ACTIVE_CARD_IDS,
  AUTO_INSTANT_CARD_IDS,
  CARDS_WITH_ACTIVE_EFFECT,
  RECOVER_CARD_IDS,
  SUMMON_TRIGGER_CARD_IDS,
  UNIMPLEMENTED_EFFECTS,
  type ScoringCard,
  type ScoringPlayer,
} from '@/lib/card-scoring'

function card(cardId: string): ScoringCard {
  const template = getCardById(cardId)
  if (!template) throw new Error(`unknown card ${cardId}`)
  return { cardId, element: template.element, cost: template.cost }
}

function player(fieldIds: string[], overrides: Partial<ScoringPlayer> = {}): ScoringPlayer {
  return { field: fieldIds.map(card), handCount: 0, stones: {}, score: 0, ...overrides }
}

describe('card-scoring 即時效果', () => {
  it('F002 小惡魔：得 2 顆 1 點石', () => {
    const outcome = instantEffect('F002', player(['F002'], { stones: { [StoneType.ONE]: 1 } }))
    expect(outcome?.stones[StoneType.ONE]).toBe(3)
    expect(outcome?.scoreDelta).toBe(0)
  })

  it('F003 魅魔：場上同時有費用 1、2、3、4 的牌才得 10 分', () => {
    expect(instantEffect('F003', player(['F003', 'F004', 'F006', 'F009', 'F012']))?.scoreDelta).toBe(10)
    expect(instantEffect('F003', player(['F003', 'F004', 'F006', 'F009']))?.scoreDelta).toBe(0)
  })

  it('F004 火狐、A013 樓陀羅：依手牌張數', () => {
    expect(instantEffect('F004', player(['F004'], { handCount: 3 }))?.scoreDelta).toBe(3)
    expect(instantEffect('A013', player(['A013'], { handCount: 3 }))?.scoreDelta).toBe(6)
  })

  it('F007 伊夫利特、A014 麒麟：依場上張數（含自己）', () => {
    expect(instantEffect('F007', player(['F007', 'W002', 'E003']))?.scoreDelta).toBe(3)
    expect(instantEffect('A014', player(['A014', 'W002']))?.scoreDelta).toBe(4)
  })

  it('F008 夢魔：費用 2 以下每張 2 分', () => {
    expect(instantEffect('F008', player(['F008', 'F001', 'W005', 'F009']))?.scoreDelta).toBe(6)
  })

  it('F010 熔岩巨人、W015 波賽頓、E016 沙之巨人、D002 潮汐：依同屬性張數', () => {
    expect(instantEffect('F010', player(['F010', 'F001', 'W002']))?.scoreDelta).toBe(4)
    expect(instantEffect('W015', player(['W015', 'W002', 'F001']))?.scoreDelta).toBe(6)
    expect(instantEffect('E016', player(['E016', 'E003']))?.scoreDelta).toBe(8)
    expect(instantEffect('D002', player(['D002', 'D003']))?.scoreDelta).toBe(10)
  })

  it('F015 蘇爾特、E015 貝希摩斯、D010 永恆：依屬性種類數', () => {
    const field = ['F015', 'W002', 'E003', 'F001']
    expect(instantEffect('F015', player(field))?.scoreDelta).toBe(6)
    expect(instantEffect('E015', player(['E015', 'W002', 'F001']))?.scoreDelta).toBe(9)
    expect(instantEffect('D010', player(['D010', 'W002', 'F001', 'E003', 'A001']))?.scoreDelta).toBe(20)
  })

  it('W001 雪女：棄掉所有石頭，得其價值分數', () => {
    const outcome = instantEffect('W001', player(['W001'], {
      stones: { [StoneType.ONE]: 2, [StoneType.THREE]: 1, [StoneType.SIX]: 1 },
    }))
    expect(outcome?.scoreDelta).toBe(11)
    expect(outcome?.stones[StoneType.ONE]).toBe(0)
    expect(outcome?.stones[StoneType.THREE]).toBe(0)
    expect(outcome?.stones[StoneType.SIX]).toBe(0)
  })

  it('W001 雪女：場上有阿耆尼時 1 點石價值 2', () => {
    const outcome = instantEffect('W001', player(['W001', 'F012'], { stones: { [StoneType.ONE]: 2 } }))
    expect(outcome?.scoreDelta).toBe(4)
  })

  it('W009 崇高雪女：得 3 點石價值，不棄石頭', () => {
    const outcome = instantEffect('W009', player(['W009'], { stones: { [StoneType.THREE]: 2 } }))
    expect(outcome?.scoreDelta).toBe(6)
    expect(outcome?.stones[StoneType.THREE]).toBe(2)
  })

  it('E013 岩石魔像：得 6 點石價值；獬豸互換後 6 點石算 3', () => {
    expect(instantEffect('E013', player(['E013'], { stones: { [StoneType.SIX]: 2 } }))?.scoreDelta).toBe(12)
    expect(instantEffect('E013', player(['E013', 'W006'], { stones: { [StoneType.SIX]: 2 } }))?.scoreDelta).toBe(6)
  })

  it('E014 石魔像：所有石頭換成同數量的 6 點石', () => {
    const outcome = instantEffect('E014', player(['E014'], {
      stones: { [StoneType.ONE]: 3, [StoneType.THREE]: 1 },
    }))
    expect(outcome?.stones).toEqual({ [StoneType.SIX]: 4 })
  })

  it('W004 溫蒂妮、W013 水之巨人：得 3 點石', () => {
    expect(instantEffect('W004', player(['W004']))?.stones[StoneType.THREE]).toBe(1)
    expect(instantEffect('W013', player(['W013']))?.stones[StoneType.THREE]).toBe(2)
  })

  it('A003 天狗：得 6 分並放回牌庫頂；A004 波瑞阿斯：依風屬性得分並回手牌', () => {
    expect(instantEffect('A003', player(['A003']))).toMatchObject({ scoreDelta: 6, moveSelf: 'DECK_TOP' })
    expect(instantEffect('A004', player(['A004', 'A001']))).toMatchObject({ scoreDelta: 2, moveSelf: 'HAND' })
  })

  it('抽牌：A015、A002、A006、A007 各抽 1 張', () => {
    for (const id of ['A015', 'A002', 'A006', 'A007']) {
      expect(instantEffect(id, player([id]))?.draw).toBe(1)
    }
  })

  it('D009 柳樹龍：1、3、6 點石各一、3 分、抽 1 張', () => {
    const outcome = instantEffect('D009', player(['D009']))
    expect(outcome).toMatchObject({ scoreDelta: 3, draw: 1 })
    expect(outcome?.stones).toMatchObject({ [StoneType.ONE]: 1, [StoneType.THREE]: 1, [StoneType.SIX]: 1 })
  })

  it('固定分數：W011 7、E004 6、D003/D004 7、D005/D006 8', () => {
    const expected: Record<string, number> = { W011: 7, E004: 6, D003: 7, D004: 7, D005: 8, D006: 8 }
    for (const [id, score] of Object.entries(expected)) {
      expect(instantEffect(id, player([id]))?.scoreDelta).toBe(score)
    }
  })

  it('沒有自動即時效果的牌回傳 null', () => {
    expect(instantEffect('F001', player(['F001']))).toBeNull()
    expect(instantEffect('F005', player(['F005']))).toBeNull()
  })
})

describe('card-scoring 召喚觸發', () => {
  const summoned = card('F005')

  it('F011 鳳凰：付的每顆 1 點石 +1', () => {
    expect(summonTriggers(summoned, { [StoneType.ONE]: 2 }, [card('F011')], {}).scoreDelta).toBe(2)
  })

  it('W002 河童、E006 石像鬼：付 3／6 點石才得分', () => {
    expect(summonTriggers(summoned, { [StoneType.THREE]: 1 }, [card('W002')], {}).scoreDelta).toBe(2)
    expect(summonTriggers(summoned, { [StoneType.ONE]: 1 }, [card('W002')], {}).scoreDelta).toBe(0)
    expect(summonTriggers(summoned, { [StoneType.SIX]: 1 }, [card('E006')], {}).scoreDelta).toBe(3)
  })

  it('A007 風精靈：每次召喚 +1，免費召喚也算', () => {
    expect(summonTriggers(summoned, {}, [card('A007')], {}).scoreDelta).toBe(1)
  })

  it('W012 海神之子：只有召喚水屬性時得 2 顆 3 點石', () => {
    expect(summonTriggers(card('W002'), {}, [card('W012')], {}).stones[StoneType.THREE]).toBe(2)
    expect(summonTriggers(summoned, {}, [card('W012')], {}).stones[StoneType.THREE] ?? 0).toBe(0)
  })
})

describe('card-scoring 結算效果', () => {
  it('F005 火蜥蜴：1 點石 + 1 分', () => {
    const outcome = activeEffect('F005', player(['F005']), [])
    expect(outcome).toMatchObject({ scoreDelta: 1, stones: { [StoneType.ONE]: 1 } })
  })

  it('F009 燃燒骷髏：沒有 1 點石不能發動，有則棄 1 顆得 3 分', () => {
    expect(canActivate('F009', {})).toBe(false)
    expect(activeEffect('F009', player(['F009']), [])).toBeNull()
    const outcome = activeEffect('F009', player(['F009'], { stones: { [StoneType.ONE]: 2 } }), [])
    expect(outcome).toMatchObject({ scoreDelta: 3, stones: { [StoneType.ONE]: 1 } })
  })

  it('W014 卡律布狄斯：需要 3 點石，棄 1 顆得 5 分', () => {
    expect(canActivate('W014', { [StoneType.ONE]: 3 })).toBe(false)
    const outcome = activeEffect('W014', player(['W014'], { stones: { [StoneType.THREE]: 1 } }), [])
    expect(outcome).toMatchObject({ scoreDelta: 5, stones: { [StoneType.THREE]: 0 } })
  })

  it('W005 尼斯湖水怪：場上沒有龍才得 2 分', () => {
    expect(activeEffect('W005', player(['W005']), [])?.scoreDelta).toBe(2)
    expect(activeEffect('W005', player(['W005', 'D002']), [])?.scoreDelta).toBe(0)
  })

  it('E009 哥布林士兵：有對手分數較高 +4，否則 -4 且不低於 0', () => {
    expect(activeEffect('E009', player(['E009'], { score: 5 }), [9])?.scoreDelta).toBe(4)
    expect(activeEffect('E009', player(['E009'], { score: 5 }), [5])?.scoreDelta).toBe(-4)
    expect(activeEffect('E009', player(['E009'], { score: 2 }), [1])?.scoreDelta).toBe(-2)
    expect(activeEffect('E009', player(['E009'], { score: 0 }), [0])?.scoreDelta).toBe(0)
  })

  it('A001 鷹身女妖：場上張數等於手牌張數才得 3 分', () => {
    expect(activeEffect('A001', player(['A001', 'F001'], { handCount: 2 }), [])?.scoreDelta).toBe(3)
    expect(activeEffect('A001', player(['A001'], { handCount: 2 }), [])?.scoreDelta).toBe(0)
  })

  it('A011 奧丁：手牌 6 張以上得 6 點石，否則 2 分', () => {
    expect(activeEffect('A011', player(['A011'], { handCount: 6 }), [])?.stones[StoneType.SIX]).toBe(1)
    expect(activeEffect('A011', player(['A011'], { handCount: 5 }), [])?.scoreDelta).toBe(2)
  })

  it('A012 芙蕾雅：場上有結算效果的牌每張 1 分', () => {
    expect(activeEffect('A012', player(['A012', 'F005', 'F001']), [])?.scoreDelta).toBe(2)
  })

  it('收回牌與沒有結算效果的牌', () => {
    for (const id of RECOVER_CARD_IDS) expect(hasActiveEffect(id)).toBe(true)
    expect(hasActiveEffect('F001')).toBe(false)
    expect(activeEffect('F001', player(['F001']), [])).toBeNull()
  })
})

describe('card-scoring 與牌庫資料一致', () => {
  it('stoneValues：水之巨人 +1、獬豸互換', () => {
    expect(stoneValues([card('W013')])).toMatchObject({ [StoneType.THREE]: 4, [StoneType.SIX]: 7 })
    expect(stoneValues([card('W006')])).toMatchObject({ [StoneType.THREE]: 6, [StoneType.SIX]: 3 })
  })

  it('所有列出的卡號都存在於基礎牌庫', () => {
    const ids = [
      ...AUTO_INSTANT_CARD_IDS, ...AUTO_ACTIVE_CARD_IDS, ...SUMMON_TRIGGER_CARD_IDS,
      ...CARDS_WITH_ACTIVE_EFFECT, ...RECOVER_CARD_IDS, ...Object.keys(UNIMPLEMENTED_EFFECTS),
    ]
    for (const id of ids) expect(getCardById(id), id).toBeDefined()
  })

  it('牌面費用依韓文牌表', () => {
    const costs: Record<string, number> = {
      F002: 0, F003: 0, E004: 6, A015: 3, A001: 3, D001: 3, W009: 3, D010: 12,
    }
    for (const [id, cost] of Object.entries(costs)) expect(getCardById(id)?.cost, id).toBe(cost)
  })

  it('龍的棄牌目標屬性依韓文牌表', () => {
    const targets: Record<string, Element> = {
      D003: Element.WATER, D004: Element.FIRE, D005: Element.WIND, D006: Element.EARTH,
    }
    for (const [id, element] of Object.entries(targets)) {
      const discard = getCardById(id)?.effects.find(e => e.targetElement)
      expect(discard?.targetElement, id).toBe(element)
    }
  })
})
