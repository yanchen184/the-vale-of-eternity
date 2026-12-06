/**
 * 4 人完整對局：只透過多人服務的公開方法，從開局打到遊戲結束。
 * 自動玩家的打法見 ./autoplay。
 */
import { describe, expect, it } from 'vitest'
import { type GameRoom } from '@/services/multiplayer-game'
import { countStones, stoneLimit } from '@/lib/card-rules'
import { fieldTemplates, finishHunting, readGame, readPlayer, startRoom } from './helpers'
import { countCards, discardedStones, playAction, playResolution, TOTAL_CARDS } from './autoplay'

const PLAYERS = ['p0', 'p1', 'p2', 'p3']

interface RoundLog {
  round: number
  market: number
  tamed: number
  reshuffled: boolean
}

describe('4 人完整對局', () => {
  it('FULL-1 打滿 10 回合後結束，牌數守恆，召喚有扣石頭', async () => {
    const gameId = await startRoom(4)
    const log: RoundLog[] = []
    let game: GameRoom = await readGame(gameId)

    while (game.status !== 'ENDED') {
      expect(game.status).toBe('HUNTING')
      const round = game.currentRound
      const deckBefore = game.deckIds?.length ?? 0
      expect(await countCards(gameId)).toBe(TOTAL_CARDS)

      await finishHunting(gameId)
      game = await readGame(gameId)
      expect(game.status).toBe('ACTION')

      let tamed = 0
      while (game.status === 'ACTION') {
        tamed += await playAction(gameId, game.playerIds[game.currentPlayerIndex], round)
        game = await readGame(gameId)
      }
      await playResolution(gameId)
      game = await readGame(gameId)
      expect(await countCards(gameId)).toBe(TOTAL_CARDS)

      const market = game.marketIds?.length ?? 0
      log.push({ round, market, tamed, reshuffled: game.status !== 'ENDED' && deckBefore < 8 + market })
      expect(log.length).toBeLessThanOrEqual(10)
    }

    expect(game.currentRound).toBe(10)
    expect(game.endedAt).toEqual(expect.any(Number))
    expect(log.map(r => r.round)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    expect(log.slice(0, 9).every(r => r.market === 8)).toBe(true)
    expect(log.some(r => r.reshuffled)).toBe(true)
    expect(log.reduce((sum, r) => sum + r.tamed, 0)).toBeGreaterThan(0)

    for (const id of PLAYERS) {
      const player = await readPlayer(gameId, id)
      expect(player.field?.length ?? 0).toBeLessThanOrEqual(10)
      expect(Object.values(player.stones).every(n => n >= 0)).toBe(true)
      expect(countStones(player.stones)).toBeLessThanOrEqual(stoneLimit(await fieldTemplates(gameId, player.field ?? [])))
    }
    console.info('FULL-1 rounds', JSON.stringify(log), 'discarded', discardedStones())
  })
})
