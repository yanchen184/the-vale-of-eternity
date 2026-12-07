/**
 * 伺服器權威模式下，規則模式擋不住的竄改（tests/emulator/tamper.test.ts 的 KNOWN-*）都被拒絕；
 * 經 `gameAction` 寫的行動紀錄只能記自己、名稱取自房間。
 */
import { describe, expect, it } from 'vitest'
import { ref, set, update } from 'firebase/database'
import { actAs, database } from '../firebase'
import { multiplayerGameService as service, type ActionLogEntry } from '@/services/multiplayer-game'
import { finishHunting, readGame, readPlayer, startRoom } from '../helpers'
import { callerFor } from './callers'

const DENIED = /permission/i

async function loggedRoom(): Promise<string> {
  const gameId = await startRoom(2)
  await finishHunting(gameId)
  await service.addActionLog(gameId, 'p0', 'P0', 'sell', '火龍', '獲得 3 元')
  await service.addActionLog(gameId, 'p1', 'P1', 'move_to_hand', '水精', '上手')
  return gameId
}

const logOf = async (gameId: string): Promise<ActionLogEntry[]> => (await readGame(gameId)).actionLog ?? []

describe('伺服器模式：用戶端直接竄改', () => {
  it('TAMP-S1 成員不能刪除、截短或改寫行動紀錄，也不能寫 actionLogs', async () => {
    const gameId = await loggedRoom()
    for (const uid of ['p0', 'p1']) {
      actAs(uid)
      await expect(set(ref(database, `games/${gameId}/actionLog`), null)).rejects.toThrow(DENIED)
      await expect(set(ref(database, `games/${gameId}/actionLog/0`), null)).rejects.toThrow(DENIED)
      await expect(set(ref(database, `games/${gameId}/actionLog/1/playerName`), 'P0')).rejects.toThrow(DENIED)
      await expect(set(ref(database, `games/${gameId}/actionLogs/x`), { playerName: '管理員' })).rejects.toThrow(DENIED)
    }
    actAs('p0')
    expect((await logOf(gameId)).map(e => e.playerName)).toEqual(['P0', 'P1'])
  })

  it('TAMP-S2 規則模式的 KNOWN-1 至 4 在伺服器模式都被拒', async () => {
    const gameId = await loggedRoom()
    actAs('p1')
    await expect(set(ref(database, `games/${gameId}/players/p1/score`), 99)).rejects.toThrow(DENIED)
    actAs('p0')
    await expect(update(ref(database, `games/${gameId}`), { 'players/p1/score': 0 })).rejects.toThrow(DENIED)
    await expect(update(ref(database, `games/${gameId}`), { status: 'ENDED' })).rejects.toThrow(DENIED)
    await expect(update(ref(database, `games/${gameId}`), { lightningEffect: { isActive: true, scoreChange: 99 } })).rejects.toThrow(DENIED)
    const game = await readGame(gameId)
    expect(game.status).toBe('ACTION')
    expect(game.lightningEffect?.scoreChange).not.toBe(99)
    expect((await readPlayer(gameId, 'p1')).score).not.toBe(99)
  })
})

describe('伺服器模式：gameAction 寫行動紀錄', () => {
  it('TAMP-S3 不能用別人的 playerId 記錄；自己記錄時傳入別人的名稱，存的仍是自己的名稱', async () => {
    const gameId = await loggedRoom()
    await expect(callerFor('p1')({ method: 'addActionLog', args: [gameId, 'p0', 'P0', 'sell'] }))
      .rejects.toMatchObject({ code: 'functions/permission-denied' })
    await callerFor('p1')({ method: 'addActionLog', args: [gameId, 'p1', 'P0', 'sell', '火龍'] })
    const log = await logOf(gameId)
    expect(log).toHaveLength(3)
    expect(log[2]).toMatchObject({ playerId: 'p1', playerName: 'P1' })
  })
})
