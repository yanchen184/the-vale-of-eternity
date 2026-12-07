import { describe, expect, it } from 'vitest'
import { rankFinalStandings } from '../final-ranking'

const ranks = (players: Parameters<typeof rankFinalStandings>[0]) =>
  rankFinalStandings(players).map(p => [p.playerId, p.rank])

describe('rankFinalStandings', () => {
  it('分數高者名次在前', () => {
    expect(ranks([
      { playerId: 'a', score: 40, summonedCount: 3 },
      { playerId: 'b', score: 61, summonedCount: 1 },
    ])).toEqual([['b', 1], ['a', 2]])
  })

  it('同分比場上召喚數', () => {
    expect(ranks([
      { playerId: 'a', score: 50, summonedCount: 2 },
      { playerId: 'b', score: 50, summonedCount: 4 },
    ])).toEqual([['b', 1], ['a', 2]])
  })

  it('分數與召喚數都相同則並列，下一名跳號', () => {
    expect(ranks([
      { playerId: 'a', score: 50, summonedCount: 2 },
      { playerId: 'b', score: 50, summonedCount: 2 },
      { playerId: 'c', score: 30, summonedCount: 5 },
    ])).toEqual([['a', 1], ['b', 1], ['c', 3]])
  })

  it('保留傳入的其他欄位', () => {
    expect(rankFinalStandings([{ playerId: 'a', name: '甲', score: 1, summonedCount: 0 }])).toEqual([
      { playerId: 'a', name: '甲', score: 1, summonedCount: 0, rank: 1 },
    ])
  })

  it('不改動傳入的陣列', () => {
    const players = [
      { playerId: 'a', score: 1, summonedCount: 0 },
      { playerId: 'b', score: 2, summonedCount: 0 },
    ]
    rankFinalStandings(players)
    expect(players.map(p => p.playerId)).toEqual(['a', 'b'])
  })
})
