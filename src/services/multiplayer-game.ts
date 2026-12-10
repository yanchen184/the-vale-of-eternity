/**
 * Multiplayer Game Service for The Vale of Eternity
 * Handles Firebase Realtime Database synchronization for 2-4 player games
 * @version 4.27.0 - Fixed EARN_STONES effect execution with proper EffectContext
 */
console.log('[services/multiplayer-game.ts] v4.27.0 loaded')

import { ref, set, get, update, onValue, off, runTransaction, type TransactionResult } from '@/lib/db'
import { database } from '@/lib/database'
import { GAME_CONFIG } from '@/data/constants'
import { getAllBaseCards, getBaseCardById } from '@/data/cards'
import { DLC_CARDS_BY_ID } from '@/data/dlc-cards'
import type { CardInstance, CardTemplate } from '@/types/cards'
import { CardLocation, StoneType, Element, EffectType } from '@/types/cards'
import { type PlayerColor, getColorByIndex } from '@/types/player-color'
import type { ScoreHistoryEntry } from '@/types/game'
import { selectStonePayment, applyStonePayment, refundStonePayment, type StoneCounts } from '@/lib/stone-payment'
import { resolveFreeSummon, type FreeSummonCard, type FreeSummonChoice, type SummonOutcome } from '@/lib/free-summon'
import { countStones, effectiveSummonCost, excessStones, stoneLimit } from '@/lib/card-rules'
import { rankFinalStandings, type FinalRankingInput, type FinalStanding } from '@/lib/final-ranking'
import { drawCards, locationUpdatesForDraw, shouldEndGame } from './round-transition'
import { canActivate, instantEffect, summonTriggers, activeEffect, RECOVER_CARD_IDS, type ScoringCard, type ScoringPlayer, type EffectOutcome } from '@/lib/card-scoring'
import {
  CHOICE_ACTIVE_CARD_IDS, CHOICE_INSTANT_CARD_IDS, GENIE_CARD_ID, choiceEffectAvailable, instantChoiceAvailable, normalizeChoice, normalizeChoices,
  resolveChoiceEffect, zoneChoiceContext, type ChoiceCardLookup, type ChoiceContext, type ChoiceResult, type EffectChoice,
} from '@/lib/choice-effects'

// ============================================
// CONSTANTS
// ============================================

/**
 * Element to coins mapping for selling cards
 * 火元素: 3個1元 (3×1)
 * 水元素: 1個3元 (1×3)
 * 龍元素: 1個6元 (1×6)
 * 風元素: 1個3元 + 1個1元 (1×3 + 1×1 = 4)
 * 土元素: 4個1元 (4×1)
 */
const ELEMENT_SELL_COINS: Record<Element, { type: StoneType; amount: number }[]> = {
  [Element.FIRE]: [{ type: StoneType.ONE, amount: 3 }],
  [Element.WATER]: [{ type: StoneType.THREE, amount: 1 }],
  [Element.DRAGON]: [{ type: StoneType.SIX, amount: 1 }],
  [Element.WIND]: [
    { type: StoneType.THREE, amount: 1 },
    { type: StoneType.ONE, amount: 1 },
  ],
  [Element.EARTH]: [{ type: StoneType.ONE, amount: 4 }],
}

/**
 * Get coin breakdown for selling a card based on its element
 * Returns array of { denomination, count } for display
 */
export function getElementSellCoins(element: Element): { six: number; three: number; one: number } {
  const coins = ELEMENT_SELL_COINS[element] || []
  const result = { six: 0, three: 0, one: 0 }

  coins.forEach(({ type, amount }) => {
    if (type === StoneType.SIX) result.six = amount
    else if (type === StoneType.THREE) result.three = amount
    else if (type === StoneType.ONE) result.one = amount
  })

  return result
}

/**
 * Calculate total coin value for selling a card based on its element
 * Returns total value in 1-coin units
 */
export function getElementSellValue(element: Element): number {
  const coins = getElementSellCoins(element)
  return coins.six * 6 + coins.three * 3 + coins.one * 1
}

// ============================================
// TYPES
// ============================================

export interface StonePool {
  ONE: number
  THREE: number
  SIX: number
  WATER: number
  FIRE: number
  EARTH: number
  WIND: number
}

const EMPTY_STONE_POOL: StonePool = { ONE: 0, THREE: 0, SIX: 0, WATER: 0, FIRE: 0, EARTH: 0, WIND: 0 }

export interface PlayerState {
  playerId: string
  name: string
  index: number  // 0-3 (determines turn order)
  color: PlayerColor  // Player marker color (green, red, purple, black)
  hand: string[]  // card instance IDs
  field: string[]  // card instance IDs
  sanctuary: string[]  // card instance IDs in sanctuary (expansion mode)
  currentDrawnCards?: string[]  // card instance IDs drawn this turn (for visibility)
  stones: StonePool
  score: number
  isReady: boolean
  hasPassed: boolean
  isConnected: boolean
  isFlipped: boolean  // Whether player has flipped their card for +60/-60
  zoneBonus: 0 | 1 | 2  // Zone indicator: 0/+1/+2 (extra field slots this round)
  artifactUsedThisRound?: boolean  // v4.15.0: Whether ACTION artifact has been used this round
  scoreHistory?: ScoreHistoryEntry[]  // v4.16.0: Track all score changes
  fieldCapacity?: number  // v4.20.0: Maximum field slots (default 10, modified by artifacts)
}

export interface HuntingState {
  round: 1 | 2  // Snake draft has 2 rounds
  currentPlayerIndex: number
  startingPlayerIndex: number  // Which player starts this hunting phase (rotates each game round)
  selections: {
    [playerId: string]: string[]  // selected card IDs (legacy, kept for compatibility)
  }
  /** Confirmed selections - cards locked in after player clicks confirm button */
  /** Can be single cardId (string) or array of cardIds (string[]) for last player */
  confirmedSelections: {
    [playerId: string]: string | string[]  // playerId -> confirmed card ID(s)
  }
  isComplete: boolean
}

/**
 * Artifact Selection Phase State
 * Tracks artifact selection during HUNTING phase (before card selection)
 */
export interface ArtifactSelectionPhase {
  /** Whether artifact selection is complete for this round */
  isComplete: boolean
  /** Current player index for artifact selection */
  currentPlayerIndex: number
  /** Starting player index (same as hunting phase) */
  startingPlayerIndex: number
  /** Artifact selections for this round: playerId -> artifactId */
  selections: {
    [playerId: string]: string
  }
  /** Confirmations for artifact selections */
  confirmations?: {
    [playerId: string]: boolean
  }
  /** Seven-League Boots special state */
  sevenLeagueBoots?: {
    /** Player ID who selected Seven-League Boots */
    activePlayerId: string
    /** Additional card flipped from deck */
    extraCardId: string
    /** Whether player has selected a card to shelter */
    selectedCardId?: string
  }
  /** Pied Piper's Pipe special state */
  piedPiperPipe?: {
    /** Player ID who selected Pied Piper's Pipe */
    activePlayerId: string
    /** Whether waiting for player's choice */
    awaitingChoice: boolean
  }
  /** Philosopher's Stone special state */
  philosopherStone?: {
    /** Player ID who selected Philosopher's Stone */
    activePlayerId: string
    /** Whether waiting for player's action */
    awaitingAction: boolean
  }
}

export type GamePhase = 'WAITING' | 'HUNTING' | 'ACTION' | 'RESOLUTION' | 'ENDED'

/**
 * Action Log Entry
 * Records game actions for display in action log
 */
export interface ActionLogEntry {
  id: string              // Unique log entry ID
  timestamp: number       // When the action occurred
  round: number          // Which round this action occurred in
  playerId: string       // Player who performed the action
  playerName: string     // Player's display name
  action: string         // Action type: 'draw', 'sell', 'tame', 'pass', 'return', 'discard', etc.
  cardName?: string      // Card name involved (if applicable)
  details?: string       // Additional details (e.g., "獲得 2×6 + 1×3 石頭")
}

export interface GameRoom {
  gameId: string
  roomCode: string  // 6-digit room code
  hostId: string
  status: GamePhase
  currentRound: number
  maxPlayers: 2 | 3 | 4
  playerIds: string[]  // player IDs in turn order

  // Single player mode flag (v9.15.0)
  isSinglePlayer?: boolean  // Whether this is a single player game

  // Expansion mode (v4.0.0)
  isExpansionMode: boolean  // Whether this game uses Artifacts expansion
  availableArtifacts?: string[]  // Artifact IDs available for this game (based on player count)
  artifactSelections?: {
    [playerId: string]: {
      [round: number]: string  // round -> artifactId
    }
  }

  // Artifact Selection Phase (v4.1.0)
  // Active during HUNTING phase before card selection in expansion mode
  artifactSelectionPhase?: ArtifactSelectionPhase | null

  // Hunting phase
  huntingPhase: HuntingState | null

  // Shared resources
  deckIds: string[]  // remaining deck card IDs
  marketIds: string[]  // market card IDs (6 cards)
  discardIds: string[]  // discard pile
  bankCoins: StonePool  // Bank's coin pool

  // Action phase
  currentPlayerIndex: number
  passedPlayerIds: string[]

  // Resolution phase (v4.14.0) - Process cards with resolution effects (e.g., Imp's RECOVER_CARD)
  resolutionState?: {
    /** Card instance IDs with pending resolution effects, per player */
    pendingCards: { [playerId: string]: string[] }
    /** Card instance IDs that have been processed (player chose yes/no), per player */
    processedCards: { [playerId: string]: string[] }
    /** 行動階段召喚精靈（或熾焰龍複製精靈）後，該玩家要先處理完的結算效果 */
    genie?: { playerId: string; sourceId: string }
  }

  /** 獵人：被指定的玩家場上有 2 張以上符合的牌，等他選 1 張棄掉；deadline 到期自動棄第一張 */
  hunterDiscard?: HunterDiscardState | null

  // UI state synchronization
  showScoreModal?: boolean  // Synchronized modal state controlled by current turn player

  // Lightning Effect (v6.15.0) - Synchronized across all players (for ON_TAME effects like Ifrit)
  lightningEffect?: {
    isActive: boolean
    cardName: string
    cardNameTw: string
    scoreChange: number
    reason: string
    showScoreModal: boolean
    imageUrl?: string
    timestamp: number  // For deduplication and ordering
  } | null

  // Score Gain Effect (v6.30.0) - Synchronized across all players (for ON_SCORE effects)
  scoreGainEffect?: {
    isActive: boolean
    cardName: string
    cardNameTw: string
    scoreChange: number
    reason: string
    imageUrl?: string
    timestamp: number  // For deduplication and ordering
  } | null

  // Action Log (v6.6.0)
  actionLog?: ActionLogEntry[]  // Game action history

  createdAt: number
  updatedAt: number
  startedAt: number | null
  endedAt: number | null
  /** 遊戲結束後有人按「再來一局」開的新房 */
  rematch?: { gameId: string; roomCode: string }
}

export interface HunterDiscardState {
  /** 召喚獵人的玩家 */
  playerId: string
  /** 被指定、要選牌棄掉的玩家 */
  targetPlayerId: string
  /** 獵人的牌實例 ID */
  sourceId: string
  candidateIds: string[]
  /** 毫秒時間戳 */
  deadline: number
}

/** 獵人等待被指定的玩家選牌的秒數 */
export const HUNTER_DISCARD_TIMEOUT_MS = GAME_CONFIG.TURN_TIME_LIMIT * 1000

export interface CardInstanceData extends Omit<CardInstance, 'effects'> {
  // Simplified for Firebase storage
  cardId: string
  instanceId: string
  location: CardLocation
  ownerId: string | null
  /** Player ID who temporarily selected this card during hunting phase (can be cancelled) */
  selectedBy?: string | null
  /** Player ID who confirmed selection of this card (locked, cannot be cancelled) */
  confirmedBy?: string | null
  /** Round number when this card was acquired by current owner (for sell restriction) */
  acquiredInRound?: number
  /** Whether this card was acquired via hunting phase (only these can be sold) */
  acquiredViaHunting?: boolean
  /** Whether this card's ON_SCORE effect has been activated this round (stops breathing animation) */
  hasActivatedEffect?: boolean
  /** 召喚時付出的石頭；同回合撤銷召喚時退還 */
  summonPayment?: SummonPayment | null
  /** 召喚時已結算過即時效果或場上永久效果；此時不能撤銷召喚 */
  summonEffectApplied?: boolean | null
}

export interface SummonPayment {
  round: number
  /** 免費召喚付 0 顆，RTDB 不存空物件，讀回時不存在 */
  stones?: StoneCounts
}

// ============================================
// HELPER FUNCTIONS
// ============================================

/**
 * Generate a 6-digit room code
 */
const ROOM_CODE_ATTEMPTS = 5

function generateRoomCode(): string {
  return Math.floor(100000 + Math.random() * 900000).toString()
}

/**
 * Create card instances from templates
 */
function createCardInstances(templates: readonly CardTemplate[]): CardInstanceData[] {
  return templates.map((template, index) => ({
    instanceId: `${template.id}-${index}`,
    cardId: template.id,
    name: template.name,
    nameTw: template.nameTw,
    element: template.element,
    cost: template.cost,
    baseScore: template.baseScore,
    ownerId: null,
    location: CardLocation.DECK,
    isRevealed: false,
    scoreModifier: 0,
    hasUsedAbility: false,
  }))
}

/**
 * Shuffle array (Fisher-Yates)
 */
function shuffleArray<T>(array: T[]): T[] {
  const shuffled = [...array]
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
  }
  return shuffled
}

/**
 * Calculate Snake Draft order
 * Round 1: [0, 1, 2, 3]
 * Round 2: [3, 2, 1, 0]
 */
function getSnakeDraftOrder(
  playerCount: number,
  round: 1 | 2,
  startingPlayerIndex: number = 0
): number[] {
  // Generate order starting from startingPlayerIndex
  const order: number[] = []
  for (let i = 0; i < playerCount; i++) {
    order.push((startingPlayerIndex + i) % playerCount)
  }
  // Round 2 reverses the order (snake draft)
  return round === 1 ? order : order.reverse()
}

/**
 * Get next player in snake draft
 */
function getNextHuntingPlayer(
  currentIndex: number,
  round: 1 | 2,
  playerCount: number,
  startingPlayerIndex: number = 0
): { nextIndex: number; nextRound: 1 | 2; isComplete: boolean } {
  const order = getSnakeDraftOrder(playerCount, round, startingPlayerIndex)
  const positionInRound = order.indexOf(currentIndex)

  if (positionInRound === order.length - 1) {
    // Last player in this round
    if (round === 2) {
      return { nextIndex: -1, nextRound: 2, isComplete: true }
    } else {
      // Move to round 2
      const round2Order = getSnakeDraftOrder(playerCount, 2, startingPlayerIndex)
      return { nextIndex: round2Order[0], nextRound: 2, isComplete: false }
    }
  } else {
    // Next player in current round
    return { nextIndex: order[positionInRound + 1], nextRound: round, isComplete: false }
  }
}

/**
 * Calculate how many cards a player can select in the current position
 * Snake Draft: Last player in Round 1 can pick 2 cards (consecutive turns)
 * @param playerIndex - Current player's index
 * @param round - Current round (1 or 2)
 * @param playerCount - Total number of players
 * @returns Number of cards the player can select (1 or 2)
 */
export function getPlayerSelectionLimit(
  playerIndex: number,
  round: 1 | 2,
  playerCount: number,
  startingPlayerIndex: number = 0
): number {
  const order = getSnakeDraftOrder(playerCount, round, startingPlayerIndex)
  const positionInRound = order.indexOf(playerIndex)

  // Last player in Round 1 gets to pick 2 cards
  // (They pick at end of Round 1, then immediately pick again at start of Round 2)
  if (round === 1 && positionInRound === order.length - 1) {
    return 2
  }

  return 1
}

type RoundTransitionGame = GameRoom & {
  players?: Record<string, { score?: number }>
  cards?: Record<string, CardInstanceData>
}

/** 免費召喚判斷用的牌面：屬性取牌實例，效果取基本版或擴充牌模板。 */
function freeSummonCardOf(card: CardInstanceData | undefined): FreeSummonCard | undefined {
  if (!card) return undefined
  const template = getBaseCardById(card.cardId) ?? DLC_CARDS_BY_ID[card.cardId]
  if (!template) return undefined
  return { element: card.element ?? template.element, effects: template.effects }
}

/** 結算階段：重整待處理清單後，該玩家還有未處理的結算效果牌時拒絕結束結算。 */
function assertResolutionCardsProcessed(game: ResolutionEntryGame, player: PlayerState, playerId: string): void {
  refreshPendingResolution(game, player, playerId)
  const pending = game.resolutionState?.pendingCards?.[playerId] ?? []
  const processed = game.resolutionState?.processedCards?.[playerId] ?? []
  if (pending.length > 0 && processed.length < pending.length) {
    throw new Error(`還有 ${pending.length - processed.length} 張結算效果卡片待處理`)
  }
}

/** 場上這張牌的結算效果目前能否發動（含需要選擇的效果）。 */
function resolutionActivatable(game: ResolutionEntryGame, player: PlayerState, playerId: string, id: string): boolean {
  const card = game.cards?.[id]
  if (!card) return false
  if (CHOICE_ACTIVE_CARD_IDS.includes(card.cardId)) {
    return choiceEffectAvailable(card.cardId, choiceContextOf(game, playerId, id))
  }
  return canActivate(card.cardId, player.stones ?? {})
}

/** 場上有結算效果、且目前能發動的牌。 */
function pendingResolutionCardIds(game: ResolutionEntryGame, player: PlayerState, playerId: string): string[] {
  return (Array.isArray(player.field) ? player.field : []).filter(id => resolutionActivatable(game, player, playerId, id))
}

/**
 * 結算中場地或資源改變後重整待處理清單：已處理的保留；未處理但已離場或無法再發動的移除
 * （效果無法執行時不發動）；新變得能發動的加入。
 */
function refreshPendingResolution(game: ResolutionEntryGame, player: PlayerState, playerId: string): void {
  const state = game.resolutionState
  if (!state) return
  const pending = state.pendingCards?.[playerId] ?? []
  const processed = state.processedCards?.[playerId] ?? []
  const field = Array.isArray(player.field) ? player.field : []
  const kept = pending.filter(id =>
    processed.includes(id) || (field.includes(id) && resolutionActivatable(game, player, playerId, id)))
  const added = pendingResolutionCardIds(game, player, playerId).filter(id => !kept.includes(id) && !processed.includes(id))
  state.pendingCards = { ...(state.pendingCards ?? {}), [playerId]: [...kept, ...added] }
}

function templateOf(cardId: string): CardTemplate | undefined {
  return getBaseCardById(cardId) ?? DLC_CARDS_BY_ID[cardId]
}

/** 以遊戲中的牌實例查 ChoiceCard。 */
export function choiceCardLookup(cards: Readonly<Record<string, CardInstanceData>> | undefined): ChoiceCardLookup {
  return id => {
    const card = cards?.[id]
    if (!card) return undefined
    const template = templateOf(card.cardId)
    return { ...scoringCardOf(card), instanceId: id, name: template?.nameTw || template?.name || card.cardId }
  }
}

const idsOf = (value: unknown): string[] => (Array.isArray(value) ? value : [])

/** 計算選擇型效果需要的房間資料。 */
export interface ChoiceGameState {
  playerIds: string[]
  discardIds?: string[]
  players?: Record<string, PlayerState>
  cards?: Record<string, CardInstanceData>
}

/**
 * playerId 結算 selfId 的選擇型效果時的牌、石頭、分數與對手。
 * zones 省略時用玩家目前的手牌與場上；召喚前預先計算時傳入召喚後的狀態。
 */
export function playerChoiceContext(
  game: ChoiceGameState,
  playerId: string,
  selfId: string,
  zones?: { hand: readonly string[]; field: readonly string[] }
): ChoiceContext | null {
  const player = game.players?.[playerId]
  if (!player) return null
  const others = otherPlayerFields(game, playerId)
  return zoneChoiceContext(
    selfId,
    { hand: zones?.hand ?? idsOf(player.hand), field: zones?.field ?? idsOf(player.field), discard: idsOf(game.discardIds), others },
    choiceCardLookup(game.cards),
    {
      playerId,
      stones: player.stones ?? {},
      score: player.score || 0,
      opponents: idsOf(game.playerIds)
        .filter(pid => pid !== playerId && game.players?.[pid])
        .map(pid => ({ playerId: pid, score: game.players?.[pid]?.score || 0 })),
    }
  )
}

/** 其他玩家場上的牌實例 ID。 */
export function otherPlayerFields(game: ChoiceGameState, playerId: string): { playerId: string; field: string[] }[] {
  return idsOf(game.playerIds)
    .filter(pid => pid !== playerId && game.players?.[pid])
    .map(pid => ({ playerId: pid, field: idsOf(game.players?.[pid]?.field) }))
}

function choiceContextOf(game: ResolutionEntryGame, playerId: string, selfId: string): ChoiceContext {
  const ctx = playerChoiceContext(game, playerId, selfId)
  if (!ctx) throw new Error('Card not found')
  return ctx
}

function discardCards(game: ResolutionEntryGame, ids: readonly string[]): void {
  const cards = game.cards ?? {}
  for (const id of ids) {
    cards[id] = { ...cards[id], location: CardLocation.DISCARD, ownerId: null, summonPayment: null }
  }
  game.discardIds = [...(Array.isArray(game.discardIds) ? game.discardIds : []), ...ids]
}

/** 在 transaction 內套用選擇型效果：移動選到的牌、扣對手分數，再套用分數與石頭。 */
function applyChoiceResult(
  game: ResolutionEntryGame,
  player: PlayerState,
  playerId: string,
  cardInstanceId: string,
  result: ChoiceResult,
  kind: 'summon' | 'resolution'
): void {
  const cards = game.cards ?? {}
  if (result.discardFromHand.length > 0) {
    player.hand = (Array.isArray(player.hand) ? player.hand : []).filter(id => !result.discardFromHand.includes(id))
    discardCards(game, result.discardFromHand)
  }
  if (result.discardFromField.length > 0) {
    player.field = (Array.isArray(player.field) ? player.field : []).filter(id => !result.discardFromField.includes(id))
    discardCards(game, result.discardFromField)
  }
  const victim = result.discardFromPlayer ? game.players?.[result.discardFromPlayer.playerId] : undefined
  if (result.discardFromPlayer && victim) {
    const ids = result.discardFromPlayer.cardIds
    victim.field = (Array.isArray(victim.field) ? victim.field : []).filter(id => !ids.includes(id))
    discardCards(game, ids)
  }
  for (const id of result.recoverFromField) moveFieldCard(game, player, playerId, id, 'HAND')
  if (result.takeFromDiscard.length > 0) {
    game.discardIds = (Array.isArray(game.discardIds) ? game.discardIds : []).filter(id => !result.takeFromDiscard.includes(id))
    for (const id of result.takeFromDiscard) {
      cards[id] = { ...cards[id], location: CardLocation.HAND, ownerId: playerId }
    }
    player.hand = [...(Array.isArray(player.hand) ? player.hand : []), ...result.takeFromDiscard]
  }
  const target = result.steal ? game.players?.[result.steal.playerId] : undefined
  if (result.steal && target && result.steal.points > 0) {
    const template = templateOf(cards[cardInstanceId]?.cardId ?? '')
    const previousScore = target.score || 0
    const newScore = Math.max(0, previousScore - result.steal.points)
    target.score = newScore
    target.scoreHistory = [...(target.scoreHistory ?? []), {
      timestamp: Date.now(), round: game.currentRound, previousScore, newScore, delta: newScore - previousScore,
      reason: `被${player.name || '對手'}的${template?.nameTw || template?.name || '卡片'}奪分`,
    }]
  }
  applyEffectOutcome(game, player, playerId, cardInstanceId, result.outcome, kind)
  if (result.activateAll) startGenie(game, player, playerId, cardInstanceId)
  if (result.hunterDiscard) startHunterDiscard(game, playerId, cardInstanceId, result.hunterDiscard)
}

/** 獵人：等被指定的玩家選牌。同一個動作內已有獵人在等時，這次直接棄第一張。 */
function startHunterDiscard(
  game: ResolutionEntryGame,
  playerId: string,
  sourceId: string,
  { playerId: targetPlayerId, candidateIds }: { playerId: string; candidateIds: string[] }
): void {
  if (game.hunterDiscard) {
    discardHunterTarget(game, targetPlayerId, candidateIds[0], sourceId, '同時有其他獵人在等待，自動棄掉')
    return
  }
  game.hunterDiscard = { playerId, targetPlayerId, sourceId, candidateIds, deadline: Date.now() + HUNTER_DISCARD_TIMEOUT_MS }
}

/** 被指定的玩家棄掉場上的 cardInstanceId，寫入行動紀錄。 */
function discardHunterTarget(game: ResolutionEntryGame, targetPlayerId: string, cardInstanceId: string, sourceId: string, verb: string): void {
  const victim = game.players?.[targetPlayerId]
  if (!victim) throw new Error('Player not found')
  victim.field = (Array.isArray(victim.field) ? victim.field : []).filter(id => id !== cardInstanceId)
  discardCards(game, [cardInstanceId])
  const cards = game.cards ?? {}
  const nameOf = (id: string) => {
    const template = templateOf(cards[id]?.cardId ?? '')
    return template?.nameTw || template?.name || '卡片'
  }
  const now = Date.now()
  game.actionLog = [...(game.actionLog ?? []), {
    id: `${now}_${targetPlayerId}_hunter_${cardInstanceId}`,
    timestamp: now,
    round: game.currentRound,
    playerId: targetPlayerId,
    playerName: victim.name || '未知玩家',
    action: 'discard',
    cardName: nameOf(cardInstanceId),
    details: `${nameOf(sourceId)}：${verb}場上的 ${nameOf(cardInstanceId)}`,
  }]
}

/** 被指定的玩家選好要棄掉的牌。 */
function applyHunterDiscard(game: ResolutionEntryGame, playerId: string, cardInstanceId: string): void {
  const waiting = game.hunterDiscard
  if (!waiting) throw new Error('沒有等待中的獵人棄牌')
  if (waiting.targetPlayerId !== playerId) throw new Error('只有被指定的玩家可以選擇棄牌')
  const field = game.players?.[playerId]?.field ?? []
  if (!waiting.candidateIds.includes(cardInstanceId) || !field.includes(cardInstanceId)) {
    throw new Error('請選擇場上符合屬性的牌')
  }
  discardHunterTarget(game, playerId, cardInstanceId, waiting.sourceId, '選擇棄掉')
  game.hunterDiscard = null
}

/** 獵人等待到期（被指定的玩家逾時或斷線）時，棄掉第一張仍在場上的候選牌；未到期回傳 false。 */
function applyHunterTimeout(game: ResolutionEntryGame, now: number): boolean {
  const waiting = game.hunterDiscard
  if (!waiting || now < waiting.deadline) return false
  const field = game.players?.[waiting.targetPlayerId]?.field ?? []
  const first = waiting.candidateIds.find(id => field.includes(id))
  if (first) discardHunterTarget(game, waiting.targetPlayerId, first, waiting.sourceId, '逾時，自動棄掉')
  game.hunterDiscard = null
  return true
}

/** 等待獵人棄牌時，其他遊戲動作都要擋下。 */
export function assertNoHunterWait(game: { hunterDiscard?: HunterDiscardState | null; players?: Record<string, PlayerState> }): void {
  const waiting = game.hunterDiscard
  if (!waiting) return
  const name = game.players?.[waiting.targetPlayerId]?.name || '被指定的玩家'
  throw new Error(`等待 ${name} 選擇獵人要棄掉的牌`)
}

/**
 * 精靈：行動階段發動該玩家場上所有能發動的結算效果。沒有能發動的效果時不留狀態；
 * 有的話列為待處理，處理完前不能做其他行動。
 */
function startGenie(game: ResolutionEntryGame, player: PlayerState, playerId: string, sourceId: string): void {
  if (game.status !== 'ACTION') return
  const pending = pendingResolutionCardIds(game, player, playerId)
  if (pending.length === 0) return
  for (const id of pending) {
    const card = game.cards?.[id]
    if (card) game.cards![id] = { ...card, hasActivatedEffect: false }
  }
  game.resolutionState = {
    pendingCards: { [playerId]: pending },
    processedCards: { [playerId]: [] },
    genie: { playerId, sourceId },
  }
}

/** 精靈的待處理效果都處理完（或已無法發動）時結束。 */
function finishGenieIfDone(game: ResolutionEntryGame, player: PlayerState, playerId: string): void {
  const state = game.resolutionState
  if (!state?.genie) return
  refreshPendingResolution(game, player, playerId)
  const pending = state.pendingCards?.[playerId] ?? []
  const processed = state.processedCards?.[playerId] ?? []
  if (pending.every(id => processed.includes(id))) delete game.resolutionState
}

function scoringCardOf(card: CardInstanceData): ScoringCard {
  const template = getBaseCardById(card.cardId) ?? DLC_CARDS_BY_ID[card.cardId]
  return {
    cardId: card.cardId,
    element: card.element ?? template?.element,
    cost: template?.cost ?? card.cost ?? 0,
  }
}

function scoringFieldOf(ids: readonly string[], cards: Record<string, CardInstanceData>): ScoringCard[] {
  return ids.flatMap(id => (cards[id] ? [scoringCardOf(cards[id])] : []))
}

function scoringPlayerOf(player: PlayerState, cards: Record<string, CardInstanceData>): ScoringPlayer {
  return {
    field: scoringFieldOf(Array.isArray(player.field) ? player.field : [], cards),
    handCount: Array.isArray(player.hand) ? player.hand.length : 0,
    stones: player.stones ?? {},
    score: player.score || 0,
  }
}

const isEmptyOutcome = (outcome: EffectOutcome) =>
  outcome.details.length === 0 && !outcome.moveSelf

/** 從牌庫抽牌到玩家手上；牌庫不夠時洗回棄牌堆。 */
function drawToHand(game: ResolutionEntryGame, player: PlayerState, playerId: string, count: number): void {
  const previousDiscardIds = Array.isArray(game.discardIds) ? game.discardIds : []
  const draw = drawCards(game.deckIds, previousDiscardIds, count)
  game.deckIds = draw.deckIds
  game.discardIds = draw.discardIds
  const cards = game.cards ?? {}
  for (const [id, location] of Object.entries(locationUpdatesForDraw(draw, previousDiscardIds))) {
    if (!cards[id]) continue
    cards[id] = location === CardLocation.MARKET
      ? { ...cards[id], location: CardLocation.HAND, ownerId: playerId }
      : { ...cards[id], location, ownerId: null }
  }
  player.hand = [...(Array.isArray(player.hand) ? player.hand : []), ...draw.drawn]
}

/** 把牌移出場地：回手牌或放到牌庫頂。 */
function moveFieldCard(game: ResolutionEntryGame, player: PlayerState, playerId: string, cardInstanceId: string, to: 'HAND' | 'DECK_TOP'): void {
  const cards = game.cards ?? {}
  player.field = (Array.isArray(player.field) ? player.field : []).filter(id => id !== cardInstanceId)
  if (to === 'HAND') {
    cards[cardInstanceId] = { ...cards[cardInstanceId], location: CardLocation.HAND, ownerId: playerId, summonPayment: null }
    player.hand = [...(Array.isArray(player.hand) ? player.hand : []), cardInstanceId]
  } else {
    cards[cardInstanceId] = { ...cards[cardInstanceId], location: CardLocation.DECK, ownerId: null, summonPayment: null }
    game.deckIds = [cardInstanceId, ...(Array.isArray(game.deckIds) ? game.deckIds : [])]
  }
}

/** 在 transaction 內套用一個卡牌效果的結果，寫入分數紀錄、得分提示與動作紀錄。分數最低為 0。 */
function applyEffectOutcome(
  game: ResolutionEntryGame,
  player: PlayerState,
  playerId: string,
  cardInstanceId: string,
  outcome: EffectOutcome,
  kind: 'summon' | 'resolution'
): void {
  const cards = game.cards ?? {}
  const template = getBaseCardById(cards[cardInstanceId]?.cardId ?? '')
  const cardName = template?.nameTw || template?.name || '未知卡片'
  const now = Date.now()
  const previousScore = player.score || 0
  const newScore = Math.max(0, previousScore + outcome.scoreDelta)
  const delta = newScore - previousScore

  player.stones = { ...EMPTY_STONE_POOL, ...outcome.stones }
  player.score = newScore
  if (outcome.draw > 0) drawToHand(game, player, playerId, outcome.draw)
  if (outcome.moveSelf) moveFieldCard(game, player, playerId, cardInstanceId, outcome.moveSelf)

  const reason = kind === 'summon' ? `${cardName} 召喚效果` : `${cardName} 結算效果`
  if (delta !== 0) {
    player.scoreHistory = [...(player.scoreHistory ?? []), {
      timestamp: now, round: game.currentRound, previousScore, newScore, delta, reason,
    }]
  }
  if (delta > 0) {
    game.scoreGainEffect = {
      isActive: true,
      cardName: template?.name || 'Unknown Card',
      cardNameTw: cardName,
      scoreChange: delta,
      reason,
      ...(template?.imageUrl ? { imageUrl: template.imageUrl } : {}),
      timestamp: now,
    }
  }
  const details = [...outcome.details, ...(outcome.moveSelf === 'HAND' ? ['收回手牌'] : outcome.moveSelf === 'DECK_TOP' ? ['放到牌庫頂'] : [])]
  game.actionLog = [...(game.actionLog ?? []), {
    id: `${now}_${playerId}_${kind}_${cardInstanceId}`,
    timestamp: now,
    round: game.currentRound,
    playerId,
    playerName: player.name || '未知玩家',
    action: kind === 'summon' ? 'card_effect' : 'resolution',
    cardName,
    details: details.join('、'),
  }]
}

/**
 * 召喚完成後依序結算：場上原有的牌對每張被召喚的牌觸發永久效果，再結算被召喚牌的即時效果。
 * 免費召喚的牌視為沒付石頭。
 */
function applySummonEffects(
  game: ResolutionEntryGame,
  player: PlayerState,
  playerId: string,
  summoned: readonly { id: string; payment: StoneCounts }[],
  fieldBefore: readonly string[],
  effectChoices: Readonly<Record<string, EffectChoice>>
): void {
  const cards = game.cards ?? {}
  summoned.forEach(({ id, payment }, index) => {
    const triggererIds = [...fieldBefore, ...summoned.slice(0, index).map(s => s.id)]
      .filter(triggerer => (player.field ?? []).includes(triggerer))
    const triggerers = scoringFieldOf(triggererIds, cards)
    const triggered = summonTriggers(scoringCardOf(cards[id]), payment, triggerers, player.stones ?? {})
    let applied = false
    if (!isEmptyOutcome(triggered)) {
      applyEffectOutcome(game, player, playerId, id, triggered, 'summon')
      applied = true
    }
    const stillOnField = (player.field ?? []).includes(id)
    const cardId = cards[id].cardId
    if (stillOnField && CHOICE_INSTANT_CARD_IDS.includes(cardId)) {
      const result = resolveChoiceEffect(cardId, choiceContextOf(game, playerId, id), effectChoices[id])
      applyChoiceResult(game, player, playerId, id, result, 'summon')
      applied = true
    }
    const instant = stillOnField ? instantEffect(cardId, scoringPlayerOf(player, cards)) : null
    if (instant) {
      applyEffectOutcome(game, player, playerId, id, instant, 'summon')
      applied = true
    }
    if (stillOnField && cardId === GENIE_CARD_ID) {
      startGenie(game, player, playerId, id)
      applied = true
    }
    if (applied && cards[id]?.location === CardLocation.FIELD) {
      cards[id] = { ...cards[id], summonEffectApplied: true }
    }
  })
}

type ResolutionEntryGame = GameRoom & {
  players?: Record<string, PlayerState>
  cards?: Record<string, CardInstanceData>
}

/** 在同一筆 transaction 內進結算：重設效果發動標記並列出每位玩家待結算的牌。 */
function enterResolution(game: ResolutionEntryGame): void {
  game.status = 'RESOLUTION'
  for (const card of Object.values(game.cards ?? {})) card.hasActivatedEffect = false
  const pendingCards: Record<string, string[]> = {}
  const processedCards: Record<string, string[]> = {}
  for (const pid of game.playerIds) {
    const player = game.players?.[pid]
    pendingCards[pid] = player ? pendingResolutionCardIds(game, player, pid) : []
    processedCards[pid] = []
  }
  game.resolutionState = { pendingCards, processedCards }
}

/**
 * 在 transaction 內處理「全員結算完」：達結束條件就結束遊戲，否則進下一回合並補市場。
 * 市場補到人數×2 張，牌庫不夠時洗回棄牌堆。
 */
function advanceToNextRoundOrEnd(game: RoundTransitionGame): void {
  game.passedPlayerIds = []

  if (shouldEndGame(game)) {
    game.status = 'ENDED'
    game.endedAt = Date.now()
    console.log(`[MultiplayerGame] Game ended after round ${game.currentRound}`)
    return
  }

  game.currentRound = (game.currentRound || 1) + 1
  const startingPlayerIndex = (game.currentRound - 1) % game.playerIds.length
  game.currentPlayerIndex = startingPlayerIndex

  const previousDiscardIds = Array.isArray(game.discardIds) ? game.discardIds : []
  const draw = drawCards(game.deckIds, previousDiscardIds, game.playerIds.length * 2)
  game.deckIds = draw.deckIds
  game.discardIds = draw.discardIds
  game.marketIds = draw.drawn
  for (const [id, location] of Object.entries(locationUpdatesForDraw(draw, previousDiscardIds))) {
    const card = game.cards?.[id]
    if (card) {
      game.cards![id] = { ...card, location, ownerId: null, selectedBy: null, confirmedBy: null }
    }
  }

  const marketEmpty = draw.drawn.length === 0
  game.status = marketEmpty ? 'ACTION' : 'HUNTING'
  game.huntingPhase = {
    currentPlayerIndex: startingPlayerIndex,
    startingPlayerIndex,
    round: 1,
    selections: {},
    confirmedSelections: {},
    isComplete: marketEmpty,
  }
  game.artifactSelectionPhase = game.isExpansionMode && !marketEmpty
    ? { isComplete: false, currentPlayerIndex: startingPlayerIndex, startingPlayerIndex, selections: {} }
    : null

  console.log(
    `[MultiplayerGame] Starting round ${game.currentRound} (starting player ${startingPlayerIndex}), market ${draw.drawn.length} cards${draw.reshuffled ? ', discard reshuffled into deck' : ''}`
  )
}

/** 場上牌對應的牌面資料（找不到的略過） */
function fieldTemplatesOf(fieldIds: readonly string[], cards: Record<string, CardInstanceData>): CardTemplate[] {
  return fieldIds
    .map(id => {
      const cardId = cards[id]?.cardId ?? ''
      return getBaseCardById(cardId) ?? DLC_CARDS_BY_ID[cardId]
    })
    .filter((card): card is CardTemplate => !!card)
}

function assertStonesWithinLimit(stones: StonePool | undefined, fieldCards: readonly CardTemplate[]): void {
  const limit = stoneLimit(fieldCards)
  const excess = excessStones(stones, limit)
  if (excess > 0) {
    throw new Error(`石頭超過上限 ${limit} 顆，請先丟回 ${excess} 顆`)
  }
}

function assertPlayerStonesWithinLimit(game: ResolutionEntryGame, player: PlayerState): void {
  const field = Array.isArray(player.field) ? player.field : []
  assertStonesWithinLimit(player.stones, fieldTemplatesOf(field, game.cards ?? {}))
}

/** 行動或結算階段、輪到 playerId 時，回傳該玩家；否則拋錯。 */
function currentActingPlayer(game: ResolutionEntryGame, playerId: string): PlayerState {
  if (game.status !== 'ACTION' && game.status !== 'RESOLUTION') {
    throw new Error('Not in action or resolution phase')
  }
  if (game.playerIds[game.currentPlayerIndex] !== playerId) {
    throw new Error('Not your turn')
  }
  const player = game.players?.[playerId]
  if (!player) {
    throw new Error('Player not found')
  }
  if (game.status === 'ACTION' && game.resolutionState?.genie?.playerId === playerId) {
    throw new Error('請先處理精靈發動的結算效果')
  }
  assertNoHunterWait(game)
  return player
}

/**
 * 在 transaction 內召喚手牌 cardInstanceId：檢查輪次、場地格數、石頭上限，付費並結算免費召喚。
 * 直接改寫 game，回傳結算結果。
 */
function applyTame(
  game: ResolutionEntryGame,
  playerId: string,
  cardInstanceId: string,
  freeSummon: FreeSummonChoice | undefined,
  rawEffectChoices?: unknown
): SummonOutcome {
  const effectChoices = normalizeChoices(rawEffectChoices)
  if (game.status !== 'ACTION') {
    throw new Error('只有行動階段可以召喚')
  }
  const player = currentActingPlayer(game, playerId)
  const cards = game.cards ?? {}
  const hand = Array.isArray(player.hand) ? player.hand : []
  if (!hand.includes(cardInstanceId)) {
    throw new Error('Card not in hand')
  }

  const field = Array.isArray(player.field) ? player.field : []
  const zoneBonus = player.zoneBonus || 0
  const maxFieldSize = game.currentRound + zoneBonus
  if (field.length >= maxFieldSize) {
    throw new Error(`場地已滿！最多只能有 ${maxFieldSize} 隻怪獸（回合 ${game.currentRound} + 區域 +${zoneBonus}）`)
  }

  const tamedCard = cards[cardInstanceId]
  if (!tamedCard) {
    throw new Error('Card not found')
  }
  const fieldCards = fieldTemplatesOf(field, cards)
  assertStonesWithinLimit(player.stones, fieldCards)

  const template = getBaseCardById(tamedCard.cardId)
  const cardCost = effectiveSummonCost(
    { element: tamedCard.element ?? template?.element },
    tamedCard.cost ?? template?.cost ?? 0,
    fieldCards
  )
  const currentStones: StonePool = { ...EMPTY_STONE_POOL, ...(player.stones || {}) }
  const payment = selectStonePayment(currentStones, cardCost)
  if (!payment) {
    throw new Error(`石頭不足！召喚需要 ${cardCost} 點石頭`)
  }

  const outcome = resolveFreeSummon(
    cardInstanceId,
    { hand: hand.filter(id => id !== cardInstanceId), field: [...field, cardInstanceId] },
    maxFieldSize,
    id => freeSummonCardOf(cards[id]),
    freeSummon,
    (id, zones) => instantChoiceAvailable(id, { ...zones, others: otherPlayerFields(game, playerId) }, choiceCardLookup(cards))
  )

  player.hand = [...outcome.hand]
  player.field = [...outcome.field]
  player.stones = applyStonePayment(currentStones, payment)
  cards[cardInstanceId] = {
    ...tamedCard,
    location: CardLocation.FIELD,
    summonPayment: { round: game.currentRound, stones: payment },
  }
  for (const id of outcome.freeSummoned) {
    cards[id] = { ...cards[id], location: CardLocation.FIELD, summonPayment: { round: game.currentRound, stones: {} } }
  }
  for (const id of outcome.discarded) {
    cards[id] = { ...cards[id], location: CardLocation.DISCARD, ownerId: null, summonPayment: null }
  }
  if (outcome.discarded.length > 0) {
    game.discardIds = [...(Array.isArray(game.discardIds) ? game.discardIds : []), ...outcome.discarded]
  }
  if (outcome.freeSummoned.length > 0 && cards[cardInstanceId].location === CardLocation.FIELD) {
    cards[cardInstanceId] = { ...cards[cardInstanceId], summonEffectApplied: true }
  }
  const summoned = [
    { id: cardInstanceId, payment },
    ...outcome.freeSummoned.map(id => ({ id, payment: {} })),
  ].filter(s => !outcome.discarded.includes(s.id))
  applySummonEffects(game, player, playerId, summoned, field, effectChoices)
  game.updatedAt = Date.now()
  return outcome
}

/**
 * 在 transaction 內撤銷本回合的召喚：牌回手牌並退還付出的石頭。
 * 已結算過召喚效果、或不是本回合召喚的牌不能撤銷。
 */
function applyReturnToHand(game: ResolutionEntryGame, playerId: string, cardInstanceId: string): void {
  const player = currentActingPlayer(game, playerId)
  const field = Array.isArray(player.field) ? player.field : []
  if (!field.includes(cardInstanceId)) {
    throw new Error('Card not in field')
  }
  const card = game.cards?.[cardInstanceId]
  if (!card) {
    throw new Error('Card not found')
  }
  if (card.summonPayment?.round !== game.currentRound) {
    throw new Error('只能撤銷本回合召喚的牌')
  }
  if (card.summonEffectApplied) {
    throw new Error('已結算召喚效果的牌不能撤銷')
  }

  player.stones = refundStonePayment({ ...EMPTY_STONE_POOL, ...(player.stones || {}) }, card.summonPayment.stones ?? {})
  player.field = field.filter(id => id !== cardInstanceId)
  game.cards![cardInstanceId] = { ...card, location: CardLocation.HAND, summonPayment: null }
  player.hand = [...(Array.isArray(player.hand) ? player.hand : []), cardInstanceId]
  game.updatedAt = Date.now()
}

/** 發動結算牌的效果；需要選擇的牌依 choice 結算。 */
function activateResolutionCard(
  game: ResolutionEntryGame,
  player: PlayerState,
  playerId: string,
  cardInstanceId: string,
  choice: EffectChoice | undefined
): void {
  const cards = game.cards ?? {}
  const cardId = cards[cardInstanceId].cardId
  if (CHOICE_ACTIVE_CARD_IDS.includes(cardId)) {
    const result = resolveChoiceEffect(cardId, choiceContextOf(game, playerId, cardInstanceId), choice)
    applyChoiceResult(game, player, playerId, cardInstanceId, result, 'resolution')
  } else {
    const opponentScores = game.playerIds
      .filter(pid => pid !== playerId)
      .map(pid => game.players?.[pid]?.score || 0)
    const outcome = activeEffect(cardId, scoringPlayerOf(player, cards), opponentScores)
    if (!outcome) {
      throw new Error('目前不符合這張牌的發動條件')
    }
    applyEffectOutcome(game, player, playerId, cardInstanceId, outcome, 'resolution')
  }
  cards[cardInstanceId] = { ...cards[cardInstanceId], hasActivatedEffect: true }
}

/** 在 transaction 內處理輪到的玩家的一張結算牌。 */
/** 選牌結束時把各玩家確認的牌放進 currentDrawnCards、移出市場的寫入內容。 */
function distributeConfirmedCards(
  game: ResolutionEntryGame,
  confirmedSelections: Record<string, string[] | string>,
  marketIds: string[]
): Record<string, unknown> {
  const updates: Record<string, unknown> = {}
  const confirmedIds = new Set<string>()
  for (const [playerId, cardData] of Object.entries(confirmedSelections)) {
    if (!cardData || !game.players?.[playerId]) continue
    const cardIds = Array.isArray(cardData) ? cardData : [cardData]
    updates[`players/${playerId}/currentDrawnCards`] = cardIds
    for (const cardId of cardIds) {
      confirmedIds.add(cardId)
      updates[`cards/${cardId}/location`] = CardLocation.HAND
      updates[`cards/${cardId}/ownerId`] = playerId
      updates[`cards/${cardId}/selectedBy`] = null
      updates[`cards/${cardId}/confirmedBy`] = null
      updates[`cards/${cardId}/acquiredInRound`] = game.currentRound
    }
  }
  updates.marketIds = marketIds.filter(id => !confirmedIds.has(id))
  return updates
}

function applyResolutionCard(
  game: ResolutionEntryGame,
  playerId: string,
  cardInstanceId: string,
  activate: boolean,
  rawChoice?: unknown
): void {
  const choice = normalizeChoice(rawChoice)
  const genie = game.status === 'ACTION' && game.resolutionState?.genie?.playerId === playerId
  if (game.status !== 'RESOLUTION' && !genie) {
    throw new Error('Not in resolution phase')
  }
  if (game.playerIds[game.currentPlayerIndex] !== playerId) {
    throw new Error('Not your turn for resolution')
  }
  if (!game.resolutionState) {
    throw new Error('Resolution state not initialized')
  }
  const pending = game.resolutionState.pendingCards?.[playerId] ?? []
  const processed = game.resolutionState.processedCards?.[playerId] ?? []
  if (!pending.includes(cardInstanceId)) {
    throw new Error('Card does not have pending resolution effect')
  }
  if (processed.includes(cardInstanceId)) {
    throw new Error('Card already processed')
  }
  game.updatedAt = Date.now()
  if (!activate && !genie) return

  const player = game.players?.[playerId]
  const card = game.cards?.[cardInstanceId]
  if (!player || !card) {
    throw new Error('Card not found')
  }
  if (activate && RECOVER_CARD_IDS.includes(card.cardId)) {
    const field = player.field ?? []
    if (!field.includes(cardInstanceId)) {
      throw new Error('Card not found on field')
    }
    player.field = field.filter(id => id !== cardInstanceId)
    player.hand = [...(player.hand ?? []), cardInstanceId]
    game.cards![cardInstanceId] = { ...card, location: CardLocation.HAND }
  } else if (activate) {
    activateResolutionCard(game, player, playerId, cardInstanceId, choice)
  }

  game.resolutionState.processedCards = {
    ...(game.resolutionState.processedCards ?? {}),
    [playerId]: [...processed, cardInstanceId],
  }
  refreshPendingResolution(game, player, playerId)
  finishGenieIfDone(game, player, playerId)
}

// ============================================
// FIREBASE OPERATIONS
// ============================================

/**
 * runTransaction 因資料已變而重跑 update 時不接錯誤，update 拋錯會讓 promise 不結束。
 * 這裡在 update 內接住錯誤、回傳 undefined 中止交易，結束後再拋出。
 */
async function runGuardedTransaction<T>(
  path: string,
  apply: (value: T | null) => T | null | undefined
): Promise<TransactionResult> {
  let failure: { error: unknown } | undefined
  const result = await runTransaction(ref(database, path), (value: T | null) => {
    failure = undefined
    try {
      return apply(value)
    } catch (error) {
      failure = { error }
      return undefined
    }
  })
  if (failure) throw failure.error
  return result
}

export class MultiplayerGameService {
  /**
   * Create a new game room
   * @param isExpansionMode Whether to use Artifacts expansion (DLC cards + Artifacts)
   */
  async createRoom(
    hostId: string,
    hostName: string,
    maxPlayers: 2 | 3 | 4,
    isExpansionMode: boolean = false,
    isSinglePlayer: boolean = false
  ): Promise<{ gameId: string; roomCode: string }> {
    const gameId = `game_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`

    const initialPlayerState: PlayerState = {
      playerId: hostId,
      name: hostName,
      index: 0,
      color: getColorByIndex(0), // First player gets green
      hand: [],
      field: [],
      sanctuary: [],
      stones: { ONE: 0, THREE: 0, SIX: 0, WATER: 0, FIRE: 0, EARTH: 0, WIND: 0 },
      score: 1, // First player starts with 1 point
      isReady: false,
      hasPassed: false,
      isConnected: true,
      isFlipped: false,
      zoneBonus: 0, // Start with +0 zone bonus
    }

    // Generate available artifacts if expansion mode
    let availableArtifacts: string[] | undefined
    if (isExpansionMode) {
      // Import artifacts data
      const { getAvailableArtifacts } = await import('@/data/artifacts')
      const artifacts = getAvailableArtifacts(maxPlayers)
      // Filter out any undefined values to prevent Firebase errors
      availableArtifacts = artifacts.filter((id): id is string => id !== undefined && id !== null)
    }

    const gameRoom: Omit<GameRoom, 'roomCode'> = {
      gameId,
      hostId,
      status: 'WAITING',
      currentRound: 0,
      maxPlayers,
      playerIds: [hostId],
      isExpansionMode,
      ...(isSinglePlayer ? { isSinglePlayer } : {}),
      ...(availableArtifacts ? { availableArtifacts } : {}),
      ...(isExpansionMode ? { artifactSelections: {} } : {}),
      huntingPhase: null,
      deckIds: [],
      marketIds: [],
      discardIds: [],
      bankCoins: { ONE: 999, THREE: 999, SIX: 999, WATER: 0, FIRE: 0, EARTH: 0, WIND: 0 }, // Bank has unlimited 1/3/6 coins
      currentPlayerIndex: 0,
      passedPlayerIds: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
      startedAt: null,
      endedAt: null,
    }

    // 房間、房主與房號索引同一筆寫入；房號已被使用時換一組重試。伺服器逐一執行動作，讀到寫之間不會被插隊
    for (let attempt = 1; attempt <= ROOM_CODE_ATTEMPTS; attempt++) {
      const roomCode = generateRoomCode()
      if ((await get(ref(database, `roomCodes/${roomCode}`))).exists()) continue
      await update(ref(database), {
        [`games/${gameId}`]: { ...gameRoom, roomCode, players: { [hostId]: initialPlayerState } },
        [`roomCodes/${roomCode}`]: gameId,
      })
      console.log(`[MultiplayerGame] Created room ${roomCode} (${gameId})`)
      return { gameId, roomCode }
    }
    throw new Error('無法產生房號，請再試一次')
  }

  /**
   * Join an existing game room
   */
  async joinRoom(
    roomCode: string,
    playerId: string,
    playerName: string
  ): Promise<string> {
    const codeSnapshot = await get(ref(database, `roomCodes/${roomCode}`))
    if (!codeSnapshot.exists()) {
      throw new Error(`Room ${roomCode} not found`)
    }
    const gameId = codeSnapshot.val() as string

    // 加入時只寫自己的玩家資料與下一個座位；同時有人搶同一座位時，重讀後再試
    let previousCount = -1
    for (;;) {
      const [statusSnap, maxSnap, idsSnap] = await Promise.all([
        get(ref(database, `games/${gameId}/status`)),
        get(ref(database, `games/${gameId}/maxPlayers`)),
        get(ref(database, `games/${gameId}/playerIds`)),
      ])
      if (!statusSnap.exists()) {
        throw new Error(`Room ${roomCode} not found`)
      }
      const playerIds = (idsSnap.val() as string[] | null) ?? []
      if (statusSnap.val() !== 'WAITING') {
        throw new Error('Game already started')
      }
      if (playerIds.includes(playerId)) {
        throw new Error('Already in this room')
      }
      if (playerIds.length >= (maxSnap.val() as number)) {
        throw new Error('Room is full')
      }

      const playerIndex = playerIds.length
      const newPlayer: PlayerState = {
        playerId,
        name: playerName,
        index: playerIndex,
        color: getColorByIndex(playerIndex), // Assign color based on player index
        hand: [],
        field: [],
        sanctuary: [],
        stones: { ONE: 0, THREE: 0, SIX: 0, WATER: 0, FIRE: 0, EARTH: 0, WIND: 0 },
        score: playerIndex + 1, // Players start with score equal to their position (1, 2, 3, 4)
        isReady: false,
        hasPassed: false,
        isConnected: true,
        isFlipped: false,
        zoneBonus: 0, // Start with +0 zone bonus
      }

      try {
        await update(ref(database, `games/${gameId}`), {
          [`players/${playerId}`]: newPlayer,
          [`playerIds/${playerIndex}`]: playerId,
        })
        break
      } catch (error) {
        if (playerIndex === previousCount) throw error
        previousCount = playerIndex
      }
    }
    console.log(`[MultiplayerGame] Player ${playerName} joined room ${roomCode}`)
    return gameId
  }

  /**
   * 再來一局：遊戲結束後第一位按下的玩家以同樣人數與模式開新房，房號記在原房間；
   * 之後按下的玩家加入那個新房。回傳新房的 gameId。
   */
  async requestRematch(gameId: string, playerId: string, playerName: string): Promise<string> {
    const snapshot = await get(ref(database, `games/${gameId}`))
    if (!snapshot.exists()) throw new Error('Game not found')
    const game = snapshot.val() as GameRoom
    if (game.status !== 'ENDED') throw new Error('遊戲還沒結束')

    if (!game.rematch) {
      const created = await this.createRoom(playerId, playerName, game.maxPlayers, game.isExpansionMode)
      await update(ref(database, `games/${gameId}`), { rematch: created })
      return created.gameId
    }

    const rematchIds = (await get(ref(database, `games/${game.rematch.gameId}/playerIds`))).val() as string[] | null
    if (rematchIds?.includes(playerId)) return game.rematch.gameId
    return this.joinRoom(game.rematch.roomCode, playerId, playerName)
  }

  /**
   * Start the game (host only)
   */
  async startGame(gameId: string, hostId: string): Promise<void> {
    const gameRef = ref(database, `games/${gameId}`)
    const snapshot = await get(gameRef)

    if (!snapshot.exists()) {
      throw new Error('Game not found')
    }

    const game: GameRoom = snapshot.val()

    if (game.hostId !== hostId) {
      throw new Error('Only host can start the game')
    }

    // Check player count requirement
    // Single player mode: allow 1 player
    // Multiplayer mode: need at least 2 players
    const isSinglePlayerMode = game.isSinglePlayer === true
    const minPlayers = isSinglePlayerMode ? 1 : 2

    if (game.playerIds.length < minPlayers) {
      throw new Error(isSinglePlayerMode ? 'Need at least 1 player' : 'Need at least 2 players')
    }

    // Initialize deck with all 70 cards
    const allCards = getAllBaseCards()
    const cardInstances = createCardInstances(allCards)
    const shuffledDeck = shuffleArray(cardInstances)

    // Store cards
    const cardUpdates: { [key: string]: CardInstanceData } = {}
    shuffledDeck.forEach(card => {
      cardUpdates[card.instanceId] = card
    })
    await set(ref(database, `games/${gameId}/cards`), cardUpdates)

    // Take cards for market (2 cards × player count)
    // 2 players: 4 cards, 3 players: 6 cards, 4 players: 8 cards
    const marketSize = game.playerIds.length * 2

    // Force Ifrit (F007) to appear in market for testing
    const ifritCard = shuffledDeck.find(card => card.cardId === 'F007')
    const nonIfritCards = shuffledDeck.filter(card => card.cardId !== 'F007')

    let marketCards: CardInstanceData[]
    let remainingDeck: CardInstanceData[]

    if (ifritCard) {
      // Include Ifrit and fill rest of market from shuffled deck
      const otherMarketCards = nonIfritCards.slice(0, marketSize - 1)
      marketCards = [ifritCard, ...otherMarketCards]
      remainingDeck = nonIfritCards.slice(marketSize - 1)
    } else {
      // Fallback if somehow Ifrit is not in deck
      marketCards = shuffledDeck.slice(0, marketSize)
      remainingDeck = shuffledDeck.slice(marketSize)
    }

    // Update market cards location
    for (const card of marketCards) {
      await update(ref(database, `games/${gameId}/cards/${card.instanceId}`), {
        location: CardLocation.MARKET,
      })
    }

    // Initialize all players' hand and field arrays
    for (const playerId of game.playerIds) {
      await update(ref(database, `games/${gameId}/players/${playerId}`), {
        hand: [],
        field: [],
        sanctuary: [],
      })
    }

    // Initialize hunting phase
    const huntingPhase: HuntingState = {
      round: 1,
      currentPlayerIndex: 0,
      startingPlayerIndex: 0,
      selections: {},
      confirmedSelections: {},
      isComplete: false,
    }

    // Initialize artifact selection phase if expansion mode
    let artifactSelectionPhase: ArtifactSelectionPhase | null = null
    if (game.isExpansionMode) {
      artifactSelectionPhase = {
        isComplete: false,
        currentPlayerIndex: 0,
        startingPlayerIndex: 0,
        selections: {},
      }
      console.log(`[MultiplayerGame] Expansion mode enabled - initializing artifact selection phase`)
    }

    await update(ref(database, `games/${gameId}`), {
      status: 'HUNTING',
      currentRound: 1,
      deckIds: remainingDeck.map(c => c.instanceId),
      marketIds: marketCards.map(c => c.instanceId),
      huntingPhase,
      artifactSelectionPhase,
      startedAt: Date.now(),
      updatedAt: Date.now(),
    })

    console.log(`[MultiplayerGame] Game ${gameId} started with ${game.playerIds.length} players${game.isExpansionMode ? ' (Expansion Mode)' : ''}`)
  }

  /**
   * Select a card during hunting phase (Snake Draft)
   * Cards are marked with selectedBy but remain in market until hunting phase ends
   */
  async selectCardInHunting(
    gameId: string,
    playerId: string,
    cardInstanceId: string
  ): Promise<void> {
    // First, mark the card as selected by this player
    await update(ref(database, `games/${gameId}/cards/${cardInstanceId}`), {
      selectedBy: playerId,
    })

    await runGuardedTransaction(`games/${gameId}`, (game: GameRoom | null) => {
      if (!game) return game

      if (game.status !== 'HUNTING' || !game.huntingPhase) {
        throw new Error('Not in hunting phase')
      }

      const currentPlayerIndex = game.huntingPhase.currentPlayerIndex
      const expectedPlayerId = game.playerIds[currentPlayerIndex]

      if (playerId !== expectedPlayerId) {
        throw new Error('Not your turn')
      }

      // Ensure marketIds is initialized
      if (!game.marketIds || !Array.isArray(game.marketIds)) {
        throw new Error('Market is not initialized')
      }

      if (!game.marketIds.includes(cardInstanceId)) {
        throw new Error('Card not in market')
      }

      // Ensure huntingPhase and selections are initialized
      if (!game.huntingPhase.selections) {
        game.huntingPhase.selections = {}
      }

      // Record selection
      if (!game.huntingPhase.selections[playerId]) {
        game.huntingPhase.selections[playerId] = []
      }
      game.huntingPhase.selections[playerId].push(cardInstanceId)

      // DO NOT remove from market - keep card visible with marker
      // game.marketIds = game.marketIds.filter(id => id !== cardInstanceId)

      // Get next player
      const startingPlayerIndex = game.huntingPhase.startingPlayerIndex
      const { nextIndex, nextRound, isComplete } = getNextHuntingPlayer(
        currentPlayerIndex,
        game.huntingPhase.round,
        game.playerIds.length,
        startingPlayerIndex
      )

      if (isComplete) {
        // Hunting phase complete, move to action phase
        game.huntingPhase.isComplete = true
        game.status = 'ACTION'
        game.currentPlayerIndex = startingPlayerIndex  // Start ACTION phase from starting player
        game.passedPlayerIds = []
      } else {
        game.huntingPhase.currentPlayerIndex = nextIndex
        game.huntingPhase.round = nextRound
      }

      game.updatedAt = Date.now()
      return game
    })

    // Check if hunting phase is complete
    const gameSnapshot = await get(ref(database, `games/${gameId}`))
    if (gameSnapshot.exists()) {
      const game: GameRoom = gameSnapshot.val()

      if (game.status === 'ACTION' && game.huntingPhase?.isComplete) {
        // Hunting phase just completed - move all selected cards to players' hands
        await this.distributeSelectedCards(gameId, game.huntingPhase.selections)
      }
    }
  }

  /**
   * Distribute selected cards to players after hunting phase ends
   * @private
   */
  private async distributeSelectedCards(
    gameId: string,
    selections: { [playerId: string]: string[] }
  ): Promise<void> {
    console.log('[MultiplayerGame] Distributing selected cards to players:', selections)

    // Get current round number
    const gameSnapshot = await get(ref(database, `games/${gameId}`))
    if (!gameSnapshot.exists()) return
    const game: GameRoom = gameSnapshot.val()

    // Process each player's selections
    for (const [playerId, cardIds] of Object.entries(selections)) {
      if (!cardIds || !Array.isArray(cardIds)) continue

      // Get current player state
      const playerSnapshot = await get(ref(database, `games/${gameId}/players/${playerId}`))
      if (!playerSnapshot.exists()) continue

      const player: PlayerState = playerSnapshot.val()
      const currentHand = Array.isArray(player.hand) ? player.hand : []
      const currentField = Array.isArray(player.field) ? player.field : []
      const updatedHand = [...currentHand, ...cardIds]

      // Update player's hand and ensure field is initialized
      // v4.15.0: Reset artifactUsedThisRound when ACTION phase begins
      await update(ref(database, `games/${gameId}/players/${playerId}`), {
        hand: updatedHand,
        field: currentField, // Ensure field array exists
        artifactUsedThisRound: false, // Reset for new round
      })

      // Update each card's location and clear selectedBy marker
      for (const cardId of cardIds) {
        await update(ref(database, `games/${gameId}/cards/${cardId}`), {
          location: CardLocation.HAND,
          ownerId: playerId,
          selectedBy: null, // Clear the marker
          acquiredInRound: game.currentRound, // Mark which round this card was acquired
          acquiredViaHunting: true, // Only hunting phase cards can be sold
        })
      }
    }

    // Remove selected cards from market
    const allSelectedIds = Object.values(selections).flat()
    const updatedMarketIds = (game.marketIds || []).filter(
      (id: string) => !allSelectedIds.includes(id)
    )
    await update(ref(database, `games/${gameId}`), {
      marketIds: updatedMarketIds,
    })

    console.log('[MultiplayerGame] Card distribution complete')
  }

  /**
   * Toggle card selection during hunting phase (can be cancelled)
   * Click selected card to deselect, click another card to add/switch selection
   * Supports multi-card selection for last player in Round 1 (snake draft rule)
   * @param gameId - Game room ID
   * @param playerId - Player making the selection
   * @param cardInstanceId - Card to toggle selection
   */
  async toggleCardSelection(
    gameId: string,
    playerId: string,
    cardInstanceId: string
  ): Promise<void> {
    const gameRef = ref(database, `games/${gameId}`)
    const snapshot = await get(gameRef)

    if (!snapshot.exists()) {
      throw new Error('Game not found')
    }

    const game: GameRoom = snapshot.val()

    if (game.status !== 'HUNTING' || !game.huntingPhase) {
      throw new Error('Not in hunting phase')
    }

    const currentPlayerIndex = game.huntingPhase.currentPlayerIndex
    const expectedPlayerId = game.playerIds[currentPlayerIndex]

    if (playerId !== expectedPlayerId) {
      throw new Error('Not your turn')
    }

    // Ensure marketIds is initialized
    if (!game.marketIds || !Array.isArray(game.marketIds)) {
      throw new Error('Market is not initialized')
    }

    if (!game.marketIds.includes(cardInstanceId)) {
      throw new Error('Card not in market')
    }

    // Check if card is already confirmed by another player
    const cardSnapshot = await get(ref(database, `games/${gameId}/cards/${cardInstanceId}`))
    if (!cardSnapshot.exists()) {
      throw new Error('Card not found')
    }

    const cardData: CardInstanceData = cardSnapshot.val()
    if (cardData.confirmedBy) {
      throw new Error('Card already confirmed by another player')
    }

    // Get all cards to check current player's selection
    const allCardsSnapshot = await get(ref(database, `games/${gameId}/cards`))
    const allCards = allCardsSnapshot.exists() ? allCardsSnapshot.val() : {}

    // Calculate selection limit for this player
    const selectionLimit = getPlayerSelectionLimit(
      currentPlayerIndex,
      game.huntingPhase.round,
      game.playerIds.length,
      game.huntingPhase.startingPlayerIndex
    )

    // Count current selections by this player
    const currentSelections = Object.values(allCards).filter(
      (card) => (card as CardInstanceData).selectedBy === playerId && !(card as CardInstanceData).confirmedBy
    )
    const currentSelectionCount = currentSelections.length

    // Check if clicking the same card (toggle off)
    if (cardData.selectedBy === playerId) {
      // Deselect this card
      await update(ref(database, `games/${gameId}/cards/${cardInstanceId}`), {
        selectedBy: null,
      })
      console.log(`[MultiplayerGame] Player ${playerId} deselected card ${cardInstanceId}`)
    } else {
      // Check if at selection limit
      if (currentSelectionCount >= selectionLimit) {
        if (selectionLimit === 1) {
          // Single selection mode: clear previous and select new
          for (const [instanceId, card] of Object.entries(allCards)) {
            const c = card as CardInstanceData
            if (c.selectedBy === playerId && !c.confirmedBy) {
              await update(ref(database, `games/${gameId}/cards/${instanceId}`), {
                selectedBy: null,
              })
            }
          }
        } else {
          // Multi-selection mode: already at limit, cannot add more
          throw new Error(`最多只能選擇 ${selectionLimit} 張卡片`)
        }
      }

      // Select the new card
      await update(ref(database, `games/${gameId}/cards/${cardInstanceId}`), {
        selectedBy: playerId,
      })
      console.log(`[MultiplayerGame] Player ${playerId} selected card ${cardInstanceId} (${currentSelectionCount + 1}/${selectionLimit})`)
    }

    // Update game timestamp
    await update(gameRef, {
      updatedAt: Date.now(),
    })
  }

  /**
   * Confirm card selection and advance to next player
   * Once confirmed, the selection cannot be cancelled
   * Supports multi-card selection for last player in Round 1 (snake draft rule)
   * @param gameId - Game room ID
   * @param playerId - Player confirming selection
   */
  async confirmCardSelection(
    gameId: string,
    playerId: string
  ): Promise<void> {
    const gameRef = ref(database, `games/${gameId}`)
    const snapshot = await get(gameRef)

    if (!snapshot.exists()) {
      throw new Error('Game not found')
    }

    const game: GameRoom = snapshot.val()

    if (game.status !== 'HUNTING' || !game.huntingPhase) {
      throw new Error('Not in hunting phase')
    }

    const currentPlayerIndex = game.huntingPhase.currentPlayerIndex
    const expectedPlayerId = game.playerIds[currentPlayerIndex]

    if (playerId !== expectedPlayerId) {
      throw new Error('Not your turn')
    }

    const allCardsSnapshot = await get(ref(database, `games/${gameId}/cards`))
    if (!allCardsSnapshot.exists()) {
      throw new Error('No cards found')
    }

    const allCards = allCardsSnapshot.val() as Record<string, CardInstanceData>
    const marketIds = Array.isArray(game.marketIds) ? game.marketIds : []
    const availableBeforeConfirm = marketIds.filter(id => allCards[id] && !allCards[id].confirmedBy).length

    // 市場剩的牌比應選張數少時，只能選到剩下的張數
    const selectionLimit = Math.min(
      getPlayerSelectionLimit(
        currentPlayerIndex,
        game.huntingPhase.round,
        game.playerIds.length,
        game.huntingPhase.startingPlayerIndex
      ),
      availableBeforeConfirm
    )

    const selectedCards = Object.values(allCards).filter(
      card => card.selectedBy === playerId && !card.confirmedBy
    )

    // Validate selection count
    if (selectedCards.length === 0) {
      throw new Error('No card selected')
    }

    if (selectedCards.length !== selectionLimit) {
      throw new Error(`請選擇 ${selectionLimit} 張卡片 (目前已選 ${selectedCards.length} 張)`)
    }

    // 鎖定選牌、補市場、換人或發牌進行動階段，全部同一筆寫入
    const selectedCardIds = selectedCards.map(c => c.instanceId)
    const updates: Record<string, unknown> = {}
    for (const id of selectedCardIds) {
      updates[`cards/${id}/confirmedBy`] = playerId
      updates[`cards/${id}/selectedBy`] = null
    }

    // Initialize confirmedSelections if it doesn't exist
    const confirmedSelections = game.huntingPhase.confirmedSelections || {}

    // Initialize player's selection array if needed
    if (!confirmedSelections[playerId]) {
      confirmedSelections[playerId] = []
    }

    // Always store as array and accumulate selections across multiple confirmations
    // This handles the case where a player confirms multiple times (e.g., Round 1 + Round 2)
    const existingSelections = Array.isArray(confirmedSelections[playerId])
      ? confirmedSelections[playerId]
      : [confirmedSelections[playerId]]

    confirmedSelections[playerId] = [...existingSelections, ...selectedCardIds]

    // Also update legacy selections for backward compatibility
    const selections = game.huntingPhase.selections || {}
    if (!selections[playerId]) {
      selections[playerId] = []
    }
    selections[playerId].push(...selectedCardIds)

    // Get next player in snake draft
    // For last player in Round 1 who picks 2 cards, skip Round 2's first turn
    const startingPlayerIndex = game.huntingPhase.startingPlayerIndex
    const { nextIndex, nextRound, isComplete } = getNextHuntingPlayer(
      currentPlayerIndex,
      game.huntingPhase.round,
      game.playerIds.length,
      startingPlayerIndex
    )

    // Special handling: if player selected 2 cards, they consumed both R1 last + R2 first turn
    // So we need to advance to the next player in Round 2
    let finalNextIndex = nextIndex
    let finalNextRound = nextRound
    let finalIsComplete = isComplete

    if (selectionLimit === 2 && !isComplete) {
      // Player picked 2 cards, skip their Round 2 first turn
      const nextResult = getNextHuntingPlayer(
        nextIndex,
        nextRound,
        game.playerIds.length,
        startingPlayerIndex
      )
      finalNextIndex = nextResult.nextIndex
      finalNextRound = nextResult.nextRound
      finalIsComplete = nextResult.isComplete
    }

    const remainingAfterConfirm = availableBeforeConfirm - selectedCards.length
    const huntingComplete = finalIsComplete || remainingAfterConfirm <= 0

    console.log('[MultiplayerGame] confirmCardSelection debug:', {
      playerId,
      currentPlayerIndex,
      round: game.huntingPhase.round,
      selectionLimit,
      selectedCardsCount: selectedCards.length,
      remainingAfterConfirm,
      huntingComplete,
      finalNextIndex,
      finalNextRound,
      finalIsComplete,
    })

    // Check if we're transitioning from Round 1 to Round 2
    const isTransitionToRound2 = !huntingComplete && game.huntingPhase.round === 1 && finalNextRound === 2

    if (isTransitionToRound2) {
      // Refill market to playerCount × 2 cards before starting Round 2
      const targetMarketSize = game.playerIds.length * 2
      const currentMarketSize = (game.marketIds || []).length
      const cardsNeeded = targetMarketSize - currentMarketSize

      console.log('[MultiplayerGame] Transitioning to Round 2, refilling market:', {
        currentMarketSize,
        targetMarketSize,
        cardsNeeded,
        deckSize: game.deckIds?.length || 0,
      })

      if (cardsNeeded > 0) {
        const previousDiscardIds = Array.isArray(game.discardIds) ? game.discardIds : []
        const draw = drawCards(game.deckIds, previousDiscardIds, cardsNeeded)
        updates.marketIds = [...marketIds, ...draw.drawn]
        updates.deckIds = draw.deckIds
        updates.discardIds = draw.discardIds
        for (const [id, location] of Object.entries(locationUpdatesForDraw(draw, previousDiscardIds))) {
          updates[`cards/${id}/location`] = location
          if (location === CardLocation.DECK) {
            updates[`cards/${id}/ownerId`] = null
            updates[`cards/${id}/selectedBy`] = null
            updates[`cards/${id}/confirmedBy`] = null
          }
        }

        console.log(`[MultiplayerGame] Refilled market with ${draw.drawn.length}/${cardsNeeded} cards for Round 2${draw.reshuffled ? ' (discard reshuffled)' : ''}`)
      }
    }

    updates['huntingPhase/confirmedSelections'] = confirmedSelections
    updates['huntingPhase/selections'] = selections
    updates.updatedAt = Date.now()
    if (huntingComplete) {
      Object.assign(updates, distributeConfirmedCards(game, confirmedSelections, marketIds), {
        'huntingPhase/isComplete': true,
        status: 'ACTION',
        currentPlayerIndex: startingPlayerIndex,
        passedPlayerIds: [],
      })
    } else {
      updates['huntingPhase/currentPlayerIndex'] = finalNextIndex
      updates['huntingPhase/round'] = finalNextRound
    }
    await update(gameRef, updates)
    if (huntingComplete) {
      console.log(`[MultiplayerGame] All players confirmed selections, moving to ACTION phase`)
    }

    console.log(`[MultiplayerGame] Player ${playerId} confirmed selection of ${selectedCardIds.length} card(s): ${selectedCardIds.join(', ')}`)
  }

  /**
   * Tame a card from hand to field (Action Phase)
   * effectChoices：需要選擇的即時效果，以牌的 instanceId 為鍵。
   */
  async tameCard(
    gameId: string,
    playerId: string,
    cardInstanceId: string,
    freeSummon?: FreeSummonChoice,
    effectChoices?: Record<string, EffectChoice>
  ): Promise<void> {
    const result = await runGuardedTransaction(`games/${gameId}`, (game: ResolutionEntryGame | null) => {
      if (!game) return game
      applyTame(game, playerId, cardInstanceId, freeSummon, effectChoices)
      return game
    })
    if (!result.committed) {
      throw new Error('Game not found')
    }
  }

  /** 獵人：被指定的玩家選擇要棄掉的場上牌。 */
  async resolveHunterDiscard(gameId: string, playerId: string, cardInstanceId: string): Promise<void> {
    const result = await runGuardedTransaction(`games/${gameId}`, (game: ResolutionEntryGame | null) => {
      if (!game) return game
      applyHunterDiscard(game, playerId, cardInstanceId)
      return game
    })
    if (!result.committed) {
      throw new Error('Game not found')
    }
  }

  /** 獵人等待到期時自動棄第一張；回傳是否已處理（未到期或沒有等待時為 false）。 */
  async expireHunterDiscard(gameId: string, now: number = Date.now()): Promise<boolean> {
    let expired = false
    await runGuardedTransaction(`games/${gameId}`, (game: ResolutionEntryGame | null) => {
      if (!game) return game
      expired = applyHunterTimeout(game, now)
      return expired ? game : undefined
    })
    return expired
  }

  /**
   * 撤銷本回合、尚未結算召喚效果的召喚：牌回手牌並退還石頭。
   */
  async returnCardToHand(
    gameId: string,
    playerId: string,
    cardInstanceId: string
  ): Promise<void> {
    const result = await runGuardedTransaction(`games/${gameId}`, (game: ResolutionEntryGame | null) => {
      if (!game) return game
      applyReturnToHand(game, playerId, cardInstanceId)
      return game
    })
    if (!result.committed) {
      throw new Error('Game not found')
    }
  }

  /**
   * Sell a card from hand for coins based on element (Action Phase)
   * Auto-gives coins to player based on card element
   */
  async sellCard(
    gameId: string,
    playerId: string,
    cardInstanceId: string
  ): Promise<void> {
    const gameRef = ref(database, `games/${gameId}`)
    const snapshot = await get(gameRef)

    if (!snapshot.exists()) {
      throw new Error('Game not found')
    }

    const game: GameRoom = snapshot.val()

    if (game.status !== 'ACTION' && game.status !== 'RESOLUTION') {
      throw new Error('Not in action or resolution phase')
    }

    const currentPlayerIndex = game.currentPlayerIndex
    const expectedPlayerId = game.playerIds[currentPlayerIndex]

    if (playerId !== expectedPlayerId) {
      throw new Error('Not your turn')
    }

    // Get player state
    const playerSnapshot = await get(ref(database, `games/${gameId}/players/${playerId}`))
    if (!playerSnapshot.exists()) {
      throw new Error('Player not found')
    }

    const player: PlayerState = playerSnapshot.val()
    await this.assertPlayerWithinStoneLimit(gameId, player)

    // Ensure hand array exists
    if (!player.hand || !Array.isArray(player.hand)) {
      throw new Error('Player hand is not initialized')
    }

    if (!player.hand.includes(cardInstanceId)) {
      throw new Error('Card not in hand')
    }

    // Get card data
    const cardSnapshot = await get(ref(database, `games/${gameId}/cards/${cardInstanceId}`))
    if (!cardSnapshot.exists()) {
      throw new Error('Card not found')
    }

    const card: CardInstanceData = cardSnapshot.val()

    // Check if card can be sold (only cards acquired in current round)
    if (card.acquiredInRound !== game.currentRound) {
      throw new Error('只能賣出本回合獲得的卡片')
    }

    // Get card template to find element
    const allCards = getAllBaseCards()
    const cardTemplate = allCards.find(c => c.id === card.cardId)
    if (!cardTemplate) {
      throw new Error(`Card template not found for ${card.cardId}`)
    }

    // Get coins based on element
    const coinsToGive = ELEMENT_SELL_COINS[cardTemplate.element]
    if (!coinsToGive) {
      throw new Error(`No sell coins defined for element ${cardTemplate.element}`)
    }

    // Calculate new stone amounts
    const updatedStones = { ...player.stones }
    coinsToGive.forEach(({ type, amount }) => {
      updatedStones[type] = (updatedStones[type] || 0) + amount
    })

    // Move card from hand to discard
    const currentHand = Array.isArray(player.hand) ? player.hand : []
    const updatedHand = currentHand.filter(id => id !== cardInstanceId)

    // Update player state (remove card from hand AND give coins)
    await update(ref(database, `games/${gameId}/players/${playerId}`), {
      hand: updatedHand,
      stones: updatedStones,
    })

    // Update card location
    await update(ref(database, `games/${gameId}/cards/${cardInstanceId}`), {
      location: CardLocation.DISCARD,
    })

    // Add to game discard pile
    const currentDiscardIds = Array.isArray(game.discardIds) ? game.discardIds : []
    await update(ref(database, `games/${gameId}`), {
      discardIds: [...currentDiscardIds, cardInstanceId],
      updatedAt: Date.now(),
    })

    // Format coins for logging
    const coinsDescription = coinsToGive
      .map(({ type, amount }) => `${amount}×${type}`)
      .join(' + ')

    console.log(
      `[MultiplayerGame] Player ${playerId} sold ${cardTemplate.element} card ${cardInstanceId} (${card.name}) and received ${coinsDescription}`
    )
  }

  /**
   * Return a sold card from discard pile back to hand (undo sell, Action Phase)
   * Returns the coins that were received from selling
   */
  async returnCardFromDiscard(
    gameId: string,
    playerId: string,
    cardInstanceId: string
  ): Promise<void> {
    const gameRef = ref(database, `games/${gameId}`)
    const snapshot = await get(gameRef)

    if (!snapshot.exists()) {
      throw new Error('Game not found')
    }

    const game: GameRoom = snapshot.val()

    if (game.status !== 'ACTION' && game.status !== 'RESOLUTION') {
      throw new Error('Not in action or resolution phase')
    }

    const currentPlayerIndex = game.currentPlayerIndex
    const expectedPlayerId = game.playerIds[currentPlayerIndex]

    if (playerId !== expectedPlayerId) {
      throw new Error('Not your turn')
    }

    // Get player state
    const playerSnapshot = await get(ref(database, `games/${gameId}/players/${playerId}`))
    if (!playerSnapshot.exists()) {
      throw new Error('Player not found')
    }

    const player: PlayerState = playerSnapshot.val()

    // Check if card is in discard pile
    const currentDiscardIds = Array.isArray(game.discardIds) ? game.discardIds : []
    if (!currentDiscardIds.includes(cardInstanceId)) {
      throw new Error('Card not in discard pile')
    }

    // Get card data
    const cardSnapshot = await get(ref(database, `games/${gameId}/cards/${cardInstanceId}`))
    if (!cardSnapshot.exists()) {
      throw new Error('Card not found')
    }

    const card: CardInstanceData = cardSnapshot.val()

    // Verify card was owned by this player (or allow any player to take from discard?)
    // For now, only allow the original owner to return
    if (card.ownerId !== playerId) {
      throw new Error('You can only return cards you sold')
    }

    // Get card template to find element and calculate coins to return
    const allCards = getAllBaseCards()
    const cardTemplate = allCards.find(c => c.id === card.cardId)
    if (!cardTemplate) {
      throw new Error(`Card template not found for ${card.cardId}`)
    }

    // Get coins that were given when selling
    const coinsToReturn = ELEMENT_SELL_COINS[cardTemplate.element]
    if (!coinsToReturn) {
      throw new Error(`No sell coins defined for element ${cardTemplate.element}`)
    }

    // Calculate new stone amounts (subtract the coins)
    const updatedStones = { ...player.stones }
    let canReturn = true
    coinsToReturn.forEach(({ type, amount }) => {
      const currentAmount = updatedStones[type] || 0
      if (currentAmount < amount) {
        canReturn = false
      }
    })

    if (!canReturn) {
      throw new Error('Not enough coins to return (you must have used some of the coins already)')
    }

    // Deduct coins
    coinsToReturn.forEach(({ type, amount }) => {
      updatedStones[type] = (updatedStones[type] || 0) - amount
    })

    // Move card from discard to hand
    const currentHand = Array.isArray(player.hand) ? player.hand : []
    const updatedHand = [...currentHand, cardInstanceId]
    const updatedDiscardIds = currentDiscardIds.filter(id => id !== cardInstanceId)

    // Update player state (add card to hand AND remove coins)
    await update(ref(database, `games/${gameId}/players/${playerId}`), {
      hand: updatedHand,
      stones: updatedStones,
    })

    // Update card location
    await update(ref(database, `games/${gameId}/cards/${cardInstanceId}`), {
      location: CardLocation.HAND,
    })

    // Update game discard pile
    await update(ref(database, `games/${gameId}`), {
      discardIds: updatedDiscardIds,
      updatedAt: Date.now(),
    })

    // Format coins for logging
    const coinsDescription = coinsToReturn
      .map(({ type, amount }) => `${amount}×${type}`)
      .join(' + ')

    console.log(
      `[MultiplayerGame] Player ${playerId} returned ${cardTemplate.element} card ${cardInstanceId} (${card.name}) from discard and returned ${coinsDescription}`
    )
  }

  /**
   * Move a card from currentDrawnCards to hand (ACTION phase)
   * Used when player chooses to keep a drawn card instead of selling it
   */
  async moveCurrentDrawnCardToHand(
    gameId: string,
    playerId: string,
    cardInstanceId: string,
    playerName?: string
  ): Promise<void> {
    const gameRef = ref(database, `games/${gameId}`)
    const snapshot = await get(gameRef)

    if (!snapshot.exists()) {
      throw new Error('Game not found')
    }

    const game: GameRoom = snapshot.val()

    if (game.status !== 'ACTION' && game.status !== 'RESOLUTION') {
      throw new Error('Not in action or resolution phase')
    }

    const currentPlayerIndex = game.currentPlayerIndex
    const expectedPlayerId = game.playerIds[currentPlayerIndex]

    if (playerId !== expectedPlayerId) {
      throw new Error('Not your turn')
    }

    // Get player state
    const playerSnapshot = await get(ref(database, `games/${gameId}/players/${playerId}`))
    if (!playerSnapshot.exists()) {
      throw new Error('Player not found')
    }

    const player: PlayerState = playerSnapshot.val()
    await this.assertPlayerWithinStoneLimit(gameId, player)

    // Ensure currentDrawnCards array exists
    const currentDrawnCards = Array.isArray(player.currentDrawnCards) ? player.currentDrawnCards : []
    if (!currentDrawnCards.includes(cardInstanceId)) {
      throw new Error('Card not in currentDrawnCards')
    }

    // Move card from currentDrawnCards to hand
    const updatedCurrentDrawnCards = currentDrawnCards.filter(id => id !== cardInstanceId)
    const currentHand = Array.isArray(player.hand) ? player.hand : []
    const updatedHand = [...currentHand, cardInstanceId]

    // Update player state
    await update(ref(database, `games/${gameId}/players/${playerId}`), {
      currentDrawnCards: updatedCurrentDrawnCards,
      hand: updatedHand,
    })

    // Update card location (still HAND, just moving between arrays)
    await update(ref(database, `games/${gameId}/cards/${cardInstanceId}`), {
      location: CardLocation.HAND,
    })

    console.log(`[MultiplayerGame] Player ${playerId} moved card ${cardInstanceId} from currentDrawnCards to hand`)

    // Record action log
    if (playerName) {
      const cardSnapshot = await get(ref(database, `games/${gameId}/cards/${cardInstanceId}`))
      if (cardSnapshot.exists()) {
        const cardData = cardSnapshot.val() as CardInstanceData
        const { getCardById } = await import('@/data/cards/base-cards')
        const cardTemplate = getCardById(cardData.cardId)
        const cardName = cardTemplate?.nameTw || cardTemplate?.name || '未知卡片'
        await this.addActionLog(gameId, playerId, playerName, 'move_to_hand', cardName, '上手')
      }
    }
  }

  /**
   * Sell a card directly from currentDrawnCards for coins (ACTION phase)
   * Same as sellCard() but takes from currentDrawnCards instead of hand
   */
  async sellCurrentDrawnCard(
    gameId: string,
    playerId: string,
    cardInstanceId: string,
    playerName?: string
  ): Promise<void> {
    const gameRef = ref(database, `games/${gameId}`)
    const snapshot = await get(gameRef)

    if (!snapshot.exists()) {
      throw new Error('Game not found')
    }

    const game: GameRoom = snapshot.val()

    if (game.status !== 'ACTION' && game.status !== 'RESOLUTION') {
      throw new Error('Not in action or resolution phase')
    }

    const currentPlayerIndex = game.currentPlayerIndex
    const expectedPlayerId = game.playerIds[currentPlayerIndex]

    if (playerId !== expectedPlayerId) {
      throw new Error('Not your turn')
    }

    // Get player state
    const playerSnapshot = await get(ref(database, `games/${gameId}/players/${playerId}`))
    if (!playerSnapshot.exists()) {
      throw new Error('Player not found')
    }

    const player: PlayerState = playerSnapshot.val()
    await this.assertPlayerWithinStoneLimit(gameId, player)

    // Ensure currentDrawnCards array exists
    const currentDrawnCards = Array.isArray(player.currentDrawnCards) ? player.currentDrawnCards : []
    if (!currentDrawnCards.includes(cardInstanceId)) {
      throw new Error('Card not in currentDrawnCards')
    }

    // Get card data
    const cardSnapshot = await get(ref(database, `games/${gameId}/cards/${cardInstanceId}`))
    if (!cardSnapshot.exists()) {
      throw new Error('Card not found')
    }

    const card: CardInstanceData = cardSnapshot.val()

    // Check if card can be sold (only cards acquired in current round)
    if (card.acquiredInRound !== game.currentRound) {
      throw new Error('只能賣出本回合獲得的卡片')
    }

    // Get card template to find element
    const allCards = getAllBaseCards()
    const cardTemplate = allCards.find(c => c.id === card.cardId)
    if (!cardTemplate) {
      throw new Error(`Card template not found for ${card.cardId}`)
    }

    // Get coins based on element
    const coinsToGive = ELEMENT_SELL_COINS[cardTemplate.element]
    if (!coinsToGive) {
      throw new Error(`No sell coins defined for element ${cardTemplate.element}`)
    }

    // Calculate new stone amounts
    const updatedStones = { ...player.stones }
    coinsToGive.forEach(({ type, amount }) => {
      updatedStones[type] = (updatedStones[type] || 0) + amount
    })

    // Move card from currentDrawnCards to discard
    const updatedCurrentDrawnCards = currentDrawnCards.filter(id => id !== cardInstanceId)

    // Update player state (remove card from currentDrawnCards AND give coins)
    await update(ref(database, `games/${gameId}/players/${playerId}`), {
      currentDrawnCards: updatedCurrentDrawnCards,
      stones: updatedStones,
    })

    // Update card location
    await update(ref(database, `games/${gameId}/cards/${cardInstanceId}`), {
      location: CardLocation.DISCARD,
    })

    // Add to game discard pile
    const currentDiscardIds = Array.isArray(game.discardIds) ? game.discardIds : []
    await update(ref(database, `games/${gameId}`), {
      discardIds: [...currentDiscardIds, cardInstanceId],
      updatedAt: Date.now(),
    })

    // Format coins for logging
    const coinsDescription = coinsToGive
      .map(({ type, amount }) => `${amount}×${type}`)
      .join(' + ')

    console.log(
      `[MultiplayerGame] Player ${playerId} sold ${cardTemplate.element} card ${cardInstanceId} (${card.name}) from currentDrawnCards and received ${coinsDescription}`
    )

    // Record action log
    if (playerName) {
      const { getCardById } = await import('@/data/cards/base-cards')
      const template = getCardById(card.cardId)
      const cardName = template?.nameTw || template?.name || '未知卡片'
      const sellValue = template?.element ? getElementSellValue(template.element) : 0
      await this.addActionLog(gameId, playerId, playerName, 'sell', cardName, `獲得 ${sellValue} 元`)
    }
  }

  /**
   * Take a card from market discard pile
   * - If your turn: take to hand (ACTION phase only)
   * - If not your turn: take to field (any phase except WAITING/ENDED)
   * No cost - just moves card from market discard to player's hand/field
   */
  async takeCardFromMarketDiscard(
    gameId: string,
    playerId: string,
    cardInstanceId: string
  ): Promise<void> {
    const gameRef = ref(database, `games/${gameId}`)
    const snapshot = await get(gameRef)

    if (!snapshot.exists()) {
      throw new Error('Game not found')
    }

    const game: GameRoom = snapshot.val()

    if (game.status === 'WAITING' || game.status === 'ENDED') {
      throw new Error('Cannot take cards during WAITING or ENDED phase')
    }

    const currentPlayerIndex = game.currentPlayerIndex
    const expectedPlayerId = game.playerIds[currentPlayerIndex]
    const isYourTurn = playerId === expectedPlayerId

    // If it's your turn, must be in ACTION or RESOLUTION phase
    if (isYourTurn && game.status !== 'ACTION' && game.status !== 'RESOLUTION') {
      throw new Error('Can only take cards to hand during ACTION or RESOLUTION phase')
    }

    // Get player state
    const playerSnapshot = await get(ref(database, `games/${gameId}/players/${playerId}`))
    if (!playerSnapshot.exists()) {
      throw new Error('Player not found')
    }

    const player: PlayerState = playerSnapshot.val()

    // Check if card is in market discard pile
    const currentDiscardIds = Array.isArray(game.discardIds) ? game.discardIds : []
    if (!currentDiscardIds.includes(cardInstanceId)) {
      throw new Error('Card not in market discard pile')
    }

    // Get card data
    const cardSnapshot = await get(ref(database, `games/${gameId}/cards/${cardInstanceId}`))
    if (!cardSnapshot.exists()) {
      throw new Error('Card not found')
    }

    const card: CardInstanceData = cardSnapshot.val()
    const updatedDiscardIds = currentDiscardIds.filter(id => id !== cardInstanceId)

    if (isYourTurn) {
      // Your turn: Take to hand
      const currentHand = Array.isArray(player.hand) ? player.hand : []
      const updatedHand = [...currentHand, cardInstanceId]

      await update(ref(database, `games/${gameId}/players/${playerId}`), {
        hand: updatedHand,
      })

      // Update card location and owner (DO NOT set acquiredViaHunting - cannot be sold)
      await update(ref(database, `games/${gameId}/cards/${cardInstanceId}`), {
        location: CardLocation.HAND,
        ownerId: playerId,
        acquiredInRound: game.currentRound,
        // DO NOT set acquiredViaHunting - only hunting phase cards can be sold
      })

      console.log(
        `[MultiplayerGame] Player ${playerId} took card ${cardInstanceId} (${card.name}) from market discard pile to HAND`
      )
    } else {
      // Not your turn: Take to field
      const currentField = Array.isArray(player.field) ? player.field : []
      const updatedField = [...currentField, cardInstanceId]

      await update(ref(database, `games/${gameId}/players/${playerId}`), {
        field: updatedField,
      })

      // Update card location and owner (DO NOT set acquiredViaHunting - cannot be sold)
      await update(ref(database, `games/${gameId}/cards/${cardInstanceId}`), {
        location: CardLocation.FIELD,
        ownerId: playerId,
        acquiredInRound: game.currentRound,
        // DO NOT set acquiredViaHunting - only hunting phase cards can be sold
      })

      console.log(
        `[MultiplayerGame] Player ${playerId} took card ${cardInstanceId} (${card.name}) from market discard pile to FIELD (not their turn)`
      )
    }

    // Update game market discard pile
    await update(ref(database, `games/${gameId}`), {
      discardIds: updatedDiscardIds,
      updatedAt: Date.now(),
    })

    console.log(
      `[MultiplayerGame] Player ${playerId} took card ${cardInstanceId} (${card.name}) from market discard pile to hand`
    )
  }

  /**
   * Return a field card back to hand (Resolution Phase or when card effect requires it)
   */
  async returnFieldCardToHand(
    gameId: string,
    playerId: string,
    cardInstanceId: string
  ): Promise<void> {
    const gameRef = ref(database, `games/${gameId}`)
    const snapshot = await get(gameRef)

    if (!snapshot.exists()) {
      throw new Error('Game not found')
    }

    const game: GameRoom = snapshot.val()

    // Get player state
    const playerSnapshot = await get(ref(database, `games/${gameId}/players/${playerId}`))
    if (!playerSnapshot.exists()) {
      throw new Error('Player not found')
    }

    const player: PlayerState = playerSnapshot.val()

    // Check if card is in player's field
    const currentField = Array.isArray(player.field) ? player.field : []
    if (!currentField.includes(cardInstanceId)) {
      throw new Error('Card not in field')
    }

    // Get card data to check if it has special return behavior
    const cardSnapshot = await get(ref(database, `games/${gameId}/cards/${cardInstanceId}`))
    if (!cardSnapshot.exists()) {
      throw new Error('Card not found')
    }

    const card: CardInstanceData = cardSnapshot.val()

    // Get card template to check for PUT_ON_DECK_TOP effect
    const allCards = getAllBaseCards()
    const cardTemplate = allCards.find(c => c.id === card.cardId)

    console.log(`[MultiplayerGame] 🔍 Returning field card ${cardInstanceId}`)
    console.log(`[MultiplayerGame] 🔍 Card.cardId:`, card.cardId)
    console.log(`[MultiplayerGame] 🔍 Card.name:`, card.name, card.nameTw)
    console.log(`[MultiplayerGame] 🔍 Card template found:`, cardTemplate?.id, cardTemplate?.name, cardTemplate?.nameTw)
    console.log(`[MultiplayerGame] 🔍 Card template effects:`, cardTemplate?.effects)

    const hasDeckTopEffect = cardTemplate?.effects?.some(
      e => e.type === EffectType.PUT_ON_DECK_TOP
    )

    console.log(`[MultiplayerGame] 🔍 Has PUT_ON_DECK_TOP effect:`, hasDeckTopEffect)
    console.log(`[MultiplayerGame] 🔍 EffectType.PUT_ON_DECK_TOP value:`, EffectType.PUT_ON_DECK_TOP)

    // Remove from field
    const updatedField = currentField.filter(id => id !== cardInstanceId)

    if (hasDeckTopEffect) {
      // Special case: Card goes to top of deck (like Tengu 天狗)
      console.log(`[MultiplayerGame] ⭐ TENGU SPECIAL: Card ${card.nameTw || card.name} returning to TOP of deck!`)

      await update(ref(database, `games/${gameId}/players/${playerId}`), {
        field: updatedField,
      })

      await update(ref(database, `games/${gameId}/cards/${cardInstanceId}`), {
        location: CardLocation.DECK,
        ownerId: null,
      })

      // Add to top of deck (unshift to beginning of array)
      const currentDeckIds = Array.isArray(game.deckIds) ? game.deckIds : []
      const newDeckIds = [cardInstanceId, ...currentDeckIds]
      await update(ref(database, `games/${gameId}`), {
        deckIds: newDeckIds,
        updatedAt: Date.now(),
      })

      console.log(`[MultiplayerGame] ✅ ${card.nameTw || card.name} is now at top of deck (position 0 in deckIds array)`)
      console.log(`[MultiplayerGame] Deck now has ${newDeckIds.length} cards, first card is: ${newDeckIds[0]}`)
    } else {
      // Normal case: Card returns to hand
      const currentHand = Array.isArray(player.hand) ? player.hand : []
      const updatedHand = [...currentHand, cardInstanceId]

      await update(ref(database, `games/${gameId}/players/${playerId}`), {
        hand: updatedHand,
        field: updatedField,
      })

      await update(ref(database, `games/${gameId}/cards/${cardInstanceId}`), {
        location: CardLocation.HAND,
      })

      console.log(`[MultiplayerGame] Player ${playerId} returned ${cardInstanceId} from field to hand`)
    }
  }

  /**
   * Discard a field card (Action/Resolution Phase)
   */
  async discardFieldCard(
    gameId: string,
    playerId: string,
    cardInstanceId: string
  ): Promise<void> {
    const gameRef = ref(database, `games/${gameId}`)
    const snapshot = await get(gameRef)

    if (!snapshot.exists()) {
      throw new Error('Game not found')
    }

    const game: GameRoom = snapshot.val()

    // Get player state
    const playerSnapshot = await get(ref(database, `games/${gameId}/players/${playerId}`))
    if (!playerSnapshot.exists()) {
      throw new Error('Player not found')
    }

    const player: PlayerState = playerSnapshot.val()

    // Check if card is in player's field
    const currentField = Array.isArray(player.field) ? player.field : []
    if (!currentField.includes(cardInstanceId)) {
      throw new Error('Card not in field')
    }

    // Remove from field
    const updatedField = currentField.filter(id => id !== cardInstanceId)

    await update(ref(database, `games/${gameId}/players/${playerId}`), {
      field: updatedField,
    })

    await update(ref(database, `games/${gameId}/cards/${cardInstanceId}`), {
      location: CardLocation.DISCARD,
    })

    // Add to game discard pile
    const currentDiscardIds = Array.isArray(game.discardIds) ? game.discardIds : []
    await update(ref(database, `games/${gameId}`), {
      discardIds: [...currentDiscardIds, cardInstanceId],
      updatedAt: Date.now(),
    })

    console.log(`[MultiplayerGame] Player ${playerId} discarded ${cardInstanceId} from field`)
  }

  /**
   * Discard a hand card (can be done anytime during your turn, including Resolution phase)
   * Removes card from hand and adds to discard pile
   */
  async discardHandCard(
    gameId: string,
    playerId: string,
    cardInstanceId: string
  ): Promise<void> {
    const gameRef = ref(database, `games/${gameId}`)
    const snapshot = await get(gameRef)

    if (!snapshot.exists()) {
      throw new Error('Game not found')
    }

    const game: GameRoom = snapshot.val()

    if (game.status !== 'ACTION' && game.status !== 'RESOLUTION') {
      throw new Error('Can only discard cards during Action or Resolution phase')
    }

    const currentPlayerIndex = game.currentPlayerIndex
    const expectedPlayerId = game.playerIds[currentPlayerIndex]

    if (playerId !== expectedPlayerId) {
      throw new Error('Not your turn')
    }

    // Get player state
    const playerSnapshot = await get(ref(database, `games/${gameId}/players/${playerId}`))
    if (!playerSnapshot.exists()) {
      throw new Error('Player not found')
    }

    const player: PlayerState = playerSnapshot.val()

    // Check if card is in player's hand
    const currentHand = Array.isArray(player.hand) ? player.hand : []
    if (!currentHand.includes(cardInstanceId)) {
      throw new Error('Card not in hand')
    }

    // Get card data
    const cardSnapshot = await get(ref(database, `games/${gameId}/cards/${cardInstanceId}`))
    if (!cardSnapshot.exists()) {
      throw new Error('Card not found')
    }

    const card: CardInstanceData = cardSnapshot.val()

    // Remove from hand
    const updatedHand = currentHand.filter(id => id !== cardInstanceId)

    await update(ref(database, `games/${gameId}/players/${playerId}`), {
      hand: updatedHand,
    })

    await update(ref(database, `games/${gameId}/cards/${cardInstanceId}`), {
      location: CardLocation.DISCARD,
    })

    // Add to game discard pile
    const currentDiscardIds = Array.isArray(game.discardIds) ? game.discardIds : []
    await update(ref(database, `games/${gameId}`), {
      discardIds: [...currentDiscardIds, cardInstanceId],
      updatedAt: Date.now(),
    })

    console.log(`[MultiplayerGame] Player ${playerId} discarded ${cardInstanceId} (${card.name}) from hand`)
  }

  /**
   * Draw a card from the top of the deck to hand
   * Can be done during Action or Resolution phase on your turn
   */
  async drawCardFromDeck(
    gameId: string,
    playerId: string
  ): Promise<void> {
    const gameRef = ref(database, `games/${gameId}`)
    const snapshot = await get(gameRef)

    if (!snapshot.exists()) {
      throw new Error('Game not found')
    }

    const game: GameRoom = snapshot.val()

    if (game.status !== 'ACTION' && game.status !== 'RESOLUTION') {
      throw new Error('Can only draw cards during Action or Resolution phase')
    }

    const currentPlayerIndex = game.currentPlayerIndex
    const expectedPlayerId = game.playerIds[currentPlayerIndex]

    if (playerId !== expectedPlayerId) {
      throw new Error('Not your turn')
    }

    // Check if deck has cards
    const currentDeckIds = Array.isArray(game.deckIds) ? game.deckIds : []
    if (currentDeckIds.length === 0) {
      throw new Error('Deck is empty')
    }

    // Draw top card (first card in deckIds array)
    const drawnCardId = currentDeckIds[0]
    const remainingDeckIds = currentDeckIds.slice(1)

    console.log(`[MultiplayerGame] 🎴 DRAWING CARD FROM DECK TOP`)
    console.log(`[MultiplayerGame] Deck before draw:`, currentDeckIds.slice(0, 3), `... (${currentDeckIds.length} total)`)
    console.log(`[MultiplayerGame] Drawing card:`, drawnCardId)

    // Get card info for better logging
    const drawnCardSnapshot = await get(ref(database, `games/${gameId}/cards/${drawnCardId}`))
    if (drawnCardSnapshot.exists()) {
      const drawnCard = drawnCardSnapshot.val()
      console.log(`[MultiplayerGame] ✅ Drew: ${drawnCard.nameTw || drawnCard.name} (${drawnCardId})`)
    }

    // Get player's current hand
    const playerSnapshot = await get(ref(database, `games/${gameId}/players/${playerId}`))
    if (!playerSnapshot.exists()) {
      throw new Error('Player not found')
    }
    const player: PlayerState = playerSnapshot.val()
    const currentHand = Array.isArray(player.hand) ? player.hand : []

    // Add to player's hand directly (not currentDrawnCards)
    const updatedHand = [...currentHand, drawnCardId]

    await update(ref(database, `games/${gameId}/players/${playerId}`), {
      hand: updatedHand,
    })

    // Update card location (DO NOT set acquiredInRound - drawn cards cannot be sold)
    await update(ref(database, `games/${gameId}/cards/${drawnCardId}`), {
      location: CardLocation.HAND,
      ownerId: playerId,
      // Explicitly DO NOT set acquiredInRound here
      // This ensures drawn cards from deck cannot be sold (only hunting phase cards can)
    })

    // Update deck
    await update(ref(database, `games/${gameId}`), {
      deckIds: remainingDeckIds,
      updatedAt: Date.now(),
    })

    console.log(`[MultiplayerGame] Deck after draw: ${remainingDeckIds.length} cards remaining`)
    console.log(`[MultiplayerGame] Player ${playerId} drew card to currentDrawnCards (not hand yet)`)
  }

  /**
   * Pass turn (Action Phase)
   */
  async passTurn(gameId: string, playerId: string): Promise<void> {
    await runGuardedTransaction(`games/${gameId}`, (game: ResolutionEntryGame | null) => {
      if (!game) return game

      const player = currentActingPlayer(game, playerId)
      const currentPlayerIndex = game.currentPlayerIndex
      assertPlayerStonesWithinLimit(game, player)
      player.currentDrawnCards = []

      if (game.status === 'RESOLUTION') {
        assertResolutionCardsProcessed(game, player, playerId)
      }

      // Ensure passedPlayerIds is initialized
      if (!Array.isArray(game.passedPlayerIds)) {
        game.passedPlayerIds = []
      }

      // Mark player as passed
      if (!game.passedPlayerIds.includes(playerId)) {
        game.passedPlayerIds.push(playerId)
      }

      // Check if all players have passed
      if (game.passedPlayerIds.length === game.playerIds.length) {
        if (game.status === 'ACTION') {
          // All players passed in ACTION → Move to RESOLUTION phase
          enterResolution(game as ResolutionEntryGame)
          // Start resolution from this round's starting player
          const startingPlayerIndex = game.huntingPhase?.startingPlayerIndex ?? 0
          game.currentPlayerIndex = startingPlayerIndex
          game.passedPlayerIds = []  // Reset for tracking who finished resolution
          console.log(`[MultiplayerGame] All players passed, moving to RESOLUTION phase - starting from player ${startingPlayerIndex} for game ${game.gameId}`)
        } else if (game.status === 'RESOLUTION') {
          advanceToNextRoundOrEnd(game)
        }
      } else {
        // Move to next player
        const nextPlayerIndex = (currentPlayerIndex + 1) % game.playerIds.length
        game.currentPlayerIndex = nextPlayerIndex

        // Skip players who already passed
        let skipCount = 0
        while (
          game.passedPlayerIds.includes(game.playerIds[game.currentPlayerIndex]) &&
          skipCount < game.playerIds.length
        ) {
          game.currentPlayerIndex = (game.currentPlayerIndex + 1) % game.playerIds.length
          skipCount++
        }
      }

      game.updatedAt = Date.now()
      return game
    })
  }


  /**
   * 處理一張結算牌：activate=true 發動效果並標為已處理；false 只延後，牌留在待處理清單。
   * 需要選擇的結算效果由 choice 指定。
   * 檢查、效果與重新檢查條件牌都在同一筆 transaction 內。
   */
  async processResolutionCard(
    gameId: string,
    playerId: string,
    cardInstanceId: string,
    activate: boolean,
    choice?: EffectChoice
  ): Promise<void> {
    const result = await runGuardedTransaction(`games/${gameId}`, (game: ResolutionEntryGame | null) => {
      if (!game) return game
      applyResolutionCard(game, playerId, cardInstanceId, activate, choice)
      return game
    })
    if (!result.committed) {
      throw new Error('Game not found')
    }
  }

  /**
   * Finish resolution for current player
   * Moves to next player's resolution, or starts next round if all done
   */
  async finishResolution(gameId: string, playerId: string): Promise<void> {
    await runGuardedTransaction(`games/${gameId}`, (game: ResolutionEntryGame | null) => {
      if (!game) return game

      if (game.status !== 'RESOLUTION') {
        throw new Error('Not in resolution phase')
      }

      const currentPlayerIndex = game.currentPlayerIndex
      const expectedPlayerId = game.playerIds[currentPlayerIndex]

      if (playerId !== expectedPlayerId) {
        throw new Error('Not your turn for resolution')
      }

      const player = game.players?.[playerId]
      if (!player) throw new Error('Player not found')
      assertPlayerStonesWithinLimit(game, player)
      assertResolutionCardsProcessed(game, player, playerId)

      // Mark player as finished resolution
      if (!Array.isArray(game.passedPlayerIds)) {
        game.passedPlayerIds = []
      }
      if (!game.passedPlayerIds.includes(playerId)) {
        game.passedPlayerIds.push(playerId)
      }

      // Check if all players finished resolution
      if (game.passedPlayerIds.length === game.playerIds.length) {
        advanceToNextRoundOrEnd(game)
      } else {
        // Move to next player for resolution
        game.currentPlayerIndex = (currentPlayerIndex + 1) % game.playerIds.length
        console.log(`[MultiplayerGame] Player ${playerId} finished resolution, moving to next player`)
      }

      game.updatedAt = Date.now()
      return game
    })
  }

  /**
   * End the game (from RESOLUTION phase to ENDED)
   * Only callable by host during RESOLUTION phase
   */
  async endGame(gameId: string): Promise<void> {
    await runGuardedTransaction(`games/${gameId}`, (game: GameRoom | null) => {
      if (!game) {
        throw new Error('Game not found')
      }

      if (game.status !== 'RESOLUTION') {
        throw new Error('Game must be in RESOLUTION phase to end')
      }

      // Move to ENDED status
      game.status = 'ENDED'
      game.endedAt = Date.now()
      game.updatedAt = Date.now()

      console.log(`[MultiplayerGame] Game ${gameId} ended`)
      return game
    })
  }

  /**
   * Subscribe to game updates
   */
  subscribeToGame(gameId: string, callback: (game: GameRoom) => void): () => void {
    const gameRef = ref(database, `games/${gameId}`)
    onValue(gameRef, snapshot => {
      if (snapshot.exists()) {
        callback(snapshot.val())
      }
    })

    return () => off(gameRef)
  }

  /**
   * Subscribe to player updates
   */
  subscribeToPlayer(
    gameId: string,
    playerId: string,
    callback: (player: PlayerState) => void
  ): () => void {
    const playerRef = ref(database, `games/${gameId}/players/${playerId}`)
    onValue(playerRef, snapshot => {
      if (snapshot.exists()) {
        callback(snapshot.val())
      }
    })

    return () => off(playerRef)
  }

  /**
   * Subscribe to all players
   */
  subscribeToAllPlayers(
    gameId: string,
    callback: (players: { [playerId: string]: PlayerState }) => void
  ): () => void {
    const playersRef = ref(database, `games/${gameId}/players`)
    onValue(playersRef, snapshot => {
      if (snapshot.exists()) {
        callback(snapshot.val())
      }
    })

    return () => off(playersRef)
  }

  /**
   * Get card instance by ID
   */
  async getCard(gameId: string, cardInstanceId: string): Promise<CardInstanceData | null> {
    const cardSnapshot = await get(ref(database, `games/${gameId}/cards/${cardInstanceId}`))
    if (!cardSnapshot.exists()) {
      return null
    }
    return cardSnapshot.val()
  }

  /**
   * Get all cards in game
   */
  async getAllCards(gameId: string): Promise<{ [instanceId: string]: CardInstanceData }> {
    const cardsSnapshot = await get(ref(database, `games/${gameId}/cards`))
    if (!cardsSnapshot.exists()) {
      return {}
    }
    return cardsSnapshot.val()
  }

  /**
   * 最終名次：分數為計分軌累積分數，同分比場上生物數；不寫入資料庫。
   */
  async calculateFinalScores(gameId: string): Promise<FinalStanding<FinalRankingInput & { name: string }>[]> {
    const playersSnapshot = await get(ref(database, `games/${gameId}/players`))
    if (!playersSnapshot.exists()) {
      throw new Error('No players found')
    }

    const allPlayers: Record<string, PlayerState> = playersSnapshot.val()
    return rankFinalStandings(
      Object.entries(allPlayers).map(([playerId, player]) => ({
        playerId,
        name: player.name,
        score: player.score ?? 0,
        summonedCount: Array.isArray(player.field) ? player.field.length : 0,
      }))
    )
  }

  /**
   * 手動從銀行拿 1 顆石頭（用於尚未自動化的牌效果）。
   * 只限輪到的玩家在行動或結算階段，且拿完不可超過石頭上限。
   */
  async takeCoinFromBank(
    gameId: string,
    playerId: string,
    coinType: StoneType
  ): Promise<void> {
    const result = await runGuardedTransaction(`games/${gameId}`, (game: ResolutionEntryGame | null) => {
      if (!game) return game
      const player = currentActingPlayer(game, playerId)
      const updatedStones: StonePool = { ...EMPTY_STONE_POOL, ...(player.stones || {}) }
      updatedStones[coinType] += 1
      const limit = stoneLimit(fieldTemplatesOf(Array.isArray(player.field) ? player.field : [], game.cards ?? {}))
      if (countStones(updatedStones) > limit) {
        throw new Error(`石頭最多 ${limit} 顆，不能再拿`)
      }
      player.stones = updatedStones
      return game
    })
    if (!result.committed) {
      throw new Error('Game not found')
    }
  }

  /**
   * 丟回 1 顆石頭到銀行。只在持有顆數超過上限時可用，由玩家選擇丟哪一顆。
   * 召喚費用由 tameCard 自動扣除，不經過這裡。
   */
  async returnCoinToBank(
    gameId: string,
    playerId: string,
    coinType: StoneType
  ): Promise<void> {
    // 只改自己的玩家節點，非自己回合時規則也允許（例如別人的效果讓石頭超過上限）
    const cardsSnapshot = await get(ref(database, `games/${gameId}/cards`))
    const cards: Record<string, CardInstanceData> = cardsSnapshot.exists() ? cardsSnapshot.val() : {}
    const result = await runGuardedTransaction(`games/${gameId}/players/${playerId}`, (player: PlayerState | null) => {
      if (!player) return player
      const stones: StonePool = { ...EMPTY_STONE_POOL, ...(player.stones || {}) }
      if (stones[coinType] <= 0) {
        throw new Error(`Player does not have ${coinType} coins`)
      }
      const limit = stoneLimit(fieldTemplatesOf(Array.isArray(player.field) ? player.field : [], cards))
      if (excessStones(stones, limit) === 0) {
        throw new Error(`石頭未超過上限 ${limit} 顆，不能丟回銀行；召喚費用會自動扣除`)
      }
      return { ...player, stones: { ...stones, [coinType]: stones[coinType] - 1 } }
    })
    if (!result.committed) {
      throw new Error('Player not found')
    }
  }

  /** 場上牌對應的牌面資料（找不到的略過） */
  private async loadFieldTemplates(gameId: string, fieldIds: readonly string[]): Promise<CardTemplate[]> {
    if (fieldIds.length === 0) return []
    const cardsSnapshot = await get(ref(database, `games/${gameId}/cards`))
    return fieldTemplatesOf(fieldIds, cardsSnapshot.exists() ? cardsSnapshot.val() : {})
  }

  private async assertPlayerWithinStoneLimit(gameId: string, playerOrId: PlayerState | string): Promise<void> {
    let player: PlayerState | null = typeof playerOrId === 'string' ? null : playerOrId
    if (!player) {
      const snapshot = await get(ref(database, `games/${gameId}/players/${playerOrId}`))
      if (!snapshot.exists()) return
      player = snapshot.val() as PlayerState
    }
    const fieldCards = await this.loadFieldTemplates(gameId, Array.isArray(player.field) ? player.field : [])
    assertStonesWithinLimit(player.stones, fieldCards)
  }

  /**
   * Toggle zone bonus indicator (only during own turn)
   * Cycles through: 0 → 1 → 2 → 0
   * Zone bonus adds extra field slots: max monsters = currentRound + zoneBonus
   */
  async toggleZoneBonus(gameId: string, playerId: string): Promise<void> {
    // Get game state to verify it's player's turn
    const gameSnapshot = await get(ref(database, `games/${gameId}`))
    if (!gameSnapshot.exists()) {
      throw new Error('Game not found')
    }

    const game: GameRoom = gameSnapshot.val()

    // Only allow toggling during ACTION or RESOLUTION phase
    if (game.status !== 'ACTION' && game.status !== 'RESOLUTION') {
      throw new Error('只能在行動或結算階段切換區域指示物')
    }

    const currentPlayerIndex = game.currentPlayerIndex
    const expectedPlayerId = game.playerIds[currentPlayerIndex]

    if (playerId !== expectedPlayerId) {
      throw new Error('只能在自己的回合切換區域指示物')
    }

    // Get player state
    const playerSnapshot = await get(ref(database, `games/${gameId}/players/${playerId}`))
    if (!playerSnapshot.exists()) {
      throw new Error('Player not found')
    }

    const player: PlayerState = playerSnapshot.val()
    const currentBonus = player.zoneBonus || 0

    // Cycle: 0 → 1 → 2 → 0
    const newBonus = ((currentBonus + 1) % 3) as 0 | 1 | 2

    await update(ref(database, `games/${gameId}/players/${playerId}`), {
      zoneBonus: newBonus,
    })

    console.log(
      `[MultiplayerGame] Player ${playerId} toggled zone bonus: ${currentBonus} → ${newBonus}`
    )
  }

  /**
   * Change player's color
   * Players can only change to colors not already used by other players
   */
  async changePlayerColor(
    gameId: string,
    playerId: string,
    newColor: PlayerColor
  ): Promise<void> {
    // Get all players to check if color is available
    const playersSnapshot = await get(ref(database, `games/${gameId}/players`))
    if (!playersSnapshot.exists()) {
      throw new Error('No players found')
    }

    const players = playersSnapshot.val() as Record<string, PlayerState>

    // Check if the color is already taken by another player
    const colorTaken = Object.values(players).some(
      (p) => p.playerId !== playerId && p.color === newColor
    )

    if (colorTaken) {
      throw new Error(`Color ${newColor} is already taken by another player`)
    }

    // Update player's color
    await update(ref(database, `games/${gameId}/players/${playerId}`), {
      color: newColor,
    })

    console.log(`[MultiplayerGame] Player ${playerId} changed color to ${newColor}`)
  }

  /**
   * Get available colors (colors not used by other players in the game)
   */
  async getAvailableColors(gameId: string, currentPlayerId: string): Promise<PlayerColor[]> {
    const playersSnapshot = await get(ref(database, `games/${gameId}/players`))
    if (!playersSnapshot.exists()) {
      return ['green', 'red', 'purple', 'black'] // All colors available
    }

    const players = playersSnapshot.val() as Record<string, PlayerState>
    const takenColors = Object.values(players)
      .filter((p) => p.playerId !== currentPlayerId)
      .map((p) => p.color)

    const allColors: PlayerColor[] = ['green', 'red', 'purple', 'black']
    return allColors.filter((c) => !takenColors.includes(c))
  }

  /**
   * Select an artifact during the artifact selection phase (Expansion Mode)
   * Called at the start of each HUNTING phase before card selection
   * Each player selects ONE artifact per round
   * Players cannot select the same artifact they used in a previous round
   * Selection order follows the same starting player as hunting phase
   *
   * @param gameId - Game room ID
   * @param playerId - Player making the selection
   * @param artifactId - Artifact to select
   * @param round - Current game round
   */
  async selectArtifact(
    gameId: string,
    playerId: string,
    artifactId: string,
    _round: number // Unused but kept for API compatibility
  ): Promise<void> {
    const gameRef = ref(database, `games/${gameId}`)
    const snapshot = await get(gameRef)

    if (!snapshot.exists()) {
      throw new Error('Game not found')
    }

    const game: GameRoom = snapshot.val()

    // Validate expansion mode (基礎版不應該有神器選擇)
    if (!game.isExpansionMode) {
      throw new Error('Artifact selection is only available in expansion mode')
    }

    // Validate game status
    if (game.status !== 'HUNTING') {
      throw new Error('Artifact selection can only be done during HUNTING phase')
    }

    // Validate artifact selection phase exists and is active
    if (!game.artifactSelectionPhase || game.artifactSelectionPhase.isComplete) {
      throw new Error('Artifact selection phase is not active')
    }

    // Validate it's the player's turn (順序跟選卡一樣)
    const currentPlayerIndex = game.currentPlayerIndex
    const expectedPlayerId = game.playerIds[currentPlayerIndex]

    console.log('[MultiplayerGame] selectArtifact turn validation:', {
      playerId,
      currentPlayerIndex,
      expectedPlayerId,
      isCorrectTurn: playerId === expectedPlayerId,
    })

    if (playerId !== expectedPlayerId) {
      throw new Error('Not your turn to select artifact')
    }

    // Check if player has already confirmed their artifact selection
    // (玩家在確認前可以換神器，確認後就不能換了)
    const currentSelection = game.artifactSelectionPhase.selections?.[playerId]
    const isConfirmed = game.artifactSelectionPhase.confirmations?.[playerId] === true
    if (currentSelection && isConfirmed) {
      throw new Error('You have already confirmed your artifact selection')
    }

    // Validate artifact is available for this game
    if (!game.availableArtifacts?.includes(artifactId)) {
      throw new Error('Selected artifact is not available in this game')
    }

    // Check if player used this artifact in the PREVIOUS round only
    // (只有上一回合用過的神器不能選，其他回合的都可以重複選)
    const playerPreviousSelections = game.artifactSelections?.[playerId] || {}
    const previousRound = game.currentRound - 1
    const previousRoundArtifact = playerPreviousSelections[previousRound]
    if (previousRoundArtifact && previousRoundArtifact === artifactId) {
      throw new Error('You used this artifact in the previous round. Cannot select it this round.')
    }

    // Just update the selection without confirming
    // (玩家可以選擇後再確認，確認前可以換)
    const updatedPhaseSelections = {
      ...(game.artifactSelectionPhase.selections || {}),
      [playerId]: artifactId,
    }

    await update(gameRef, {
      'artifactSelectionPhase/selections': updatedPhaseSelections,
      updatedAt: Date.now(),
    })

    console.log(
      `[MultiplayerGame] Player ${playerId} selected artifact ${artifactId} (not confirmed yet)`
    )
  }

  /**
   * Confirm artifact selection and move to next player
   * Special handling for Seven-League Boots: flip extra card and wait for shelter selection
   */
  async confirmArtifactSelection(gameId: string, playerId: string, round: number): Promise<void> {
    const gameRef = ref(database, `games/${gameId}`)
    const snapshot = await get(gameRef)

    if (!snapshot.exists()) {
      throw new Error('Game not found')
    }

    const game: GameRoom = snapshot.val()

    // Validate it's the player's turn
    const currentPlayerIndex = game.currentPlayerIndex
    const expectedPlayerId = game.playerIds[currentPlayerIndex]

    console.log('[MultiplayerGame] confirmArtifactSelection turn validation:', {
      playerId,
      currentPlayerIndex,
      expectedPlayerId,
      isCorrectTurn: playerId === expectedPlayerId,
    })

    if (playerId !== expectedPlayerId) {
      throw new Error('Not your turn to confirm artifact selection')
    }

    // Check if player has selected an artifact
    const selectedArtifact = game.artifactSelectionPhase!.selections?.[playerId]
    if (!selectedArtifact) {
      throw new Error('No artifact selected')
    }

    // Record the selection to permanent storage
    const updatedArtifactSelections = game.artifactSelections || {}
    if (!updatedArtifactSelections[playerId]) {
      updatedArtifactSelections[playerId] = {}
    }
    updatedArtifactSelections[playerId][round] = selectedArtifact

    // Mark as confirmed
    const updatedConfirmations = {
      ...(game.artifactSelectionPhase!.confirmations || {}),
      [playerId]: true,
    }

    // ============================================
    // INSTANT ARTIFACT SPECIAL HANDLING
    // ============================================

    // PIED PIPER'S PIPE: Draw 1 card OR recall all sanctuary cards
    if (selectedArtifact === 'pied_piper_pipe') {
      // Set state to wait for player's choice
      await update(gameRef, {
        artifactSelections: updatedArtifactSelections,
        'artifactSelectionPhase/confirmations': updatedConfirmations,
        'artifactSelectionPhase/piedPiperPipe': {
          activePlayerId: playerId,
          awaitingChoice: true,
        },
        updatedAt: Date.now(),
      })
      console.log(`[MultiplayerGame] Pied Piper's Pipe activated by ${playerId}: waiting for choice`)
      return // Wait for player's choice
    }

    // PHILOSOPHER'S STONE: Recall 1 from sanctuary AND/OR discard 1 from sanctuary for 1 purple stone
    if (selectedArtifact === 'philosopher_stone') {
      // Set state to wait for player's action
      await update(gameRef, {
        artifactSelections: updatedArtifactSelections,
        'artifactSelectionPhase/confirmations': updatedConfirmations,
        'artifactSelectionPhase/philosopherStone': {
          activePlayerId: playerId,
          awaitingAction: true,
        },
        updatedAt: Date.now(),
      })
      console.log(`[MultiplayerGame] Philosopher's Stone activated by ${playerId}: waiting for action`)
      return // Wait for player's action
    }

    // SEVEN-LEAGUE BOOTS SPECIAL HANDLING
    if (selectedArtifact === 'seven_league_boots') {
      // Check if deck has cards to flip
      if (!game.deckIds || game.deckIds.length === 0) {
        console.log(
          `[MultiplayerGame] Seven-League Boots: Deck is empty, skipping extra card flip`
        )
        // Proceed as normal if deck is empty
      } else {
        // Flip 1 additional card from deck to market
        const extraCardId = game.deckIds[0]
        const remainingDeck = game.deckIds.slice(1)

        // Add the extra card to market
        const updatedMarketIds = [...(game.marketIds || []), extraCardId]

        // Update the card's location to MARKET
        await update(ref(database, `games/${gameId}/cards/${extraCardId}`), {
          location: CardLocation.MARKET,
        })

        // Set Seven-League Boots state - player must now select a card to shelter
        await update(gameRef, {
          artifactSelections: updatedArtifactSelections,
          'artifactSelectionPhase/confirmations': updatedConfirmations,
          'artifactSelectionPhase/sevenLeagueBoots': {
            activePlayerId: playerId,
            extraCardId: extraCardId,
          },
          deckIds: remainingDeck,
          marketIds: updatedMarketIds,
          updatedAt: Date.now(),
        })

        console.log(
          `[MultiplayerGame] Seven-League Boots activated by ${playerId}: flipped card ${extraCardId} to market (total: ${updatedMarketIds.length}). Waiting for shelter selection.`
        )
        return // Don't proceed to next player yet - wait for shelter selection
      }
    }

    // Normal flow: Calculate next player index
    const playerCount = game.playerIds.length
    const startingPlayerIndex = game.artifactSelectionPhase!.startingPlayerIndex

    // Get the selection order
    const selectionOrder: number[] = []
    for (let i = 0; i < playerCount; i++) {
      selectionOrder.push((startingPlayerIndex + i) % playerCount)
    }

    const currentPositionInOrder = selectionOrder.indexOf(currentPlayerIndex)
    const isLastPlayer = currentPositionInOrder === selectionOrder.length - 1

    console.log('[MultiplayerGame] confirmArtifactSelection debug:', {
      playerCount,
      startingPlayerIndex,
      currentPlayerIndex,
      selectionOrder,
      currentPositionInOrder,
      isLastPlayer,
      playerId,
      selectedArtifact,
    })

    if (isLastPlayer) {
      // All players have confirmed - artifact selection complete
      await update(gameRef, {
        artifactSelections: updatedArtifactSelections,
        'artifactSelectionPhase/isComplete': true,
        'artifactSelectionPhase/confirmations': updatedConfirmations,
        updatedAt: Date.now(),
      })

      console.log(
        `[MultiplayerGame] All players confirmed artifacts for round ${round}, proceeding to card selection`
      )
    } else {
      // Move to next player in selection order
      const nextPlayerIndex = selectionOrder[currentPositionInOrder + 1]

      await update(gameRef, {
        artifactSelections: updatedArtifactSelections,
        currentPlayerIndex: nextPlayerIndex,
        'artifactSelectionPhase/confirmations': updatedConfirmations,
        updatedAt: Date.now(),
      })

      console.log(
        `[MultiplayerGame] Player ${playerId} confirmed artifact ${selectedArtifact}, next player index: ${nextPlayerIndex}`
      )
    }
  }

  /**
   * Select a card to shelter during Seven-League Boots effect
   * @param gameId - Game room ID
   * @param playerId - Player who activated Seven-League Boots
   * @param cardId - Card instance ID from market to shelter
   */
  async selectSevenLeagueBootsCard(
    gameId: string,
    playerId: string,
    cardId: string
  ): Promise<void> {
    const gameRef = ref(database, `games/${gameId}`)
    const snapshot = await get(gameRef)

    if (!snapshot.exists()) {
      throw new Error('Game not found')
    }

    const game: GameRoom = snapshot.val()

    // Validate Seven-League Boots state is active
    if (!game.artifactSelectionPhase?.sevenLeagueBoots) {
      throw new Error('Seven-League Boots effect is not active')
    }

    // Validate it's the correct player
    if (game.artifactSelectionPhase.sevenLeagueBoots.activePlayerId !== playerId) {
      throw new Error('You are not the player who activated Seven-League Boots')
    }

    // Validate card is in market
    if (!game.marketIds?.includes(cardId)) {
      throw new Error('Selected card is not in the market')
    }

    // Update the selected card ID (player can change selection before confirming)
    await update(gameRef, {
      'artifactSelectionPhase/sevenLeagueBoots/selectedCardId': cardId,
      updatedAt: Date.now(),
    })

    console.log(
      `[MultiplayerGame] Seven-League Boots: Player ${playerId} selected card ${cardId} for sheltering`
    )
  }

  /**
   * Confirm Seven-League Boots shelter selection and move to next player
   * @param gameId - Game room ID
   * @param playerId - Player who activated Seven-League Boots
   */
  async confirmSevenLeagueBootsSelection(gameId: string, playerId: string): Promise<void> {
    const gameRef = ref(database, `games/${gameId}`)
    const snapshot = await get(gameRef)

    if (!snapshot.exists()) {
      throw new Error('Game not found')
    }

    const game: GameRoom = snapshot.val()

    // Validate Seven-League Boots state is active
    if (!game.artifactSelectionPhase?.sevenLeagueBoots) {
      throw new Error('Seven-League Boots effect is not active')
    }

    const sevenLeagueBootsState = game.artifactSelectionPhase.sevenLeagueBoots

    // Validate it's the correct player
    if (sevenLeagueBootsState.activePlayerId !== playerId) {
      throw new Error('You are not the player who activated Seven-League Boots')
    }

    // Validate a card has been selected
    if (!sevenLeagueBootsState.selectedCardId) {
      throw new Error('No card selected for sheltering')
    }

    const selectedCardId = sevenLeagueBootsState.selectedCardId

    // Validate card is still in market
    if (!game.marketIds?.includes(selectedCardId)) {
      throw new Error('Selected card is no longer in the market')
    }

    // Get player state
    const playerSnapshot = await get(ref(database, `games/${gameId}/players/${playerId}`))
    if (!playerSnapshot.exists()) {
      throw new Error('Player not found')
    }
    const player: PlayerState = playerSnapshot.val()

    // Move card from market to player's sanctuary
    const updatedMarketIds = game.marketIds.filter((id) => id !== selectedCardId)
    const updatedSanctuary = [...(player.sanctuary || []), selectedCardId]

    // Update card location and ownership
    await update(ref(database, `games/${gameId}/cards/${selectedCardId}`), {
      location: CardLocation.SANCTUARY,
      ownerId: playerId,
    })

    // Update player's sanctuary
    await update(ref(database, `games/${gameId}/players/${playerId}`), {
      sanctuary: updatedSanctuary,
    })

    // Calculate next player (same logic as normal artifact confirmation)
    const currentPlayerIndex = game.currentPlayerIndex
    const playerCount = game.playerIds.length
    const startingPlayerIndex = game.artifactSelectionPhase!.startingPlayerIndex

    console.log('[MultiplayerGame] selectSevenLeagueBootsCard - calculating next player:', {
      currentPlayerIndex,
      playerCount,
      startingPlayerIndex,
    })

    // Get the selection order
    const selectionOrder: number[] = []
    for (let i = 0; i < playerCount; i++) {
      selectionOrder.push((startingPlayerIndex + i) % playerCount)
    }

    const currentPositionInOrder = selectionOrder.indexOf(currentPlayerIndex)
    const isLastPlayer = currentPositionInOrder === selectionOrder.length - 1

    if (isLastPlayer) {
      // All players have confirmed - artifact selection complete
      await update(gameRef, {
        marketIds: updatedMarketIds,
        'artifactSelectionPhase/isComplete': true,
        'artifactSelectionPhase/sevenLeagueBoots': null, // Clear Seven-League Boots state
        updatedAt: Date.now(),
      })

      console.log(
        `[MultiplayerGame] Seven-League Boots completed by ${playerId}: sheltered card ${selectedCardId}. All players done, proceeding to card selection.`
      )
    } else {
      // Move to next player in selection order
      const nextPlayerIndex = selectionOrder[currentPositionInOrder + 1]

      await update(gameRef, {
        marketIds: updatedMarketIds,
        currentPlayerIndex: nextPlayerIndex,
        'artifactSelectionPhase/sevenLeagueBoots': null, // Clear Seven-League Boots state
        updatedAt: Date.now(),
      })

      console.log(
        `[MultiplayerGame] Seven-League Boots completed by ${playerId}: sheltered card ${selectedCardId}. Next player index: ${nextPlayerIndex}`
      )
    }
  }

  /**
   * Execute Pied Piper's Pipe choice: draw 1 card OR recall all sanctuary cards
   * @param gameId - Game room ID
   * @param playerId - Player ID
   * @param choice - 'draw' or 'recall'
   */

  /**
   * Get artifacts used by a player in previous rounds
   * @param gameId - Game room ID
   * @param playerId - Player ID
   * @returns Array of artifact IDs used in previous rounds
   */
  async getUsedArtifacts(gameId: string, playerId: string): Promise<string[]> {
    const gameRef = ref(database, `games/${gameId}`)
    const snapshot = await get(gameRef)

    if (!snapshot.exists()) {
      return []
    }

    const game: GameRoom = snapshot.val()
    const playerSelections = game.artifactSelections?.[playerId] || {}

    // Only return selections from previous rounds (not current round)
    const usedArtifacts: string[] = []
    for (const [roundStr, artifactId] of Object.entries(playerSelections)) {
      const selectionRound = parseInt(roundStr, 10)
      if (selectionRound < game.currentRound) {
        usedArtifacts.push(artifactId)
      }
    }

    return usedArtifacts
  }

  /** 輪到的玩家開關計分視窗，所有玩家同步顯示。 */
  async setScoreModalVisible(gameId: string, playerId: string, show: boolean): Promise<void> {
    const snapshot = await get(ref(database, `games/${gameId}/players/${playerId}`))
    if (!snapshot.exists()) {
      throw new Error('Player not found')
    }
    await update(ref(database, `games/${gameId}`), { showScoreModal: show, updatedAt: Date.now() })
  }

  /**
   * Move a card from player's hand to sanctuary (expansion mode)
   * Only allowed during the player's own turn
   * @param gameId - Game room ID
   * @param playerId - Player ID
   * @param cardInstanceId - Card instance ID to move
   */
  async moveCardToSanctuary(
    gameId: string,
    playerId: string,
    cardInstanceId: string
  ): Promise<void> {
    const gameRef = ref(database, `games/${gameId}`)
    const snapshot = await get(gameRef)

    if (!snapshot.exists()) {
      throw new Error('Game not found')
    }

    const game: GameRoom = snapshot.val()

    // Validate it's the player's turn
    const currentPlayerIndex = game.currentPlayerIndex
    const currentPlayerId = game.playerIds[currentPlayerIndex]
    if (currentPlayerId !== playerId) {
      throw new Error('Not your turn - cannot move cards to sanctuary')
    }

    // Get player state from Firebase
    const playerSnapshot = await get(ref(database, `games/${gameId}/players/${playerId}`))
    if (!playerSnapshot.exists()) {
      throw new Error('Player state not found')
    }
    const playerState: PlayerState = playerSnapshot.val()

    // Validate card is in hand
    if (!playerState.hand.includes(cardInstanceId)) {
      throw new Error('Card not found in hand')
    }

    // Move card from hand to sanctuary
    const updatedHand = playerState.hand.filter((id: string) => id !== cardInstanceId)
    const updatedSanctuary = [...(playerState.sanctuary || []), cardInstanceId]

    await update(ref(database, `games/${gameId}/players/${playerId}`), {
      hand: updatedHand,
      sanctuary: updatedSanctuary,
    })

    await update(gameRef, {
      updatedAt: Date.now(),
    })

    console.log(
      `[MultiplayerGame] Player ${playerId} moved card ${cardInstanceId} from hand to sanctuary`
    )
  }

  /**
   * Move a card from sanctuary back to player's hand (expansion mode)
   * Only allowed during the player's own turn
   * @param gameId - Game room ID
   * @param playerId - Player ID
   * @param cardInstanceId - Card instance ID to move
   */
  async moveCardFromSanctuary(
    gameId: string,
    playerId: string,
    cardInstanceId: string
  ): Promise<void> {
    const gameRef = ref(database, `games/${gameId}`)
    const snapshot = await get(gameRef)

    if (!snapshot.exists()) {
      throw new Error('Game not found')
    }

    const game: GameRoom = snapshot.val()

    // Validate it's the player's turn
    const currentPlayerIndex = game.currentPlayerIndex
    const currentPlayerId = game.playerIds[currentPlayerIndex]
    if (currentPlayerId !== playerId) {
      throw new Error('Not your turn - cannot move cards from sanctuary')
    }

    // Get player state from Firebase
    const playerSnapshot = await get(ref(database, `games/${gameId}/players/${playerId}`))
    if (!playerSnapshot.exists()) {
      throw new Error('Player state not found')
    }
    const playerState: PlayerState = playerSnapshot.val()

    // Validate card is in sanctuary
    if (!playerState.sanctuary || !playerState.sanctuary.includes(cardInstanceId)) {
      throw new Error('Card not found in sanctuary')
    }

    // Move card from sanctuary to hand
    const updatedSanctuary = playerState.sanctuary.filter((id: string) => id !== cardInstanceId)
    const updatedHand = [...playerState.hand, cardInstanceId]

    await update(ref(database, `games/${gameId}/players/${playerId}`), {
      hand: updatedHand,
      sanctuary: updatedSanctuary,
    })

    await update(gameRef, {
      updatedAt: Date.now(),
    })

    console.log(
      `[MultiplayerGame] Player ${playerId} moved card ${cardInstanceId} from sanctuary to hand`
    )
  }

  /**
   * Execute Pied Piper's Pipe artifact effect
   * Player chooses: draw 1 card from deck OR recall all sanctuary cards
   */
  async executePiedPiperPipe(
    gameId: string,
    playerId: string,
    choice: 'draw' | 'recall'
  ): Promise<void> {
    const gameRef = ref(database, `games/${gameId}`)
    const gameSnapshot = await get(gameRef)

    if (!gameSnapshot.exists()) {
      throw new Error('Game not found')
    }

    const game: GameRoom = gameSnapshot.val()

    // Verify this player is the active player for Pied Piper's Pipe
    if (game.artifactSelectionPhase?.piedPiperPipe?.activePlayerId !== playerId) {
      throw new Error('You are not the active player for Pied Piper\'s Pipe')
    }

    // Get player state
    const playerSnapshot = await get(ref(database, `games/${gameId}/players/${playerId}`))
    if (!playerSnapshot.exists()) {
      throw new Error('Player not found')
    }

    const player: PlayerState = playerSnapshot.val()

    console.log(`[MultiplayerGame] executePiedPiperPipe: ${playerId} chose ${choice}`)

    if (choice === 'draw') {
      // Draw 1 card from deck to hand
      if (!game.deckIds || game.deckIds.length === 0) {
        throw new Error('Deck is empty, cannot draw card')
      }

      const drawnCardId = game.deckIds[0]
      const updatedDeck = game.deckIds.slice(1)
      const updatedHand = [...(player.hand || []), drawnCardId]

      // Update card location to HAND
      await update(ref(database, `games/${gameId}/cards/${drawnCardId}`), {
        location: CardLocation.HAND,
        ownerId: playerId,
      })

      // Update player's hand
      await update(ref(database, `games/${gameId}/players/${playerId}`), {
        hand: updatedHand,
      })

      // Update game deck
      await update(gameRef, {
        deckIds: updatedDeck,
      })

      console.log(`[MultiplayerGame] ${playerId} drew card ${drawnCardId} from deck`)
    } else {
      // Recall all sanctuary cards to hand
      const sanctuaryCards = player.sanctuary || []

      if (sanctuaryCards.length === 0) {
        console.log(`[MultiplayerGame] ${playerId} has no sanctuary cards to recall`)
      } else {
        const updatedHand = [...(player.hand || []), ...sanctuaryCards]

        // Update all sanctuary cards' location to HAND
        const cardUpdates: Record<string, any> = {}
        sanctuaryCards.forEach((cardId: string) => {
          cardUpdates[`cards/${cardId}/location`] = CardLocation.HAND
          cardUpdates[`cards/${cardId}/ownerId`] = playerId
        })

        // Update player's hand and clear sanctuary
        await update(ref(database, `games/${gameId}`), {
          ...cardUpdates,
          [`players/${playerId}/hand`]: updatedHand,
          [`players/${playerId}/sanctuary`]: [],
        })

        console.log(`[MultiplayerGame] ${playerId} recalled ${sanctuaryCards.length} cards from sanctuary`)
      }
    }

    // Clear Pied Piper's Pipe state and move to next player
    await update(gameRef, {
      'artifactSelectionPhase/piedPiperPipe': null,
      updatedAt: Date.now(),
    })

    console.log(`[MultiplayerGame] Pied Piper's Pipe effect applied, now calling advanceArtifactSelection`)

    // Move to next player in artifact selection or complete the phase
    await this.advanceArtifactSelection(gameId, game)

    console.log(`[MultiplayerGame] advanceArtifactSelection completed`)

    console.log(`[MultiplayerGame] Pied Piper's Pipe effect completed for ${playerId}`)
  }

  /**
   * Execute Philosopher's Stone artifact effect
   * Player can: recall 1 from sanctuary to hand AND/OR discard 1 from sanctuary for 1 purple stone
   */
  async executePhilosopherStone(
    gameId: string,
    playerId: string,
    recallCardId?: string,
    discardCardId?: string
  ): Promise<void> {
    if (!recallCardId && !discardCardId) {
      throw new Error('Must select at least one action (recall or discard)')
    }

    const gameRef = ref(database, `games/${gameId}`)
    const gameSnapshot = await get(gameRef)

    if (!gameSnapshot.exists()) {
      throw new Error('Game not found')
    }

    const game: GameRoom = gameSnapshot.val()

    // Verify this player is the active player for Philosopher's Stone
    if (game.artifactSelectionPhase?.philosopherStone?.activePlayerId !== playerId) {
      throw new Error('You are not the active player for Philosopher\'s Stone')
    }

    // Get player state
    const playerSnapshot = await get(ref(database, `games/${gameId}/players/${playerId}`))
    if (!playerSnapshot.exists()) {
      throw new Error('Player not found')
    }

    const player: PlayerState = playerSnapshot.val()
    const sanctuary = player.sanctuary || []

    console.log(`[MultiplayerGame] executePhilosopherStone: ${playerId} recall=${recallCardId} discard=${discardCardId}`)

    const updates: Record<string, any> = {}

    // Execute recall action if provided
    if (recallCardId) {
      if (!sanctuary.includes(recallCardId)) {
        throw new Error('Recall card not found in sanctuary')
      }

      // Move card from sanctuary to hand
      const updatedSanctuary = sanctuary.filter((id: string) => id !== recallCardId)
      const updatedHand = [...(player.hand || []), recallCardId]

      updates[`players/${playerId}/sanctuary`] = updatedSanctuary
      updates[`players/${playerId}/hand`] = updatedHand
      updates[`cards/${recallCardId}/location`] = CardLocation.HAND
      updates[`cards/${recallCardId}/ownerId`] = playerId

      console.log(`[MultiplayerGame] ${playerId} recalled card ${recallCardId} from sanctuary`)
    }

    // Execute discard action for 1 purple stone if provided
    if (discardCardId) {
      if (!sanctuary.includes(discardCardId)) {
        throw new Error('Discard card not found in sanctuary')
      }

      // If we already removed this card in recall action, throw error
      if (recallCardId === discardCardId) {
        throw new Error('Cannot recall and discard the same card')
      }

      // Add 1 six-point stone
      const updatedStones = {
        ...player.stones,
        [StoneType.SIX]: (player.stones[StoneType.SIX] || 0) + 1,
      }

      // Move card from sanctuary to discard pile
      const currentSanctuary = updates[`players/${playerId}/sanctuary`] || sanctuary
      const updatedSanctuary = currentSanctuary.filter((id: string) => id !== discardCardId)
      const updatedDiscardPile = [...(game.discardIds || []), discardCardId]

      updates[`players/${playerId}/sanctuary`] = updatedSanctuary
      updates[`players/${playerId}/stones`] = updatedStones
      updates[`discardIds`] = updatedDiscardPile
      updates[`cards/${discardCardId}/location`] = CardLocation.DISCARD
      updates[`cards/${discardCardId}/ownerId`] = null

      console.log(`[MultiplayerGame] ${playerId} discarded card ${discardCardId} from sanctuary for 1 six-point stone`)
    }

    // Clear Philosopher's Stone state
    updates['artifactSelectionPhase/philosopherStone'] = null
    updates['updatedAt'] = Date.now()

    await update(ref(database, `games/${gameId}`), updates)

    // Move to next player in artifact selection or complete the phase
    await this.advanceArtifactSelection(gameId, game)

    console.log(`[MultiplayerGame] Philosopher's Stone effect completed for ${playerId}`)
  }

  /**
   * Helper method to advance artifact selection to next player or complete the phase
   */
  private async advanceArtifactSelection(gameId: string, game: GameRoom): Promise<void> {
    const gameRef = ref(database, `games/${gameId}`)

    // Calculate next player index
    const playerCount = game.playerIds.length
    const startingPlayerIndex = game.artifactSelectionPhase!.startingPlayerIndex

    // Get the selection order
    const selectionOrder: number[] = []
    for (let i = 0; i < playerCount; i++) {
      selectionOrder.push((startingPlayerIndex + i) % playerCount)
    }

    const currentPlayerIndex = game.currentPlayerIndex
    const currentPositionInOrder = selectionOrder.indexOf(currentPlayerIndex)
    const isLastPlayer = currentPositionInOrder === selectionOrder.length - 1

    console.log(`[MultiplayerGame] advanceArtifactSelection DEBUG:`, {
      playerCount,
      startingPlayerIndex,
      selectionOrder,
      currentPlayerIndex,
      currentPositionInOrder,
      isLastPlayer,
    })

    if (isLastPlayer) {
      // All players have confirmed - artifact selection complete
      await update(gameRef, {
        'artifactSelectionPhase/isComplete': true,
        updatedAt: Date.now(),
      })
      console.log('[MultiplayerGame] Artifact selection phase completed')
    } else {
      // Move to next player
      const nextPositionInOrder = currentPositionInOrder + 1
      const nextPlayerIndex = selectionOrder[nextPositionInOrder]

      console.log(`[MultiplayerGame] Moving to next player: from index ${currentPlayerIndex} to ${nextPlayerIndex}`)

      await update(gameRef, {
        currentPlayerIndex: nextPlayerIndex,
        updatedAt: Date.now(),
      })

      console.log(`[MultiplayerGame] Firebase update completed: currentPlayerIndex = ${nextPlayerIndex}`)
    }
  }

  /**
   * Use an ACTION type artifact during the action phase
   * @param gameId - Game room ID
   * @param playerId - Player using the artifact
   * @param artifactId - Artifact ID to execute
   * @param optionId - Optional option ID for artifacts with multiple choices
   * @param selectedPayment - Optional payment for artifacts requiring stone payment
   * @param selectedCards - Optional card IDs for effects requiring card selection
   * @param selectedStones - Optional stone configuration for stone-based effects
   * @version 1.0.0
   */
  async useArtifact(
    gameId: string,
    playerId: string,
    artifactId: string,
    optionId?: string,
    selectedPayment?: Partial<StonePool>,
    selectedCards?: string[],
    selectedStones?: Partial<StonePool>
  ): Promise<{ success: boolean; message: string; requiresInput?: boolean; inputType?: string; options?: any[]; stonePaymentOptions?: any[]; paymentAmount?: number }> {
    console.log('[MultiplayerGame] v4.15.0 useArtifact:', {
      artifactId,
      playerId,
      optionId,
      hasPayment: !!selectedPayment,
      hasCards: !!selectedCards,
      hasStones: !!selectedStones,
    })

    const gameRef = ref(database, `games/${gameId}`)
    const snapshot = await get(gameRef)

    if (!snapshot.exists()) {
      return { success: false, message: 'Game not found' }
    }

    const game: GameRoom = snapshot.val()

    // Get player data
    const playerRef = ref(database, `games/${gameId}/players/${playerId}`)
    const playerSnapshot = await get(playerRef)

    if (!playerSnapshot.exists()) {
      return { success: false, message: 'Player not found' }
    }

    const player: PlayerState = playerSnapshot.val()

    // Validate artifact was selected by player this round
    const currentRound = game.currentRound
    const playerArtifactThisRound = game.artifactSelections?.[playerId]?.[currentRound]

    if (playerArtifactThisRound !== artifactId) {
      return { success: false, message: '你沒有選擇此神器' }
    }

    // Check if artifact has already been used this round
    if (player.artifactUsedThisRound) {
      return { success: false, message: '此神器本回合已使用' }
    }

    // Execute based on artifact ID
    const artifactProcessor = await import('./artifact-processor')

    switch (artifactId) {
      case 'incense_burner':
        return await artifactProcessor.executeIncenseBurner(
          gameId,
          playerId,
          optionId,
          selectedPayment,
          selectedCards
        )

      case 'monkey_king_staff':
        return await artifactProcessor.executeMonkeyKingStaff(gameId, playerId, selectedCards)

      case 'book_of_thoth':
        return await artifactProcessor.executeBookOfThoth(gameId, playerId, selectedStones)

      default:
        return { success: false, message: `神器 ${artifactId} 效果尚未實作` }
    }
  }

  /**
   * Add action log entry
   * @param gameId Game ID
   * @param playerId Player who performed the action
   * @param playerName Player's display name
   * @param action Action type
   * @param cardName Optional card name
   * @param details Optional details
   */
  async addActionLog(
    gameId: string,
    playerId: string,
    playerName: string,
    action: string,
    cardName?: string,
    details?: string
  ): Promise<void> {
    console.log(`[MultiplayerGame] Adding action log: ${playerName} ${action} ${cardName || ''}`)

    const gameRef = ref(database, `games/${gameId}`)
    const logRef = ref(database, `games/${gameId}/actionLog`)
    const snapshot = await get(gameRef)

    if (!snapshot.exists()) {
      throw new Error('Game not found')
    }

    const gameData = snapshot.val() as GameRoom & { players?: Record<string, PlayerState> }
    const currentRound = gameData.currentRound || 1
    const storedName = gameData.players?.[playerId]?.name
    if (typeof storedName !== 'string') {
      throw new Error('Player not in game')
    }

    // 紀錄上的名稱一律取房間裡的玩家名稱，不採用呼叫端傳入的 playerName
    const newLog: ActionLogEntry = {
      id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      timestamp: Date.now(),
      round: currentRound,
      playerId,
      playerName: storedName,
      action,
    }

    // Only add optional fields if they have values (Firebase doesn't accept undefined)
    if (cardName !== undefined) {
      newLog.cardName = cardName
    }
    if (details !== undefined) {
      newLog.details = details
    }

    // 規則不允許改寫既有紀錄；用交易避免兩位玩家同時新增時寫到同一格
    await runTransaction(logRef, (logs: ActionLogEntry[] | null) => [...(logs ?? []), newLog])
    await update(gameRef, { updatedAt: Date.now() })

    console.log(`[MultiplayerGame] Action log added successfully`)
  }

  /**
   * Trigger lightning effect (synchronized across all players)
   * @param gameId Game ID
   * @param cardName Card name (English)
   * @param cardNameTw Card name (Traditional Chinese)
   * @param scoreChange Score change amount
   * @param reason Effect description
   * @param showScoreModal Whether to show score modal
   * @param imageUrl Card image URL
   */
  async triggerLightningEffect(
    gameId: string,
    cardName: string,
    cardNameTw: string,
    scoreChange: number,
    reason: string,
    showScoreModal: boolean = true,
    imageUrl?: string
  ): Promise<void> {
    console.log(`[MultiplayerGame] Triggering lightning effect: ${cardNameTw} (+${scoreChange})`)

    const gameRef = ref(database, `games/${gameId}`)

    await update(gameRef, {
      lightningEffect: {
        isActive: true,
        cardName,
        cardNameTw,
        scoreChange,
        reason,
        showScoreModal,
        imageUrl,
        timestamp: Date.now(),
      },
      updatedAt: Date.now(),
    })

    console.log(`[MultiplayerGame] Lightning effect triggered successfully`)
  }

  /**
   * Clear lightning effect
   * @param gameId Game ID
   */
  async clearLightningEffect(gameId: string): Promise<void> {
    console.log(`[MultiplayerGame] Clearing lightning effect`)

    const gameRef = ref(database, `games/${gameId}`)

    await update(gameRef, {
      lightningEffect: null,
      updatedAt: Date.now(),
    })

    console.log(`[MultiplayerGame] Lightning effect cleared successfully`)
  }

  /** 計分特效播完後清除。 */
  async clearScoreGainEffect(gameId: string): Promise<void> {
    await update(ref(database, `games/${gameId}`), { scoreGainEffect: null, updatedAt: Date.now() })
  }
}

export const multiplayerGameService = new MultiplayerGameService()
