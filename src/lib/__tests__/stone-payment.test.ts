import { describe, it, expect } from 'vitest'
import { StoneType } from '@/types/cards'
import { selectStonePayment, applyStonePayment, refundStonePayment } from '../stone-payment'

const pool = (p: Partial<Record<StoneType, number>>) => ({
  ONE: 0, THREE: 0, SIX: 0, WATER: 0, FIRE: 0, EARTH: 0, WIND: 0, ...p,
})

describe('selectStonePayment', () => {
  it('費用 0 不需付款', () => {
    expect(selectStonePayment(pool({}), 0)).toEqual({})
  })

  it('剛好湊到費用時不溢付', () => {
    expect(selectStonePayment(pool({ ONE: 1, THREE: 1, SIX: 1 }), 4)).toEqual({ ONE: 1, THREE: 1 })
  })

  it('湊不剛好時選溢付最少的組合，不找零', () => {
    expect(selectStonePayment(pool({ THREE: 2, SIX: 1 }), 4)).toEqual({ SIX: 1 })
    expect(selectStonePayment(pool({ THREE: 1, SIX: 1 }), 2)).toEqual({ THREE: 1 })
  })

  it('同樣溢付時少用元素石', () => {
    expect(selectStonePayment(pool({ ONE: 1, WATER: 1 }), 1)).toEqual({ ONE: 1 })
  })

  it('同樣溢付與元素石時用最少顆', () => {
    expect(selectStonePayment(pool({ ONE: 3, THREE: 1 }), 3)).toEqual({ THREE: 1 })
  })

  it('石頭總值不足時回傳 null', () => {
    expect(selectStonePayment(pool({ ONE: 1, THREE: 1 }), 5)).toBeNull()
    expect(selectStonePayment(pool({}), 1)).toBeNull()
  })

  it('一般石不夠時用元素石補足', () => {
    expect(selectStonePayment(pool({ ONE: 1, FIRE: 1 }), 2)).toEqual({ ONE: 1, FIRE: 1 })
  })
})

describe('applyStonePayment', () => {
  it('扣除付款且不修改原物件', () => {
    const stones = pool({ ONE: 2, SIX: 1 })
    const after = applyStonePayment(stones, { ONE: 1, SIX: 1 })
    expect(after).toEqual(pool({ ONE: 1 }))
    expect(stones).toEqual(pool({ ONE: 2, SIX: 1 }))
  })
})

describe('refundStonePayment', () => {
  it('把付出的石頭加回去，不改動原物件', () => {
    const stones = pool({ ONE: 1 })
    expect(refundStonePayment(stones, { THREE: 1, SIX: 1 })).toEqual(pool({ ONE: 1, THREE: 1, SIX: 1 }))
    expect(stones).toEqual(pool({ ONE: 1 }))
  })

  it('付款再退款回到原狀', () => {
    const stones = pool({ ONE: 2, THREE: 1, FIRE: 1 })
    const payment = selectStonePayment(stones, 4)!
    expect(refundStonePayment(applyStonePayment(stones, payment), payment)).toEqual(stones)
  })
})
