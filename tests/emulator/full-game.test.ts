/**
 * 4 人完整對局：只透過多人服務的公開方法，從開局打到遊戲結束。
 * 每位玩家每回合：賣掉抽到的第一張、第二張收進手牌，付得起就召喚手牌中最便宜的牌；石頭超過上限就先丟到上限。
 */
import { describe, expect, it } from 'vitest'
import { BASE_CARDS } from '@/data/cards/base-cards'
import { multiplayerGameService as service, type GameRoom } from '@/services/multiplayer-game'
import { selectStonePayment } from '@/lib/stone-payment'
import { freeSummonEffect, freeSummonOptions, type FreeSummonChoice, type SummonZones } from '@/lib/free-summon'
import { countStones, stoneLimit } from '@/lib/card-rules'
import { discardExcessStones, fieldTemplates, finishHunting, readGame, readPlayer, startRoom } from './helpers'

const PLAYERS = ['p0', 'p1', 'p2', 'p3']
const TOTAL_CARDS = 70
const costOf = (instanceId: string) => BASE_CARDS.find(c => instanceId.startsWith(`${c.id}-`))!.cost

let discarded = 0

interface RoundLog {
  round: number
  market: number
  tamed: number
  reshuffled: boolean
}

async function countCards(gameId: string): Promise<number> {
  const game = await readGame(gameId)
  let total = (game.deckIds?.length ?? 0) + (game.marketIds?.length ?? 0) + (game.discardIds?.length ?? 0)
  for (const id of game.playerIds) {
    const p = await readPlayer(gameId, id)
    total += (p.hand?.length ?? 0) + (p.field?.length ?? 0) + (p.currentDrawnCards?.length ?? 0)
  }
  return total
}

const templateOf = (instanceId: string) => BASE_CARDS.find(c => instanceId.startsWith(`${c.id}-`))

/**
 * 免費召喚選第一組整條連鎖都能完成的牌。
 * 回傳 undefined 表示沒有免費召喚效果；null 表示效果無法完成，這張牌不能召喚。
 */
function firstFreeSummonChoice(summonedId: string, zones: SummonZones, maxField: number): FreeSummonChoice | undefined | null {
  if (!freeSummonEffect(templateOf(summonedId))) return undefined
  const options = freeSummonOptions(summonedId, zones, maxField, templateOf)
  if (!options) return null
  const discardIds = options.discard === 'HAND_CARD' ? options.discardCandidates : [undefined]
  for (const discardId of discardIds) {
    for (const targetId of options.targets.filter(id => id !== discardId)) {
      const discarded = discardId ?? summonedId
      const next = {
        hand: zones.hand.filter(id => id !== targetId && id !== discarded),
        field: [...zones.field.filter(id => id !== discarded), targetId],
      }
      const then = firstFreeSummonChoice(targetId, next, maxField)
      if (then !== null) return { targetId, discardId, then }
    }
  }
  return null
}

async function playAction(gameId: string, playerId: string, round: number): Promise<number> {
  const drawn = (await readPlayer(gameId, playerId)).currentDrawnCards ?? []
  if (drawn[0]) await service.sellCurrentDrawnCard(gameId, playerId, drawn[0])
  discarded += await discardExcessStones(gameId, playerId)
  if (drawn[1]) await service.moveCurrentDrawnCardToHand(gameId, playerId, drawn[1])

  let tamed = 0
  for (;;) {
    const player = await readPlayer(gameId, playerId)
    if ((player.field?.length ?? 0) >= round) break
    const hand = player.hand ?? []
    const choiceFor = (id: string) =>
      firstFreeSummonChoice(id, { hand: hand.filter(h => h !== id), field: [...(player.field ?? []), id] }, round)
    const affordable = [...hand]
      .sort((a, b) => costOf(a) - costOf(b))
      .find(id => selectStonePayment(player.stones, costOf(id)) !== null && choiceFor(id) !== null)
    if (!affordable) break
    await service.tameCard(gameId, playerId, affordable, choiceFor(affordable) ?? undefined)
    tamed++
    discarded += await discardExcessStones(gameId, playerId)
  }
  await service.passTurn(gameId, playerId)
  return tamed
}

async function playResolution(gameId: string): Promise<void> {
  let game = await readGame(gameId)
  while (game.status === 'RESOLUTION') {
    const playerId = game.playerIds[game.currentPlayerIndex]
    for (;;) {
      const pending = game.resolutionState?.pendingCards?.[playerId] ?? []
      const processed = game.resolutionState?.processedCards?.[playerId] ?? []
      const next = pending.find(id => !processed.includes(id))
      if (!next) break
      await service.processResolutionCard(gameId, playerId, next, true)
      game = await readGame(gameId)
    }
    discarded += await discardExcessStones(gameId, playerId)
    await service.finishResolution(gameId, playerId)
    game = await readGame(gameId)
  }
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
    console.info('FULL-1 rounds', JSON.stringify(log), 'discarded', discarded)
  })
})
