/**
 * 兩個大廳帳號從建房打到遊戲結束：行動紀錄全用大廳 uid 與大廳暱稱，結束後成員改不了結果。
 * 規則模式與伺服器模式（vitest.server.config.ts）都跑這支。
 */
import { describe, expect, it } from 'vitest'
import { onValue, ref, set, update } from 'firebase/database'
import { actAs, database, registerLobbyPlayer } from './firebase'
import { multiplayerGameService as service, type GameRoom } from '@/services/multiplayer-game'
import { finishHunting, readGame, readPlayer } from './helpers'
import { countCards, playAction, playResolution, TOTAL_CARDS } from './autoplay'

const DENIED = /permission/i
const LOBBY = { 'lobby-ming': '阿明', 'lobby-mei': '小美' } as const
const [HOST, GUEST] = Object.keys(LOBBY) as (keyof typeof LOBBY)[]

for (const [uid, name] of Object.entries(LOBBY)) registerLobbyPlayer(uid, name)

async function startLobbyRoom(): Promise<string> {
  const { gameId, roomCode } = await service.createRoom(HOST, LOBBY[HOST], 2)
  await service.joinRoom(roomCode, GUEST, LOBBY[GUEST])
  for (const uid of [HOST, GUEST]) {
    actAs(uid)
    onValue(ref(database, `games/${gameId}`), () => undefined)
  }
  await service.startGame(gameId, HOST)
  return gameId
}

describe('大廳帳號完整對局', () => {
  it('LOBBY-FULL-1 兩個大廳帳號打完一局，紀錄只記大廳身分，結束後改不了結果', async () => {
    const gameId = await startLobbyRoom()
    let game: GameRoom = await readGame(gameId)
    let rounds = 0

    while (game.status !== 'ENDED') {
      expect(game.status).toBe('HUNTING')
      const round = game.currentRound
      await finishHunting(gameId)
      game = await readGame(gameId)
      while (game.status === 'ACTION') {
        await playAction(gameId, game.playerIds[game.currentPlayerIndex], round)
        game = await readGame(gameId)
      }
      await playResolution(gameId)
      game = await readGame(gameId)
      expect(await countCards(gameId)).toBe(TOTAL_CARDS)
      rounds++
      expect(rounds).toBeLessThanOrEqual(10)
    }

    expect(game.playerIds).toEqual([HOST, GUEST])
    expect(game.endedAt).toEqual(expect.any(Number))
    for (const uid of [HOST, GUEST]) expect((await readPlayer(gameId, uid)).name).toBe(LOBBY[uid])

    const log = game.actionLog ?? []
    expect(log.length).toBeGreaterThan(0)
    for (const entry of log) {
      expect(entry.playerId in LOBBY).toBe(true)
      expect(entry.playerName).toBe(LOBBY[entry.playerId as keyof typeof LOBBY])
    }
    expect(new Set(log.map(e => e.playerId))).toEqual(new Set([HOST, GUEST]))

    const finalScores = { [HOST]: (await readPlayer(gameId, HOST)).score, [GUEST]: (await readPlayer(gameId, GUEST)).score }
    for (const uid of [HOST, GUEST]) {
      const other = uid === HOST ? GUEST : HOST
      actAs(uid)
      await expect(set(ref(database, `games/${gameId}/players/${uid}/score`), 999)).rejects.toThrow(DENIED)
      await expect(update(ref(database, `games/${gameId}`), { [`players/${other}/score`]: 0 })).rejects.toThrow(DENIED)
      await expect(update(ref(database, `games/${gameId}`), { status: 'WAITING' })).rejects.toThrow(DENIED)
      await expect(set(ref(database, `games/${gameId}/players/${uid}/name`), '冠軍')).rejects.toThrow(DENIED)
      await expect(set(ref(database, `games/${gameId}/actionLog/0/playerName`), '管理員')).rejects.toThrow(DENIED)
      await expect(set(ref(database, `games/${gameId}/actionLog`), null)).rejects.toThrow(DENIED)
    }

    const after = await readGame(gameId)
    expect(after.status).toBe('ENDED')
    expect(after.actionLog).toEqual(log)
    for (const uid of [HOST, GUEST]) expect((await readPlayer(gameId, uid)).score).toBe(finalScores[uid])
  })
})
