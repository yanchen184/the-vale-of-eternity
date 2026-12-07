import { describe, expect, it } from 'vitest'
import { getBaseCardById } from '@/data/cards'
import { freeSummonChainEnd, freeSummonOptions, freeSummonTargets, resolveFreeSummon, type FreeSummonCard } from '../free-summon'

/** instanceId 用「牌號-序號」，牌面資料由牌號查 */
const cardOf = (instanceId: string): FreeSummonCard | undefined => getBaseCardById(instanceId.split('-')[0])

describe('龍蛋 D001：棄掉自己，免費召喚 1 張龍卡', () => {
  const zones = { hand: ['D002-0', 'F001-0'], field: ['D001-0'] }

  it('只能選手牌中的龍卡', () => {
    expect(freeSummonOptions('D001-0', zones, 1, cardOf)).toEqual({ discard: 'SELF', discardCandidates: [], targets: ['D002-0'] })
  })

  it('龍蛋進棄牌堆，龍卡上場；場地格數不變', () => {
    const outcome = resolveFreeSummon('D001-0', zones, 1, cardOf, { targetId: 'D002-0' })
    expect(outcome).toEqual({ hand: ['F001-0'], field: ['D002-0'], discarded: ['D001-0'], freeSummoned: ['D002-0'] })
  })

  it('有龍卡時必須發動；不能選非龍卡', () => {
    expect(() => resolveFreeSummon('D001-0', zones, 1, cardOf, undefined)).toThrow('必須選擇')
    expect(() => resolveFreeSummon('D001-0', zones, 1, cardOf, { targetId: 'F001-0' })).toThrow('不能免費召喚')
  })

  it('手牌沒有龍卡：不能召喚龍蛋', () => {
    const noDragon = { hand: ['F001-0'], field: ['D001-0'] }
    expect(freeSummonOptions('D001-0', noDragon, 1, cardOf)).toBeNull()
    expect(() => resolveFreeSummon('D001-0', noDragon, 1, cardOf, undefined)).toThrow('不能召喚這張牌')
  })
})

describe('幼年森靈 E001：棄 1 張手牌，免費召喚另 1 張', () => {
  const zones = { hand: ['D002-0', 'F001-0', 'A002-0'], field: ['E001-0'] }

  it('棄掉的牌進棄牌堆，另一張上場，幼年森靈留在場上', () => {
    const outcome = resolveFreeSummon('E001-0', zones, 2, cardOf, { targetId: 'D002-0', discardId: 'F001-0' })
    expect(outcome).toEqual({ hand: ['A002-0'], field: ['E001-0', 'D002-0'], discarded: ['F001-0'], freeSummoned: ['D002-0'] })
  })

  it('必須選要棄的牌，且不能和召喚的是同一張', () => {
    expect(() => resolveFreeSummon('E001-0', zones, 2, cardOf, { targetId: 'D002-0' })).toThrow('棄掉')
    expect(() =>
      resolveFreeSummon('E001-0', zones, 2, cardOf, { targetId: 'D002-0', discardId: 'D002-0' })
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
      { targetId: 'D001-0', discardId: 'F001-0', then: { targetId: 'D002-0' } }
    )
    expect(outcome).toEqual({
      hand: [],
      field: ['E001-0', 'D002-0'],
      discarded: ['F001-0', 'D001-0'],
      freeSummoned: ['D001-0', 'D002-0'],
    })
  })
})

describe('目標的其他即時效果無法完成時不能選', () => {
  const zones = { hand: ['D007-0', 'D002-0'], field: ['D001-0'] }
  const d007NeedsOther = (id: string, z: { field: readonly string[] }) => !id.startsWith('D007') || z.field.length > 1

  it('instantOk 回傳 false 的目標從選項中移除；沒有剩下的目標時回傳 null', () => {
    expect(freeSummonOptions('D001-0', zones, 2, cardOf, d007NeedsOther)?.targets).toEqual(['D002-0'])
    expect(freeSummonTargets('D001-0', zones, 2, cardOf, undefined, d007NeedsOther)).toEqual(['D002-0'])
    expect(freeSummonOptions('D001-0', { hand: ['D007-0'], field: ['D001-0'] }, 2, cardOf, d007NeedsOther)).toBeNull()
  })

  it('resolveFreeSummon 拒絕 instantOk 不通過的目標', () => {
    expect(() => resolveFreeSummon('D001-0', zones, 2, cardOf, { targetId: 'D007-0' }, d007NeedsOther)).toThrow('不能免費召喚')
    expect(resolveFreeSummon('D001-0', zones, 2, cardOf, { targetId: 'D002-0' }, d007NeedsOther).field).toEqual(['D002-0'])
  })
})

describe('連鎖無法完成的目標不能選（fr:365、art:52）', () => {
  it('幼年森靈：手牌只剩龍蛋和非龍卡時，龍蛋不是可召喚的目標', () => {
    const zones = { hand: ['D001-0', 'F001-0'], field: ['E001-0'] }
    expect(freeSummonOptions('E001-0', zones, 2, cardOf)).toEqual({
      discard: 'HAND_CARD',
      discardCandidates: ['D001-0'],
      targets: ['F001-0'],
    })
    expect(() => resolveFreeSummon('E001-0', zones, 2, cardOf, { targetId: 'D001-0', discardId: 'F001-0' })).toThrow('不能免費召喚')
  })

  it('可選的目標取決於棄掉哪張：棄掉唯一的龍卡後龍蛋不能選', () => {
    const zones = { hand: ['D001-0', 'D002-0', 'F001-0'], field: ['E001-0'] }
    expect(freeSummonTargets('E001-0', zones, 2, cardOf, 'D002-0')).toEqual(['F001-0'])
    expect(freeSummonTargets('E001-0', zones, 2, cardOf, 'F001-0')).toEqual(['D001-0', 'D002-0'])
    expect(() =>
      resolveFreeSummon('E001-0', zones, 2, cardOf, { targetId: 'D001-0', discardId: 'D002-0', then: { targetId: 'F001-0' } })
    ).toThrow('不能免費召喚')
  })

  it('所有選法都無法完成時，幼年森靈本身不能召喚', () => {
    const zones = { hand: ['D001-0', 'D001-1'], field: ['E001-0'] }
    expect(freeSummonOptions('E001-0', zones, 2, cardOf)).toBeNull()
    expect(() => resolveFreeSummon('E001-0', zones, 2, cardOf, undefined)).toThrow('不能召喚這張牌')
  })
})

describe('freeSummonChainEnd：照選擇走完連鎖後最後上場的牌', () => {
  it('沒有選擇時就是剛召喚的牌本身', () => {
    const zones = { hand: ['F001-1'], field: ['D001-1'] }
    expect(freeSummonChainEnd('D001-1', zones, undefined)).toEqual({ lastId: 'D001-1', zones })
  })

  it('E001 棄手牌召喚 D001，D001 再棄自己召喚 D002', () => {
    const zones = { hand: ['F001-1', 'D001-1', 'D002-1'], field: ['E001-1'] }
    const end = freeSummonChainEnd('E001-1', zones, {
      targetId: 'D001-1',
      discardId: 'F001-1',
      then: { targetId: 'D002-1' },
    })
    expect(end).toEqual({ lastId: 'D002-1', zones: { hand: [], field: ['E001-1', 'D002-1'] } })
  })
})
