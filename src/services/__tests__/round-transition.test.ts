import { describe, it, expect } from 'vitest'
import { CardLocation } from '@/types/cards'
import { drawCards, locationUpdatesForDraw, shouldEndGame, endScoreThreshold } from '../round-transition'

const keepOrder = <T,>(items: readonly T[]): T[] => [...items]

describe('drawCards', () => {
  it('牌庫夠時只從牌庫抽，不動棄牌堆', () => {
    expect(drawCards(['a', 'b', 'c'], ['x'], 2, keepOrder)).toEqual({
      drawn: ['a', 'b'], deckIds: ['c'], discardIds: ['x'], reshuffled: false,
    })
  })

  it('牌庫不夠時把棄牌堆洗到牌庫底下再抽', () => {
    expect(drawCards(['a'], ['x', 'y', 'z'], 3, keepOrder)).toEqual({
      drawn: ['a', 'x', 'y'], deckIds: ['z'], discardIds: [], reshuffled: true,
    })
  })

  it('牌庫加棄牌堆都不夠時抽到能抽的張數', () => {
    expect(drawCards(undefined, ['x'], 4, keepOrder)).toEqual({
      drawn: ['x'], deckIds: [], discardIds: [], reshuffled: true,
    })
    expect(drawCards([], [], 4, keepOrder).drawn).toEqual([])
  })

  it('不修改傳入的陣列', () => {
    const deck = ['a']
    const discard = ['x']
    drawCards(deck, discard, 2, keepOrder)
    expect([deck, discard]).toEqual([['a'], ['x']])
  })
})

describe('locationUpdatesForDraw', () => {
  it('洗回的棄牌標為 DECK，翻到市場的標為 MARKET', () => {
    const draw = drawCards(['a'], ['x', 'y'], 2, keepOrder)
    expect(locationUpdatesForDraw(draw, ['x', 'y'])).toEqual({
      a: CardLocation.MARKET, x: CardLocation.MARKET, y: CardLocation.DECK,
    })
  })
})

describe('shouldEndGame', () => {
  it('第 10 回合結束時結束', () => {
    expect(shouldEndGame({ currentRound: 9, players: { p0: { score: 10 } } })).toBe(false)
    expect(shouldEndGame({ currentRound: 10, players: { p0: { score: 10 } } })).toBe(true)
  })

  it('基本模式 60 分、擴充模式 80 分結束', () => {
    expect(endScoreThreshold(false)).toBe(60)
    expect(endScoreThreshold(true)).toBe(80)
    expect(shouldEndGame({ currentRound: 3, players: { p0: { score: 59 }, p1: { score: 60 } } })).toBe(true)
    expect(shouldEndGame({ currentRound: 3, isExpansionMode: true, players: { p0: { score: 79 } } })).toBe(false)
    expect(shouldEndGame({ currentRound: 3, isExpansionMode: true, players: { p0: { score: 80 } } })).toBe(true)
  })
})
