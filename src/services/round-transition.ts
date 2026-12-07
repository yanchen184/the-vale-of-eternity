import { CardLocation } from '@/types/cards'

export const MAX_ROUNDS = 10
export const END_SCORE_BASE = 60
export const END_SCORE_EXPANSION = 80

export type Shuffle = <T>(items: readonly T[]) => T[]

export const shuffleItems: Shuffle = items => {
  const shuffled = [...items]
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
  }
  return shuffled
}

let reshuffle: Shuffle = shuffleItems

/** 抽牌時把棄牌洗回牌庫所用的洗牌；undefined 恢復隨機洗牌。只有測試以固定種子重現牌序時會替換。 */
export function setReshuffle(shuffle: Shuffle | undefined): void {
  reshuffle = shuffle ?? shuffleItems
}

export interface DrawResult {
  drawn: string[]
  deckIds: string[]
  discardIds: string[]
  reshuffled: boolean
}

/** 從牌庫抽牌；牌庫不夠時把棄牌堆洗成新牌庫再抽。兩者都抽完就回傳能抽到的張數。 */
export function drawCards(
  deckIds: readonly string[] | undefined,
  discardIds: readonly string[] | undefined,
  count: number,
  shuffle: Shuffle = reshuffle
): DrawResult {
  let deck = [...(deckIds ?? [])]
  let discard = [...(discardIds ?? [])]
  let reshuffled = false

  if (deck.length < count && discard.length > 0) {
    deck = [...deck, ...shuffle(discard)]
    discard = []
    reshuffled = true
  }

  const drawn = deck.slice(0, Math.max(0, count))
  return { drawn, deckIds: deck.slice(drawn.length), discardIds: discard, reshuffled }
}

interface ScoredPlayer {
  score?: number
}

export interface RoundEndInput {
  currentRound: number
  isExpansionMode?: boolean
  players?: Record<string, ScoredPlayer>
}

export function endScoreThreshold(isExpansionMode?: boolean): number {
  return isExpansionMode ? END_SCORE_EXPANSION : END_SCORE_BASE
}

/** 原版規則：回合結束時，有人達到結束分數或已是第 10 回合，遊戲結束。 */
export function shouldEndGame(game: RoundEndInput): boolean {
  if ((game.currentRound || 1) >= MAX_ROUNDS) return true
  const threshold = endScoreThreshold(game.isExpansionMode)
  return Object.values(game.players ?? {}).some(player => (player?.score ?? 0) >= threshold)
}

export interface CardLocationUpdate {
  [instanceId: string]: CardLocation
}

/** 洗回牌庫的牌標為 DECK，新翻到市場的牌標為 MARKET。 */
export function locationUpdatesForDraw(
  result: DrawResult,
  previousDiscardIds: readonly string[] | undefined
): CardLocationUpdate {
  const updates: CardLocationUpdate = {}
  if (result.reshuffled) {
    for (const id of previousDiscardIds ?? []) updates[id] = CardLocation.DECK
  }
  for (const id of result.drawn) updates[id] = CardLocation.MARKET
  return updates
}
