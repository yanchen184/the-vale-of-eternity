/**
 * database.rules.json 對大廳帳號暱稱的限制：
 * 大廳帳號（token 帶 lobby: true）新建的玩家名稱必須等於 token 的 lobbyName；名稱一經寫入就不能再改。
 */
import { describe, expect, it } from 'vitest'
import { ref, set } from 'firebase/database'
import { actAs, actAsLobby, database } from './firebase'
import { multiplayerGameService as service } from '@/services/multiplayer-game'
import { readGame, readPlayer } from './helpers'

const DENIED = /permission/i

describe('大廳帳號暱稱', () => {
  it('LOBBY-R1 大廳帳號以大廳暱稱建房與加入，名稱照存', async () => {
    actAsLobby('lobby-host', '阿明')
    const { gameId, roomCode } = await service.createRoom('lobby-host', '阿明', 2)
    actAsLobby('lobby-guest', '小美')
    await service.joinRoom(roomCode, 'lobby-guest', '小美')
    expect((await readPlayer(gameId, 'lobby-host')).name).toBe('阿明')
    expect((await readPlayer(gameId, 'lobby-guest')).name).toBe('小美')
  })

  it('LOBBY-R2 大廳帳號用別的名字建房或加入被拒絕', async () => {
    actAsLobby('lobby-fake-host', '阿明')
    await expect(service.createRoom('lobby-fake-host', '管理員', 2)).rejects.toThrow(DENIED)

    actAsLobby('lobby-host2', '阿明')
    const { gameId, roomCode } = await service.createRoom('lobby-host2', '阿明', 2)
    actAsLobby('lobby-fake-guest', '小美')
    await expect(service.joinRoom(roomCode, 'lobby-fake-guest', '阿明')).rejects.toThrow()
    expect((await readGame(gameId)).players?.['lobby-fake-guest']).toBeUndefined()
  })

  it('LOBBY-R3 名稱寫入後不能改：大廳帳號與匿名帳號都一樣', async () => {
    actAsLobby('lobby-host3', '阿明')
    const { gameId, roomCode } = await service.createRoom('lobby-host3', '阿明', 2)
    actAs('anon-guest')
    await service.joinRoom(roomCode, 'anon-guest', '路人')

    actAsLobby('lobby-host3', '阿明')
    await expect(set(ref(database, `games/${gameId}/players/lobby-host3/name`), '改名')).rejects.toThrow(DENIED)
    actAs('anon-guest')
    await expect(set(ref(database, `games/${gameId}/players/anon-guest/name`), '冒名')).rejects.toThrow(DENIED)

    expect((await readPlayer(gameId, 'lobby-host3')).name).toBe('阿明')
    expect((await readPlayer(gameId, 'anon-guest')).name).toBe('路人')
  })

  it('LOBBY-R4 匿名帳號（非大廳）可自取名稱，原有流程不受影響', async () => {
    actAs('anon-host')
    const { gameId } = await service.createRoom('anon-host', '任意名稱', 2)
    expect((await readPlayer(gameId, 'anon-host')).name).toBe('任意名稱')
  })
})
