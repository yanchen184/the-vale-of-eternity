/**
 * 完整對局的自動玩家：只透過多人服務的公開方法行動。
 * 每位玩家每回合：賣掉抽到的第一張、第二張收進手牌，付得起就召喚手牌中最便宜的牌；石頭超過上限就先丟到上限。
 */
import { BASE_CARDS } from '@/data/cards/base-cards'
import { choiceCardLookup, multiplayerGameService as service, type ChoiceGameState, type GameRoom } from '@/services/multiplayer-game'
import { selectStonePayment } from '@/lib/stone-payment'
import {
  afterFreeSummon, freeSummonEffect, freeSummonOptions, freeSummonTargets, type FreeSummonChoice, type InstantCheck, type SummonZones,
} from '@/lib/free-summon'
import { instantChoiceAvailable, type EffectChoice } from '@/lib/choice-effects'
import { discardExcessStones, readGame, readPlayer, resolutionChoice, summonChoices } from './helpers'

export const TOTAL_CARDS = 70
const templateOf = (instanceId: string) => BASE_CARDS.find(c => instanceId.startsWith(`${c.id}-`))
const costOf = (instanceId: string) => templateOf(instanceId)!.cost

let discarded = 0

/** 目前為止因超過上限丟掉的石頭數。 */
export const discardedStones = (): number => discarded

export async function countCards(gameId: string): Promise<number> {
  const game = await readGame(gameId)
  let total = (game.deckIds?.length ?? 0) + (game.marketIds?.length ?? 0) + (game.discardIds?.length ?? 0)
  for (const id of game.playerIds) {
    const p = await readPlayer(gameId, id)
    total += (p.hand?.length ?? 0) + (p.field?.length ?? 0) + (p.currentDrawnCards?.length ?? 0)
  }
  return total
}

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

/** 一位玩家的行動階段，回傳召喚張數。 */
export async function playAction(gameId: string, playerId: string, round: number): Promise<number> {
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

/** 結算階段：依序處理每位玩家待結算的牌並結束結算。 */
export async function playResolution(gameId: string): Promise<void> {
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
