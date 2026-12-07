import { describe, expect, it } from 'vitest'
import { getBaseCardById } from '@/data/cards'
import { BELPHEGOR } from '@/data/dlc-cards'
import { StoneType, type CardTemplate } from '@/types/cards'
import { BASE_STONE_LIMIT, countStones, effectiveSummonCost, excessStones, stoneLimit } from '../card-rules'

const card = (id: string): CardTemplate => getBaseCardById(id)!

describe('countStones', () => {
  it('不論面額與屬性都算一顆', () => {
    expect(countStones({ ONE: 1, THREE: 1, SIX: 2, [StoneType.FIRE]: 1 })).toBe(5)
  })

  it('沒有資料視為 0 顆，負數不計', () => {
    expect(countStones(undefined)).toBe(0)
    expect(countStones({ ONE: -2, SIX: 1 })).toBe(1)
  })
})

describe('stoneLimit / excessStones', () => {
  it('場上沒有加上限的牌時是 4 顆', () => {
    expect(stoneLimit([])).toBe(BASE_STONE_LIMIT)
    expect(stoneLimit([card('A002')])).toBe(4)
  })

  it('赫斯提亞 F001 讓上限 +2', () => {
    expect(stoneLimit([card('F001')])).toBe(6)
  })

  it('超過上限的顆數', () => {
    expect(excessStones({ ONE: 5, SIX: 1 }, 4)).toBe(2)
    expect(excessStones({ ONE: 3 }, 4)).toBe(0)
  })
})

describe('effectiveSummonCost', () => {
  it('飛馬 A002 讓所有牌 -1', () => {
    expect(effectiveSummonCost(card('D002'), card('D002').cost, [card('A002')])).toBe(card('D002').cost - 1)
  })

  it('駿鷹 A006 只讓風屬性 -2', () => {
    expect(effectiveSummonCost(card('D002'), card('D002').cost, [card('A006')])).toBe(card('D002').cost)
    expect(effectiveSummonCost(card('A003'), 3, [card('A006')])).toBe(1)
  })

  it('多張降費疊加，最低 0', () => {
    expect(effectiveSummonCost(card('A003'), 3, [card('A002'), card('A006')])).toBe(0)
  })
})

describe('effectiveSummonCost：貝爾芬格 DLC_F006 固定火屬性費用', () => {
  it('火屬性牌固定付 1，0 費的赫斯提亞也付 1', () => {
    expect(effectiveSummonCost(card('F001'), card('F001').cost, [BELPHEGOR])).toBe(1)
    expect(effectiveSummonCost(card('F007'), card('F007').cost, [BELPHEGOR])).toBe(1)
  })

  it('飛馬 A002 不能再降火屬性的固定費用', () => {
    expect(effectiveSummonCost(card('F007'), card('F007').cost, [BELPHEGOR, card('A002')])).toBe(1)
  })

  it('非火屬性牌不受影響，仍套用降費', () => {
    expect(effectiveSummonCost(card('D002'), card('D002').cost, [BELPHEGOR])).toBe(card('D002').cost)
    expect(effectiveSummonCost(card('D002'), card('D002').cost, [BELPHEGOR, card('A002')])).toBe(card('D002').cost - 1)
  })
})
