/**
 * 行動紀錄只能經遊戲動作 addActionLog 寫入：只能記自己，名稱取自大廳帳號。
 * 用戶端沒有直接寫入資料的管道（RemoteConnection 的 backend 拒絕 set、update、transaction）。
 */
import { describe, expect, it } from 'vitest'
import { multiplayerGameService as service, type ActionLogEntry } from './service'
import { finishHunting, readGame, startRoom } from './helpers'
import { callAs } from './harness'

async function loggedRoom(): Promise<string> {
  const gameId = await startRoom(2)
  await finishHunting(gameId)
  await service.addActionLog(gameId, 'p0', 'P0', 'sell', '火龍', '獲得 3 元')
  await service.addActionLog(gameId, 'p1', 'P1', 'move_to_hand', '水精', '上手')
  return gameId
}

const logOf = async (gameId: string): Promise<ActionLogEntry[]> => (await readGame(gameId)).actionLog ?? []

describe('行動紀錄', () => {
  it('LOG-1 不能用別人的 playerId 記錄；自己記錄時傳入別人的名稱，存的仍是自己的名稱', async () => {
    const gameId = await loggedRoom()
    await expect(callAs('p1')({ method: 'addActionLog', args: [gameId, 'p0', 'P0', 'sell'] })).rejects.toThrow('只能以自己的身分行動')
    await callAs('p1')({ method: 'addActionLog', args: [gameId, 'p1', 'P0', 'sell', '火龍'] })
    const log = await logOf(gameId)
    expect(log).toHaveLength(3)
    expect(log.map(e => e.playerName)).toEqual(['P0', 'P1', 'P1'])
    expect(log[2]).toMatchObject({ playerId: 'p1', playerName: 'P1' })
  })

  it('LOG-2 外人不能對房間寫紀錄', async () => {
    const gameId = await loggedRoom()
    await expect(callAs('outsider')({ method: 'addActionLog', args: [gameId, 'outsider', 'X', 'sell'] })).rejects.toThrow('不是這個房間的玩家')
    expect(await logOf(gameId)).toHaveLength(2)
  })
})
