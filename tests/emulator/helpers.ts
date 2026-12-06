import { isDeepStrictEqual } from 'node:util'
import { get, onValue, ref, update } from 'firebase/database'
import { actAs, adminDatabase, database } from './firebase'
import { multiplayerGameService as service, type GameRoom } from '@/services/multiplayer-game'
import { getBaseCardById } from '@/data/cards'
import { excessStones, stoneLimit } from '@/lib/card-rules'
import { StoneType, type CardTemplate } from '@/types/cards'

const gameRef = (gameId: string) => ref(adminDatabase, `games/${gameId}`)

export const readGame = async (gameId: string): Promise<GameRoom> =>
  (await get(gameRef(gameId))).val() as GameRoom

/**
 * 直接寫入測試起始狀態，路徑相對於 `games/<gameId>`。
 * 寫入走 admin 連線；等目前身分的連線讀到與伺服器相同的值才返回，之後以該身分讀取不會拿到舊快取。
 */
export async function arrange(gameId: string, values: Record<string, unknown>): Promise<void> {
  await update(gameRef(gameId), values)
  const reader = database
  await Promise.all(Object.keys(values).map(async path => {
    const stored = (await get(ref(adminDatabase, `games/${gameId}/${path}`))).val()
    await observed(ref(reader, `games/${gameId}/${path}`), stored)
  }))
}

function observed(target: ReturnType<typeof ref>, expected: unknown): Promise<void> {
  return new Promise(resolve => {
    let done = false
    const finish = () => {
      if (done) return
      done = true
      queueMicrotask(() => stop())
      resolve()
    }
    const stop = onValue(target, snapshot => isDeepStrictEqual(snapshot.val(), expected) && finish(), finish)
  })
}

/** 建立並開始一局；玩家依座位為 p0、p1…，每位玩家都比照遊戲頁面持續訂閱房間。 */
export async function startRoom(playerCount: number, expansion = false): Promise<string> {
  const { gameId, roomCode } = await service.createRoom('p0', 'P0', Math.max(playerCount, 2), expansion)
  for (let seat = 1; seat < playerCount; seat++) {
    await service.joinRoom(roomCode, `p${seat}`, `P${seat}`)
  }
  if (playerCount === 1) await arrange(gameId, { isSinglePlayer: true })
  for (let seat = 0; seat < playerCount; seat++) {
    actAs(`p${seat}`)
    onValue(ref(database, `games/${gameId}`), () => undefined)
  }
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
  (await get(ref(adminDatabase, `games/${gameId}/players/${playerId}`))).val() as PlayerSnapshot

const DISCARD_ORDER: StoneType[] = [
  StoneType.ONE,
  StoneType.THREE,
  StoneType.SIX,
  ...Object.values(StoneType).filter(t => ![StoneType.ONE, StoneType.THREE, StoneType.SIX].includes(t)),
]

/** 場上牌的牌面資料 */
export async function fieldTemplates(gameId: string, field: readonly string[]): Promise<CardTemplate[]> {
  const { cards } = (await readGame(gameId)) as unknown as { cards: Record<string, { cardId: string }> }
  return field.map(id => getBaseCardById(cards[id].cardId)!)
}

/** 超過石頭上限時，依 ONE、THREE、SIX、屬性石的順序丟回銀行，回傳丟掉的顆數。 */
export async function discardExcessStones(gameId: string, playerId: string): Promise<number> {
  const player = await readPlayer(gameId, playerId)
  const excess = excessStones(player.stones, stoneLimit(await fieldTemplates(gameId, player.field ?? [])))
  const stones = { ...player.stones }
  let left = excess
  for (const type of DISCARD_ORDER) {
    while (left > 0 && (stones[type] ?? 0) > 0) {
      await service.returnCoinToBank(gameId, playerId, type)
      stones[type] -= 1
      left--
    }
  }
  return excess
}
