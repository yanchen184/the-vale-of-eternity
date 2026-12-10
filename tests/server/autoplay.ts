/**
 * 完整對局的自動玩家：只透過多人服務的公開方法行動。
 * 每位玩家每回合：賣掉抽到的第一張、第二張收進手牌，付得起就召喚手牌中最便宜的牌；石頭超過上限就先丟到上限。
 */
import { BASE_CARDS } from '@/data/cards/base-cards'
import { choiceCardLookup, multiplayerGameService as service, otherPlayerFields, type ChoiceGameState, type GameRoom } from './service'
import { selectStonePayment } from '@/lib/stone-payment'
import {
  afterFreeSummon, freeSummonEffect, freeSummonOptions, freeSummonTargets, type FreeSummonChoice, type InstantCheck, type SummonZones,
} from '@/lib/free-summon'
import { CHOICE_ACTIVE_CARD_IDS, instantChoiceAvailable, type EffectChoice } from '@/lib/choice-effects'
import { expect } from 'vitest'
import { discardExcessStones, finishHunting, readGame, readPlayer, resolutionChoice, summonChoices } from './helpers'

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
  const instantOk: InstantCheck = (sid, zones) =>
    instantChoiceAvailable(sid, { ...zones, others: otherPlayerFields(game as unknown as ChoiceGameState, playerId) }, choiceCardLookup(cards))
  const zones = { hand: hand.filter(h => h !== id), field: [...field, id] }
  const free = firstFreeSummonPlan(id, zones, round, instantOk)
  if (free === null) return null
  const lastId = free?.lastId ?? id
  const lastZones = free?.zones ?? zones
  if (!instantOk(lastId, lastZones)) return null
  return { freeSummon: free?.choice, effectChoices: summonChoices(game, playerId, lastId, lastZones) }
}

/** 自動玩家每個決策點的選擇；每回合召喚的候選都是付得起、效果也能完成的手牌。 */
export interface BotPolicy {
  /** 抽到的牌中要賣掉的那張，其餘收進手牌 */
  sell(drawn: readonly string[]): string | undefined
  /** 從候選（依費用由低到高）選一張召喚；回傳 undefined 表示本回合不再召喚 */
  summon(candidates: readonly string[]): string | undefined
}

/** 預設打法：賣第一張、收第二張，召喚最便宜的牌。 */
export const CHEAPEST_FIRST: BotPolicy = {
  sell: drawn => drawn[0],
  summon: candidates => candidates[0],
}

/** 一位玩家的行動階段，回傳召喚的牌。 */
export async function playAction(gameId: string, playerId: string, round: number, policy: BotPolicy = CHEAPEST_FIRST): Promise<string[]> {
  const drawn = (await readPlayer(gameId, playerId)).currentDrawnCards ?? []
  const sold = policy.sell(drawn)
  if (sold) await service.sellCurrentDrawnCard(gameId, playerId, sold)
  discarded += await discardExcessStones(gameId, playerId)
  for (const id of drawn.filter(id => id !== sold)) await service.moveCurrentDrawnCardToHand(gameId, playerId, id)

  const tamed: string[] = []
  for (;;) {
    const player = await readPlayer(gameId, playerId)
    if ((player.field?.length ?? 0) >= round) break
    const game = await readGame(gameId)
    const hand = player.hand ?? []
    const planFor = (id: string) => planSummon(game, playerId, id, hand, player.field ?? [], round)
    const candidates = [...hand]
      .sort((a, b) => costOf(a) - costOf(b))
      .filter(id => selectStonePayment(player.stones, costOf(id)) !== null && planFor(id) !== null)
    const pick = policy.summon(candidates)
    if (!pick) break
    const plan = planFor(pick)!
    await service.tameCard(gameId, playerId, pick, plan.freeSummon, plan.effectChoices)
    await settleHunterDiscard(gameId)
    tamed.push(pick)
    if ((await readGame(gameId)).resolutionState?.genie?.playerId === playerId) await processPending(gameId, playerId)
    discarded += await discardExcessStones(gameId, playerId)
  }
  await service.passTurn(gameId, playerId)
  return tamed
}

export interface RoundLog {
  round: number
  /** 回合結束後的市場張數；遊戲結束時為 0 */
  market: number
  tamed: number
  reshuffled: boolean
  /** 回合結算完的最高分 */
  topScore: number
}

/** 從選牌打到遊戲結束，每回合前後檢查牌數守恆，回傳每回合的紀錄與結束時的房間。 */
export async function playToEnd(
  gameId: string,
  maxRounds = 10,
  policyOf: (playerId: string) => BotPolicy = () => CHEAPEST_FIRST,
  onTame: (playerId: string, instanceIds: string[]) => void = () => {}
): Promise<{ game: GameRoom; log: RoundLog[] }> {
  const log: RoundLog[] = []
  let game = await readGame(gameId)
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
      const playerId = game.playerIds[game.currentPlayerIndex]
      const summoned = await playAction(gameId, playerId, round, policyOf(playerId))
      onTame(playerId, summoned)
      tamed += summoned.length
      game = await readGame(gameId)
    }
    await playResolution(gameId)
    game = await readGame(gameId)
    expect(await countCards(gameId)).toBe(TOTAL_CARDS)

    const market = game.marketIds?.length ?? 0
    const scores = await Promise.all(game.playerIds.map(async id => (await readPlayer(gameId, id)).score))
    log.push({
      round, market, tamed,
      reshuffled: game.status !== 'ENDED' && deckBefore < game.playerIds.length * 2 + market,
      topScore: Math.max(...scores),
    })
    expect(log.length).toBeLessThanOrEqual(maxRounds)
  }
  return { game, log }
}

/** 獵人等待被指定的玩家選牌時，由被指定的玩家棄掉第一張還在場上的候選牌。 */
async function settleHunterDiscard(gameId: string): Promise<void> {
  const wait = (await readGame(gameId)).hunterDiscard
  if (!wait) return
  const field = (await readPlayer(gameId, wait.targetPlayerId)).field ?? []
  const pick = wait.candidateIds.find(id => field.includes(id)) ?? wait.candidateIds[0]
  await service.resolveHunterDiscard(gameId, wait.targetPlayerId, pick)
}

/** 依序發動 playerId 待處理的結算效果（結算階段，或行動階段精靈發動時）。 */
async function processPending(gameId: string, playerId: string): Promise<void> {
  const skipped: string[] = []
  for (;;) {
    const game = await readGame(gameId)
    const pending = game.resolutionState?.pendingCards?.[playerId] ?? []
    const processed = game.resolutionState?.processedCards?.[playerId] ?? []
    const next = pending.find(id => !processed.includes(id) && !skipped.includes(id))
    if (!next) return
    const choice = resolutionChoice(game, playerId, next)
    const activate = choice !== undefined || !CHOICE_ACTIVE_CARD_IDS.includes(templateOf(next)?.id ?? '')
    // 結算階段不發動的牌不會標成已處理，略過即可
    if (!activate && game.status === 'RESOLUTION') skipped.push(next)
    else {
      await service.processResolutionCard(gameId, playerId, next, activate, choice)
      await settleHunterDiscard(gameId)
    }
  }
}

/** 結算階段：依序處理每位玩家待結算的牌並結束結算。 */
export async function playResolution(gameId: string): Promise<void> {
  let game = await readGame(gameId)
  while (game.status === 'RESOLUTION') {
    const playerId = game.playerIds[game.currentPlayerIndex]
    await processPending(gameId, playerId)
    discarded += await discardExcessStones(gameId, playerId)
    await service.finishResolution(gameId, playerId)
    game = await readGame(gameId)
  }
}
