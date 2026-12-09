/**
 * 再來一局：遊戲結束後第一位按下的玩家開新房（同人數、同模式），之後按下的玩家加入同一個新房。
 */
import { describe, expect, it } from 'vitest'
import { arrange, readGame, startRoom } from './helpers'
import { callAs } from './harness'

const rematch = (id: string, gameId: string) => callAs(id)({ method: 'requestRematch', args: [gameId, id, 'x'] })

describe('再來一局', () => {
  it('RM-1 遊戲還沒結束不能再來一局', async () => {
    const gameId = await startRoom(2)
    await expect(rematch('p0', gameId)).rejects.toThrow('遊戲還沒結束')
    expect((await readGame(gameId)).rematch).toBeUndefined()
  })

  it('RM-2 第一位開新房並記在原房間，其他人加入同一房，重按不會重複加入', async () => {
    const gameId = await startRoom(3, true)
    await arrange(gameId, { status: 'ENDED' })

    const first = (await rematch('p1', gameId)) as string
    const old = await readGame(gameId)
    expect(old.rematch?.gameId).toBe(first)

    expect(await rematch('p0', gameId)).toBe(first)
    expect(await rematch('p0', gameId)).toBe(first)

    const next = await readGame(first)
    expect(next.status).toBe('WAITING')
    expect(next.hostId).toBe('p1')
    expect(next.playerIds).toEqual(['p1', 'p0'])
    expect(next.maxPlayers).toBe(3)
    expect(next.isExpansionMode).toBe(true)
    expect(next.players.p1.name).toBe('P1')
  })

  it('RM-3 外人不能從別人的房間再來一局', async () => {
    const gameId = await startRoom(2)
    await arrange(gameId, { status: 'ENDED' })
    await expect(rematch('outsider', gameId)).rejects.toThrow('不是這個房間的玩家')
  })
})
