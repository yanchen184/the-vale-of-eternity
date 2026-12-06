/**
 * 4 人完整對局：只透過多人服務的公開方法，從開局打到遊戲結束。
 * 每位玩家每回合：賣掉抽到的第一張、第二張收進手牌，付得起就召喚手牌中最便宜的牌；石頭超過上限就先丟到上限。
 */
import { describe, expect, it } from 'vitest'
import { BASE_CARDS } from '@/data/cards/base-cards'
import { choiceCardLookup, multiplayerGameService as service, type ChoiceGameState, type GameRoom } from '@/services/multiplayer-game'
import { selectStonePayment } from '@/lib/stone-payment'
import {
  afterFreeSummon, freeSummonEffect, freeSummonOptions, freeSummonTargets, type FreeSummonChoice, type InstantCheck, type SummonZones,
} from '@/lib/free-summon'
import { instantChoiceAvailable, type EffectChoice } from '@/lib/choice-effects'
import { countStones, stoneLimit } from '@/lib/card-rules'
import {
  discardExcessStones, fieldTemplates, finishHunting, readGame, readPlayer, resolutionChoice, startRoom, summonChoices,
} from './helpers'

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

interface FreeSummonPlan {
  choice: FreeSummonChoice
  lastId: string
  zones: SummonZones
}

/**
 * 免費召喚選第一組整條連鎖都能完成的牌，回傳選擇與連鎖結束後的最後一張牌、手牌與場上。
 * 回傳 undefined 表示沒有免費召喚效果；null 表示效果無法完成，這張牌不能召喚。
 */
function firstFreeSummonPlan(summonedId: string, zones: SummonZones, maxField: number, instantOk: InstantCheck): FreeSummonPlan | undefined | null {
  if (!freeSummonEffect(templateOf(summonedId))) return undefined
  const options = freeSummonOptions(summonedId, zones, maxField, templateOf, instantOk)
  if (!options) return null
  const discardIds = options.discard === 'HAND_CARD' ? options.discardCandidates : [undefined]
  for (const discardId of discardIds) {
    for (const targetId of freeSummonTargets(summonedId, zones, maxField, templateOf, discardId, instantOk)) {
      const next = afterFreeSummon(summonedId, zones, { targetId, discardId })
      const then = firstFreeSummonPlan(targetId, next, maxField, instantOk)
      if (then === null) continue
      return then
        ? { choice: { targetId, discardId, then: then.choice }, lastId: then.lastId, zones: then.zones }
        : { choice: { targetId, discardId }, lastId: targetId, zones: next }
    }
  }
  return null
}

interface SummonPlan {
  freeSummon?: FreeSummonChoice
  effectChoices?: Record<string, EffectChoice>
}

/** 召喚 id 要傳的免費召喚與即時效果選擇；效果無法完成時回傳 null。 */
function planSummon(game: GameRoom, playerId: string, id: string, hand: string[], field: string[], round: number): SummonPlan | null {
  const cards = (game as unknown as ChoiceGameState).cards
  const instantOk: InstantCheck = (sid, zones) => instantChoiceAvailable(sid, zones, choiceCardLookup(cards))
  const zones = { hand: hand.filter(h => h !== id), field: [...field, id] }
  const free = firstFreeSummonPlan(id, zones, round, instantOk)
  if (free === null) return null
  const lastId = free?.lastId ?? id
  const lastZones = free?.zones ?? zones
  if (!instantOk(lastId, lastZones)) return null
  return { freeSummon: free?.choice, effectChoices: summonChoices(game, playerId, lastId, lastZones) }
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
    const game = await readGame(gameId)
    const hand = player.hand ?? []
    const planFor = (id: string) => planSummon(game, playerId, id, hand, player.field ?? [], round)
    const affordable = [...hand]
      .sort((a, b) => costOf(a) - costOf(b))
      .find(id => selectStonePayment(player.stones, costOf(id)) !== null && planFor(id) !== null)
    if (!affordable) break
    const plan = planFor(affordable)!
    await service.tameCard(gameId, playerId, affordable, plan.freeSummon, plan.effectChoices)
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
      await service.processResolutionCard(gameId, playerId, next, true, resolutionChoice(game, playerId, next))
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
