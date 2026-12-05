import { describe, expect, it } from 'vitest'
import { getBaseCardById } from '@/data/cards'
import { freeSummonOptions, resolveFreeSummon, type FreeSummonCard } from '../free-summon'

/** instanceId 用「牌號-序號」，牌面資料由牌號查 */
const cardOf = (instanceId: string): FreeSummonCard | undefined => getBaseCardById(instanceId.split('-')[0])

describe('龍蛋 D001：棄掉自己，免費召喚 1 張龍卡', () => {
  const zones = { hand: ['D002-0', 'F001-0'], field: ['D001-0'] }

  it('只能選手牌中的龍卡', () => {
    expect(freeSummonOptions('D001-0', zones, 1, cardOf)).toEqual({ discard: 'SELF', discardCandidates: [], targets: ['D002-0'] })
  })

  it('龍蛋進棄牌堆，龍卡上場；場地格數不變', () => {
    const outcome = resolveFreeSummon('D001-0', zones, 1, cardOf, { targetId: 'D002-0' }, false)
    expect(outcome).toEqual({ hand: ['F001-0'], field: ['D002-0'], discarded: ['D001-0'], freeSummoned: ['D002-0'] })
  })

  it('有龍卡時必須發動；不能選非龍卡', () => {
    expect(() => resolveFreeSummon('D001-0', zones, 1, cardOf, undefined, false)).toThrow('必須選擇')
    expect(() => resolveFreeSummon('D001-0', zones, 1, cardOf, { targetId: 'F001-0' }, false)).toThrow('不能免費召喚')
  })

  it('手牌沒有龍卡：基本版效果不發動，龍蛋留在場上；擴充版不能召喚', () => {
    const noDragon = { hand: ['F001-0'], field: ['D001-0'] }
    expect(freeSummonOptions('D001-0', noDragon, 1, cardOf)).toBeNull()
    expect(resolveFreeSummon('D001-0', noDragon, 1, cardOf, undefined, false).field).toEqual(['D001-0'])
    expect(() => resolveFreeSummon('D001-0', noDragon, 1, cardOf, undefined, true)).toThrow('不能召喚這張牌')
  })
})

describe('幼年森靈 E001：棄 1 張手牌，免費召喚另 1 張', () => {
  const zones = { hand: ['D002-0', 'F001-0', 'A002-0'], field: ['E001-0'] }

  it('棄掉的牌進棄牌堆，另一張上場，幼年森靈留在場上', () => {
    const outcome = resolveFreeSummon('E001-0', zones, 2, cardOf, { targetId: 'D002-0', discardId: 'F001-0' }, false)
    expect(outcome).toEqual({ hand: ['A002-0'], field: ['E001-0', 'D002-0'], discarded: ['F001-0'], freeSummoned: ['D002-0'] })
  })

  it('必須選要棄的牌，且不能和召喚的是同一張', () => {
    expect(() => resolveFreeSummon('E001-0', zones, 2, cardOf, { targetId: 'D002-0' }, false)).toThrow('棄掉')
    expect(() =>
      resolveFreeSummon('E001-0', zones, 2, cardOf, { targetId: 'D002-0', discardId: 'D002-0' }, false)
    ).toThrow('同一張')
  })

  it('手牌少於 2 張或場地沒有空位時，條件不成立', () => {
    expect(freeSummonOptions('E001-0', { hand: ['D002-0'], field: ['E001-0'] }, 2, cardOf)).toBeNull()
    expect(freeSummonOptions('E001-0', zones, 1, cardOf)).toBeNull()
  })

  it('召喚到的龍蛋接著發動自己的免費召喚', () => {
    const chain = { hand: ['D001-0', 'D002-0', 'F001-0'], field: ['E001-0'] }
    const outcome = resolveFreeSummon(
      'E001-0',
      chain,
      2,
      cardOf,
      { targetId: 'D001-0', discardId: 'F001-0', then: { targetId: 'D002-0' } },
      false
    )
    expect(outcome).toEqual({
      hand: [],
      field: ['E001-0', 'D002-0'],
      discarded: ['F001-0', 'D001-0'],
      freeSummoned: ['D001-0', 'D002-0'],
    })
  })
})
