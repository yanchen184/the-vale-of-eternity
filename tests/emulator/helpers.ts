import { get, onValue, ref, update } from 'firebase/database'
import { database } from '@/lib/firebase'
import { multiplayerGameService as service, type GameRoom } from '@/services/multiplayer-game'

const gameRef = (gameId: string) => ref(database, `games/${gameId}`)

export const readGame = async (gameId: string): Promise<GameRoom> =>
  (await get(gameRef(gameId))).val() as GameRoom

/** 直接寫入測試起始狀態，路徑相對於 `games/<gameId>`。 */
export const arrange = (gameId: string, values: Record<string, unknown>): Promise<void> =>
  update(gameRef(gameId), values)

/** 建立並開始一局；玩家依座位為 p0、p1…，並比照遊戲頁面持續訂閱房間。 */
export async function startRoom(playerCount: number, expansion = false): Promise<string> {
  const { gameId, roomCode } = await service.createRoom('p0', 'P0', Math.max(playerCount, 2), expansion)
  for (let seat = 1; seat < playerCount; seat++) {
    await service.joinRoom(roomCode, `p${seat}`, `P${seat}`)
  }
  if (playerCount === 1) await arrange(gameId, { isSinglePlayer: true })
  onValue(gameRef(gameId), () => undefined)
  await service.startGame(gameId, 'p0')
  return gameId
}

/** 依伺服器指定的輪次選完本回合的牌，回傳每次確認的「玩家×張數」。 */
export async function finishHunting(gameId: string): Promise<string[]> {
  const picks: string[] = []
  let game = await readGame(gameId)
  while (game.status === 'HUNTING') {
    const playerId = game.playerIds[game.huntingPhase!.currentPlayerIndex]
    const cards = (game as unknown as { cards: Record<string, { confirmedBy?: string }> }).cards
    const free = game.marketIds.filter(id => !cards[id].confirmedBy)
    await service.toggleCardSelection(gameId, playerId, free[0])
    let count = 1
    try {
      await service.confirmCardSelection(gameId, playerId)
    } catch {
      await service.toggleCardSelection(gameId, playerId, free[1])
      await service.confirmCardSelection(gameId, playerId)
      count = 2
    }
    picks.push(`${playerId}×${count}`)
    game = await readGame(gameId)
  }
  return picks
}

/** 找出某張牌（例如 F002）在這一局的 instanceId。 */
export async function instanceOf(gameId: string, cardId: string): Promise<string> {
  const { cards } = (await readGame(gameId)) as unknown as { cards: Record<string, unknown> }
  return Object.keys(cards).find(id => id.startsWith(`${cardId}-`))!
}

export interface PlayerSnapshot {
  hand?: string[]
  field?: string[]
  currentDrawnCards?: string[]
  score: number
  stones: Record<string, number>
}

export const readPlayer = async (gameId: string, playerId: string): Promise<PlayerSnapshot> =>
  (await get(ref(database, `games/${gameId}/players/${playerId}`))).val() as PlayerSnapshot
