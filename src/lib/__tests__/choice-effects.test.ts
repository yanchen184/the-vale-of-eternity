import { describe, expect, it } from 'vitest'
import { Element, StoneType } from '@/types/cards'
import { CARDS_WITH_ACTIVE_EFFECT, INSTANT_EFFECT_CARD_IDS, UNIMPLEMENTED_EFFECTS } from '@/lib/card-scoring'
import {
  CARD_CHOICE_SPECS, CHOICE_ACTIVE_CARD_IDS, CHOICE_INSTANT_CARD_IDS, choiceEffectAvailable, choicePrompt,
  copiedChoicePrompt, instantChoiceAvailable, normalizeChoice, normalizeChoices, resolveChoiceEffect, zoneChoiceContext,
  type ChoiceCard, type ChoiceContext,
} from '@/lib/choice-effects'

const card = (instanceId: string, cardId: string, element: Element, cost: number): ChoiceCard =>
  ({ instanceId, cardId, element, cost, name: cardId })

const SELF = card('self', 'X000', Element.EARTH, 0)

function ctx(overrides: Partial<ChoiceContext> = {}): ChoiceContext {
  const self = overrides.self ?? SELF
  return {
    self,
    field: [self],
    hand: [],
    discard: [],
    stones: {},
    score: 0,
    opponents: [],
    ...overrides,
  }
}

describe('分類', () => {
  it('選擇型效果的牌面分類正確：即時效果在 INSTANT 清單，結算效果在 ACTIVE 清單，且不在未實作清單', () => {
    for (const id of CHOICE_INSTANT_CARD_IDS) expect(INSTANT_EFFECT_CARD_IDS).toContain(id)
    for (const id of CHOICE_ACTIVE_CARD_IDS) expect(CARDS_WITH_ACTIVE_EFFECT).toContain(id)
    for (const id of [...CHOICE_INSTANT_CARD_IDS, ...CHOICE_ACTIVE_CARD_IDS]) expect(UNIMPLEMENTED_EFFECTS[id]).toBeUndefined()
    for (const id of Object.keys(CARD_CHOICE_SPECS)) {
      expect([...CHOICE_INSTANT_CARD_IDS, ...CHOICE_ACTIVE_CARD_IDS]).toContain(id)
    }
  })
})

describe('選牌類效果', () => {
  const lowInstant = card('f2', 'F002', Element.FIRE, 2)
  const highInstant = card('f7', 'F007', Element.FIRE, 5)
  const noInstant = card('f1', 'F001', Element.FIRE, 1)

  it('F013 只能收回費用 ≤ 2 且有即時效果的場上牌', () => {
    const c = ctx({ field: [SELF, lowInstant, highInstant, noInstant] })
    expect(choicePrompt('F013', c)).toMatchObject({ kind: 'cards', source: 'field', min: 1, max: 1, targets: [lowInstant] })
    expect(resolveChoiceEffect('F013', c, { cardIds: ['f2'] }).recoverFromField).toEqual(['f2'])
    expect(() => resolveChoiceEffect('F013', c, { cardIds: ['f7'] })).toThrow('不符合效果條件')
    expect(() => resolveChoiceEffect('F013', c, {})).toThrow('請選擇 1 張牌')
  })

  it('F014 只能收回有即時效果的火屬性場上牌', () => {
    const water = card('w1', 'W001', Element.WATER, 1)
    const c = ctx({ field: [SELF, highInstant, water] })
    expect(choicePrompt('F014', c)).toMatchObject({ targets: [highInstant] })
    expect(() => resolveChoiceEffect('F014', c, { cardIds: ['w1'] })).toThrow('不符合效果條件')
  })

  it('沒有符合條件的牌時效果不可用、提示為 null、結算拋錯', () => {
    const c = ctx({ field: [SELF, noInstant] })
    expect(choiceEffectAvailable('F013', c)).toBe(false)
    expect(choicePrompt('F013', c)).toBeNull()
    expect(() => resolveChoiceEffect('F013', c, { cardIds: ['f1'] })).toThrow('無法完整執行')
  })

  it('E005 棄 1 張手牌，得到等同其費用的分數', () => {
    const c = ctx({ hand: [highInstant] })
    const result = resolveChoiceEffect('E005', c, { cardIds: ['f7'] })
    expect([result.discardFromHand, result.outcome.scoreDelta]).toEqual([['f7'], 5])
    expect(choiceEffectAvailable('E005', ctx())).toBe(false)
  })

  it('E010 棄 1 張手牌，獲得 1 顆 6 點石', () => {
    const result = resolveChoiceEffect('E010', ctx({ hand: [noInstant], stones: { SIX: 1 } }), { cardIds: ['f1'] })
    expect([result.discardFromHand, result.outcome.stones.SIX]).toEqual([['f1'], 2])
  })

  it('E011 可棄 0 到 3 張自己以外的場上牌，不能選自己或重複', () => {
    const c = ctx({ field: [SELF, lowInstant, highInstant] })
    expect(resolveChoiceEffect('E011', c, { cardIds: [] }).discardFromField).toEqual([])
    expect(resolveChoiceEffect('E011', c, { cardIds: ['f2', 'f7'] }).discardFromField).toEqual(['f2', 'f7'])
    expect(() => resolveChoiceEffect('E011', c, { cardIds: ['self'] })).toThrow('不符合效果條件')
    expect(() => resolveChoiceEffect('E011', c, { cardIds: ['f2', 'f2'] })).toThrow('重複')
    expect(choiceEffectAvailable('E011', ctx())).toBe(true)
  })

  it('E012 從棄牌堆拿回 1 張土屬性牌', () => {
    const earth = card('e4', 'E004', Element.EARTH, 6)
    const c = ctx({ discard: [earth, noInstant] })
    expect(resolveChoiceEffect('E012', c, { cardIds: ['e4'] }).takeFromDiscard).toEqual(['e4'])
    expect(() => resolveChoiceEffect('E012', c, { cardIds: ['f1'] })).toThrow('不符合效果條件')
  })

  it('D007 收回自己以外的 1 張場上牌，得到等同其費用的分數；場上只有自己時不可用', () => {
    const c = ctx({ field: [SELF, highInstant] })
    const result = resolveChoiceEffect('D007', c, { cardIds: ['f7'] })
    expect([result.recoverFromField, result.outcome.scoreDelta]).toEqual([['f7'], 5])
    expect(choiceEffectAvailable('D007', ctx())).toBe(false)
  })
})

describe('選項類效果', () => {
  it('W007 依持有的石頭交換；選項只列出持有的那種', () => {
    const threes = ctx({ stones: { [StoneType.THREE]: 1 } })
    expect(choicePrompt('W007', threes)).toEqual({ kind: 'option', options: ['THREE_TO_SIX'], count: 1 })
    expect(resolveChoiceEffect('W007', threes, { option: 'THREE_TO_SIX' }).outcome.stones).toMatchObject({ THREE: 0, SIX: 1 })
    expect(() => resolveChoiceEffect('W007', threes, { option: 'SIX_TO_THREES' })).toThrow('沒有 6 點石')

    const six = ctx({ stones: { [StoneType.SIX]: 1 } })
    expect(resolveChoiceEffect('W007', six, { option: 'SIX_TO_THREES' }).outcome.stones).toMatchObject({ THREE: 3, SIX: 0 })
    expect(choiceEffectAvailable('W007', ctx())).toBe(false)
  })

  it('W010 選兩個不同選項並各自結算', () => {
    const result = resolveChoiceEffect('W010', ctx(), { options: ['DRAW', 'POINTS'] })
    expect([result.outcome.draw, result.outcome.scoreDelta]).toEqual([1, 4])
    expect(resolveChoiceEffect('W010', ctx(), { options: ['SIX', 'THREES'] }).outcome.stones).toMatchObject({ SIX: 1, THREE: 2 })
    expect(() => resolveChoiceEffect('W010', ctx(), { options: ['DRAW', 'DRAW'] })).toThrow('兩個不同')
    expect(() => resolveChoiceEffect('W010', ctx(), { options: ['DRAW'] })).toThrow('兩個不同')
    expect(() => resolveChoiceEffect('W010', ctx(), { options: ['DRAW', 'NOPE'] })).toThrow('效果選項')
    expect(choicePrompt('W010', ctx())).toEqual({ kind: 'option', options: ['SIX', 'DRAW', 'THREES', 'POINTS'], count: 2 })
  })

  it('E007 失去 0/1/2 分換 1/3/6 點石；選項只列分數夠扣的', () => {
    expect(choicePrompt('E007', ctx({ score: 1 }))).toEqual({ kind: 'option', options: ['LOSE_0', 'LOSE_1'], count: 1 })
    const result = resolveChoiceEffect('E007', ctx({ score: 5 }), { option: 'LOSE_2' })
    expect([result.outcome.scoreDelta, result.outcome.stones.SIX]).toEqual([-2, 1])
    expect(() => resolveChoiceEffect('E007', ctx({ score: 1 }), { option: 'LOSE_2' })).toThrow('分數不足')
  })

  it('E003 從指定對手奪得 1 分；對手 0 分時奪得 0 分；沒有對手時不可用', () => {
    const c = ctx({ opponents: [{ playerId: 'p1', score: 3 }, { playerId: 'p2', score: 0 }] })
    expect(choicePrompt('E003', c)).toEqual({ kind: 'player', players: c.opponents })
    const result = resolveChoiceEffect('E003', c, { targetPlayerId: 'p1' })
    expect([result.steal, result.outcome.scoreDelta]).toEqual([{ playerId: 'p1', points: 1 }, 1])
    expect(resolveChoiceEffect('E003', c, { targetPlayerId: 'p2' }).steal).toEqual({ playerId: 'p2', points: 0 })
    expect(() => resolveChoiceEffect('E003', c, { targetPlayerId: 'p9' })).toThrow('請選擇一位對手')
    expect(choiceEffectAvailable('E003', ctx())).toBe(false)
  })

  it('不是選擇型效果的牌：不可用且結算拋錯', () => {
    expect(choiceEffectAvailable('F001', ctx())).toBe(false)
    expect(choicePrompt('F001', ctx())).toBeNull()
    expect(() => resolveChoiceEffect('F001', ctx(), {})).toThrow('無法完整執行')
  })
})

describe('複製類效果', () => {
  const genie = card('self', 'A008', Element.WIND, 5)
  const scorch = card('self', 'D008', Element.DRAGON, 9)
  const w008 = card('w8', 'W008', Element.WATER, 2)
  const f002 = card('f2', 'F002', Element.FIRE, 1)
  const f009 = card('f9', 'F009', Element.FIRE, 3)
  const e010 = card('e10', 'E010', Element.EARTH, 3)
  const e005 = card('e5', 'E005', Element.EARTH, 2)
  const w011 = card('w11', 'W011', Element.WATER, 9)
  const otherGenie = card('a8', 'A008', Element.WIND, 5)
  const handCard = card('h1', 'F007', Element.FIRE, 5)

  it('A008 只能複製其他可發動的結算效果，不含自己與其他高階精靈', () => {
    const c = ctx({ self: genie, field: [genie, w008, f002, f009, otherGenie, e005] })
    expect(choicePrompt('A008', c)).toMatchObject({ kind: 'cards', source: 'field', min: 1, max: 1, targets: [w008, f002] })
    const result = resolveChoiceEffect('A008', c, { cardIds: ['w8'] })
    expect([result.outcome.stones.THREE, result.outcome.details[0]]).toEqual([1, '複製W008的效果'])
    expect(() => resolveChoiceEffect('A008', c, { cardIds: ['f9'] })).toThrow('不符合效果條件')
    expect(() => resolveChoiceEffect('A008', c, { cardIds: ['w8'], copy: { cardIds: [] } })).toThrow('不需要再選擇')
    expect(choiceEffectAvailable('A008', ctx({ self: genie, field: [genie, otherGenie] }))).toBe(false)
  })

  it('A008 複製收回效果時收回的是高階精靈自己', () => {
    const c = ctx({ self: genie, field: [genie, f002] })
    expect(resolveChoiceEffect('A008', c, { cardIds: ['f2'] }).recoverFromField).toEqual(['self'])
  })

  it('A008 複製需要選擇的結算效果時，要一併給被複製效果的選擇', () => {
    const c = ctx({ self: genie, field: [genie, e010], hand: [handCard] })
    expect(copiedChoicePrompt('A008', c, 'e10')).toMatchObject({ kind: 'cards', source: 'hand', targets: [handCard] })
    expect(copiedChoicePrompt('A008', c, 'missing')).toBeNull()
    const result = resolveChoiceEffect('A008', c, { cardIds: ['e10'], copy: { cardIds: ['h1'] } })
    expect([result.discardFromHand, result.outcome.stones.SIX]).toEqual([['h1'], 1])
    expect(() => resolveChoiceEffect('A008', c, { cardIds: ['e10'] })).toThrow()
  })

  it('D008 複製其他牌的即時效果；需要選擇的即時效果要一併給選擇', () => {
    const auto = ctx({ self: scorch, field: [scorch, f002] })
    expect(resolveChoiceEffect('D008', auto, { cardIds: ['f2'] }).outcome.stones.ONE).toBe(2)
    const nested = ctx({ self: scorch, field: [scorch, e005], hand: [handCard] })
    expect(copiedChoicePrompt('D008', nested, 'e5')).toMatchObject({ kind: 'cards', source: 'hand' })
    expect(resolveChoiceEffect('D008', nested, { cardIds: ['e5'], copy: { cardIds: ['h1'] } }).outcome.scoreDelta).toBe(5)
  })

  it('D008 場上只有無法複製的即時效果時照常召喚、沒有效果；沒有即時效果的牌時不能召喚', () => {
    const onlyUncopyable = ctx({ self: scorch, field: [scorch, w011] })
    expect(choiceEffectAvailable('D008', onlyUncopyable)).toBe(true)
    expect(choicePrompt('D008', onlyUncopyable)).toEqual({ kind: 'cards', source: 'field', targets: [], min: 0, max: 0 })
    expect(resolveChoiceEffect('D008', onlyUncopyable, {}).outcome.scoreDelta).toBe(0)
    expect(() => resolveChoiceEffect('D008', onlyUncopyable, { cardIds: ['w11'] })).toThrow('不符合效果條件')
    expect(choiceEffectAvailable('D008', ctx({ self: scorch, field: [scorch, w008] }))).toBe(false)
  })
})

describe('外部輸入整理', () => {
  it('normalizeChoice 只接受一層 copy', () => {
    expect(normalizeChoice({ cardIds: ['a'], copy: { cardIds: ['b'] } })).toEqual({ cardIds: ['a'], copy: { cardIds: ['b'] } })
    expect(() => normalizeChoice({ copy: { copy: {} } })).toThrow('選擇格式不正確')
    expect(() => normalizeChoice({ copy: 'x' })).toThrow('選擇格式不正確')
  })

  it('normalizeChoice 接受 null、去掉 null 欄位、拒絕錯誤型別與過長陣列', () => {
    expect(normalizeChoice(null)).toBeUndefined()
    expect(normalizeChoice({ option: 'A', options: null, cardIds: ['x'], targetPlayerId: null })).toEqual({ option: 'A', cardIds: ['x'] })
    expect(() => normalizeChoice('A')).toThrow('選擇格式不正確')
    expect(() => normalizeChoice([])).toThrow('選擇格式不正確')
    expect(() => normalizeChoice({ option: 1 })).toThrow('選擇格式不正確')
    expect(() => normalizeChoice({ cardIds: [1] })).toThrow('選擇格式不正確')
    expect(() => normalizeChoice({ cardIds: Array.from({ length: 11 }, (_, i) => `c${i}`) })).toThrow('選擇格式不正確')
  })

  it('normalizeChoices 以 instanceId 為鍵，略過 null，拒絕超過 10 個鍵', () => {
    expect(normalizeChoices(undefined)).toEqual({})
    expect(normalizeChoices({ a: { option: 'X' }, b: null })).toEqual({ a: { option: 'X' } })
    expect(() => normalizeChoices(Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`k${i}`, {}])))).toThrow('選擇格式不正確')
    expect(() => normalizeChoices([])).toThrow('選擇格式不正確')
  })
})

describe('以 instanceId 組 context', () => {
  const cards: Record<string, ChoiceCard> = {
    d7: card('d7', 'D007', Element.DRAGON, 8),
    f1: card('f1', 'F001', Element.FIRE, 1),
    w10: card('w10', 'W010', Element.WATER, 5),
  }
  const cardOf = (id: string) => cards[id]

  it('zoneChoiceContext 略過找不到的牌；找不到自己時回傳 null', () => {
    const c = zoneChoiceContext('d7', { hand: ['f1', 'missing'], field: ['d7'] }, cardOf, { score: 3 })
    expect(c).toMatchObject({ self: cards.d7, hand: [cards.f1], field: [cards.d7], discard: [], stones: {}, score: 3, opponents: [] })
    expect(zoneChoiceContext('missing', { hand: [], field: [] }, cardOf)).toBeNull()
  })

  it('instantChoiceAvailable：D007 場上要有其他牌；W010 一律可用；非選擇型即時效果回傳 true', () => {
    expect(instantChoiceAvailable('d7', { hand: ['f1'], field: ['d7'] }, cardOf)).toBe(false)
    expect(instantChoiceAvailable('d7', { hand: [], field: ['f1', 'd7'] }, cardOf)).toBe(true)
    expect(instantChoiceAvailable('w10', { hand: [], field: ['w10'] }, cardOf)).toBe(true)
    expect(instantChoiceAvailable('f1', { hand: [], field: ['f1'] }, cardOf)).toBe(true)
  })
})

describe('獵人：指定玩家棄掉場上 1 張指定屬性的牌', () => {
  const hunters: Record<string, Element> = {
    W011: Element.DRAGON, D003: Element.WATER, D004: Element.FIRE, D005: Element.WIND, D006: Element.EARTH,
  }
  const own = (instanceId: string, element: Element) => card(instanceId, 'X100', element, 1)
  const theirs = (instanceId: string, element: Element, ownerId: string): ChoiceCard =>
    ({ ...card(instanceId, 'X200', element, 2), ownerId })

  it('五張獵人都是選擇型即時效果', () => {
    for (const id of Object.keys(hunters)) expect(CHOICE_INSTANT_CARD_IDS).toContain(id)
  })

  it('召喚者只選玩家：可選場上有該屬性牌的自己或對手，只列出該屬性的牌', () => {
    for (const [id, element] of Object.entries(hunters)) {
      const self = card('self', id, Element.WATER, 9)
      const mine = own('m1', element)
      const other = element === Element.FIRE ? Element.EARTH : Element.FIRE
      const p1Card = theirs('p1c', element, 'p1')
      const c = ctx({
        self,
        playerId: 'p0',
        score: 3,
        field: [self, mine, own('m2', other)],
        opponents: [
          { playerId: 'p1', score: 5, field: [p1Card, theirs('p1x', other, 'p1')] },
          { playerId: 'p2', score: 0, field: [theirs('p2x', other, 'p2')] },
        ],
      })
      expect(choicePrompt(id, c)).toEqual({
        kind: 'player',
        players: [
          { playerId: 'p0', score: 3, field: [mine] },
          { playerId: 'p1', score: 5, field: [p1Card] },
        ],
        element,
      })
      expect(() => resolveChoiceEffect(id, c, { targetPlayerId: 'p2' })).toThrow('請選擇場上有')
      expect(() => resolveChoiceEffect(id, c, {})).toThrow('請選擇場上有')
    }
  })

  it('被指定的玩家該屬性牌只有 1 張時直接棄掉；指定自己時棄自己場上的牌', () => {
    const self = card('self', 'W011', Element.WATER, 9)
    const c = ctx({
      self,
      playerId: 'p0',
      field: [self, own('m1', Element.DRAGON)],
      opponents: [{ playerId: 'p1', score: 0, field: [theirs('p1c', Element.DRAGON, 'p1')] }],
    })
    const theirsResult = resolveChoiceEffect('W011', c, { targetPlayerId: 'p1' })
    expect([theirsResult.discardFromPlayer, theirsResult.discardFromField, theirsResult.hunterDiscard])
      .toEqual([{ playerId: 'p1', cardIds: ['p1c'] }, [], undefined])
    const ownResult = resolveChoiceEffect('W011', c, { targetPlayerId: 'p0' })
    expect([ownResult.discardFromPlayer, ownResult.discardFromField, ownResult.hunterDiscard]).toEqual([undefined, ['m1'], undefined])
  })

  it('被指定的玩家該屬性牌有 2 張以上時不替他選，交給該玩家自己選', () => {
    const self = card('self', 'D004', Element.WATER, 9)
    const c = ctx({
      self,
      playerId: 'p0',
      field: [self, own('m1', Element.FIRE), own('m2', Element.FIRE)],
      opponents: [{ playerId: 'p1', score: 0, field: [theirs('a', Element.FIRE, 'p1'), theirs('b', Element.FIRE, 'p1'), theirs('c', Element.WIND, 'p1')] }],
    })
    const result = resolveChoiceEffect('D004', c, { targetPlayerId: 'p1' })
    expect([result.discardFromPlayer, result.discardFromField, result.hunterDiscard])
      .toEqual([undefined, [], { playerId: 'p1', candidateIds: ['a', 'b'] }])
    expect(resolveChoiceEffect('D004', c, { targetPlayerId: 'p0' }).hunterDiscard).toEqual({ playerId: 'p0', candidateIds: ['m1', 'm2'] })
  })

  it('所有玩家場上都沒有符合屬性的牌時不能召喚', () => {
    const self = card('self', 'W011', Element.WATER, 9)
    const c = ctx({ self, field: [self], opponents: [{ playerId: 'p1', score: 0, field: [theirs('x', Element.FIRE, 'p1')] }] })
    expect(choiceEffectAvailable('W011', c)).toBe(false)
  })

  it('instantChoiceAvailable 會看其他玩家場上的牌', () => {
    const cards: Record<string, ChoiceCard> = {
      w11: card('w11', 'W011', Element.WATER, 9),
      d1: card('d1', 'D002', Element.DRAGON, 7),
    }
    const cardOf = (id: string) => cards[id]
    expect(instantChoiceAvailable('w11', { hand: [], field: ['w11'] }, cardOf)).toBe(false)
    expect(instantChoiceAvailable('w11', { hand: [], field: ['w11'], others: [{ playerId: 'p1', field: ['d1'] }] }, cardOf)).toBe(true)
  })
})

describe('精靈 A005：召喚時發動場上所有結算效果', () => {
  it('不是選擇型效果，焦炎龍可以複製', () => {
    const scorch = card('self', 'D008', Element.DRAGON, 9)
    const genie = card('a5', 'A005', Element.WIND, 4)
    const c = ctx({ self: scorch, field: [scorch, genie] })
    expect(choicePrompt('D008', c)).toMatchObject({ targets: [genie] })
    expect(resolveChoiceEffect('D008', c, { cardIds: ['a5'] }).activateAll).toBe(true)
  })
})
