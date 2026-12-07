/**
 * 對局伺服器（worker/game-server.ts）的授權：用戶端只能送白名單內的動作，
 * 只能以自己的大廳帳號行動，只能讀自己所在房間。
 */
import { describe, expect, it } from 'vitest'
import { GameServerError } from '../../worker/game-server'
import { multiplayerGameService as service } from './service'
import { arrange, finishHunting, instanceOf, readGame, readPlayer, startRoom } from './helpers'
import { accountOf, adminDatabase, callAs, readAs, server } from './harness'
import { get, ref } from '@/lib/db'

async function actionRoom(): Promise<string> {
  const gameId = await startRoom(2)
  await finishHunting(gameId)
  return gameId
}

async function resolutionRoom(): Promise<{ gameId: string; card: string }> {
  const gameId = await actionRoom()
  const card = await instanceOf(gameId, 'F006')
  const other = await instanceOf(gameId, 'E001')
  await arrange(gameId, { 'players/p0/field': [card], 'players/p1/field': [other] })
  await service.passTurn(gameId, 'p0')
  await service.passTurn(gameId, 'p1')
  return { gameId, card }
}

describe('讀取權限', () => {
  it('SRV-1 房間成員讀得到自己的房間', async () => {
    const gameId = await actionRoom()
    expect(readAs('p0', `games/${gameId}/status`)).toBe('ACTION')
    expect(readAs('p1', `games/${gameId}/players/p0/score`)).toEqual(expect.any(Number))
  })

  it('SRV-2 外人讀不到房間；房號索引與根節點誰都讀不到；路徑格式錯誤被拒', async () => {
    const gameId = await startRoom(2)
    const { roomCode } = await readGame(gameId)
    expect(() => readAs('outsider', `games/${gameId}/players`)).toThrow('沒有讀取權限')
    expect(() => readAs('outsider', `games/${gameId}`)).toThrow('沒有讀取權限')
    expect(() => readAs('p0', `roomCodes/${roomCode}`)).toThrow('沒有讀取權限')
    expect(() => readAs('p0', 'games')).toThrow('沒有讀取權限')
    expect(() => readAs('p0', `games/${gameId}/../roomCodes`)).toThrow('路徑格式錯誤')
    expect(() => server.read(accountOf('p0'), `games/${gameId}`, { equalTo: 'x' })).toThrow('查詢格式錯誤')
    expect(() => server.read(accountOf('p0'), `games/${gameId}/actionLog`, { limitToLast: 5000 })).toThrow('查詢格式錯誤')
  })
})

describe('遊戲動作的身分與白名單', () => {
  it('SRV-4 以別人的 playerId 行動被拒，狀態不變', async () => {
    const gameId = await actionRoom()
    await expect(callAs('p1')({ method: 'passTurn', args: [gameId, 'p0'] })).rejects.toThrow('只能以自己的身分行動')
    await expect(callAs('p1')({ method: 'createRoom', args: ['p0', 'X', 2] })).rejects.toThrow('只能以自己的身分行動')
    expect((await readGame(gameId)).currentPlayerIndex).toBe(0)
  })

  it('SRV-5 外人不能對房間送動作', async () => {
    const gameId = await actionRoom()
    await arrange(gameId, { lightningEffect: { isActive: true } })
    await expect(callAs('outsider')({ method: 'clearLightningEffect', args: [gameId] })).rejects.toThrow('不是這個房間的玩家')
    await expect(callAs('outsider')({ method: 'passTurn', args: [gameId, 'outsider'] })).rejects.toThrow('不是這個房間的玩家')
    expect((await readGame(gameId)).lightningEffect?.isActive).toBe(true)
  })

  it('SRV-6 白名單以外的方法與格式錯誤的參數被拒', async () => {
    const gameId = await actionRoom()
    const call = callAs('p0')
    for (const method of ['endGame', 'updateGameRoom', 'calculateFinalScores', 'adjustPlayerScore', 'togglePlayerFlip', 'constructor', '__proto__', 'toString']) {
      await expect(call({ method: method as 'passTurn', args: [gameId, 'p0'] })).rejects.toThrow('不支援的動作')
    }
    await expect(call({ method: 'passTurn', args: { 0: gameId, 1: 'p0' } as unknown as unknown[] })).rejects.toThrow('參數必須是陣列')
    await expect(call({ method: 'clearScoreGainEffect', args: ['../roomCodes'] })).rejects.toThrow('房間代碼格式錯誤')
    expect((await readGame(gameId)).status).toBe('ACTION')
  })

  it('SRV-7 非法行動回傳服務的錯誤訊息：結算階段不能召喚、不是自己的回合不能結束', async () => {
    const { gameId } = await resolutionRoom()
    await arrange(gameId, { 'resolutionState/pendingCards/p0': null })
    const card = await instanceOf(gameId, 'E003')
    await arrange(gameId, { 'players/p0/hand': [card] })
    await expect(service.tameCard(gameId, 'p0', card)).rejects.toThrow(new GameServerError('只有行動階段可以召喚'))

    const actionGame = await actionRoom()
    await expect(service.passTurn(actionGame, 'p1')).rejects.toBeInstanceOf(GameServerError)
  })

  it('SRV-8 單人房由 createRoom 參數建立，開局只需 1 人', async () => {
    const { gameId } = await service.createRoom('p0', 'P0', 2, false, true)
    expect((await readGame(gameId)).isSinglePlayer).toBe(true)
    await service.startGame(gameId, 'p0')
    expect((await readGame(gameId)).status).toBe('HUNTING')
  })

  it('SRV-12 玩家名稱一律取自大廳帳號，傳入的名稱不採用', async () => {
    const { gameId, roomCode } = await service.createRoom('p0', '冒充者', 2)
    await service.joinRoom(roomCode, 'p1', '管理員')
    expect((await readPlayer(gameId, 'p0')).name).toBe('P0')
    expect((await readPlayer(gameId, 'p1')).name).toBe('P1')
  })

  it('SRV-13 建房時房號不與既有房間重複', async () => {
    const codes = new Set<string>()
    for (let i = 0; i < 30; i++) {
      const { gameId, roomCode } = await service.createRoom('p0', 'P0', 2)
      expect(codes.has(roomCode)).toBe(false)
      codes.add(roomCode)
      expect((await get(ref(adminDatabase, `roomCodes/${roomCode}`))).val()).toBe(gameId)
    }
  })
})

describe('同時送出', () => {
  it('SRV-9 同時按兩次回合結束：只結束一次', async () => {
    const gameId = await actionRoom()
    const results = await Promise.allSettled([service.passTurn(gameId, 'p0'), service.passTurn(gameId, 'p0')])
    expect(results.map(r => r.status).sort()).toEqual(['fulfilled', 'rejected'])
    const game = await readGame(gameId)
    expect([game.status, game.currentPlayerIndex, game.passedPlayerIds]).toEqual(['ACTION', 1, ['p0']])
  })

  it('SRV-10 同一張結算牌同時處理兩次：效果只套用一次', async () => {
    const { gameId, card } = await resolutionRoom()
    const before = await readPlayer(gameId, 'p0')
    const results = await Promise.allSettled([
      service.processResolutionCard(gameId, 'p0', card, true),
      service.processResolutionCard(gameId, 'p0', card, true),
    ])
    expect(results.map(r => r.status).sort()).toEqual(['fulfilled', 'rejected'])
    const after = await readPlayer(gameId, 'p0')
    expect(after.score).toBeGreaterThanOrEqual(before.score)
    expect((await readGame(gameId)).resolutionState?.processedCards?.p0).toEqual([card])
  })

  it('SRV-14 結算時同時按兩次結束結算：只結束一次', async () => {
    const { gameId, card } = await resolutionRoom()
    await service.processResolutionCard(gameId, 'p0', card, true)
    const results = await Promise.allSettled([service.finishResolution(gameId, 'p0'), service.finishResolution(gameId, 'p0')])
    expect(results.map(r => r.status).sort()).toEqual(['fulfilled', 'rejected'])
    const game = await readGame(gameId)
    expect([game.status, game.currentRound, game.playerIds[game.currentPlayerIndex]]).toEqual(['RESOLUTION', 1, 'p1'])
  })

  it('SRV-11 兩人同時搶最後一個座位：只有一人加入', async () => {
    const { gameId, roomCode } = await service.createRoom('p0', 'P0', 2)
    const results = await Promise.allSettled([service.joinRoom(roomCode, 'p1', 'P1'), service.joinRoom(roomCode, 'p2', 'P2')])
    expect(results.map(r => r.status).sort()).toEqual(['fulfilled', 'rejected'])
    const game = await readGame(gameId)
    const seated = (await get(ref(adminDatabase, `games/${gameId}/players`))).val() as Record<string, unknown>
    expect(game.playerIds).toHaveLength(2)
    expect(Object.keys(seated).sort()).toEqual(['p0', game.playerIds[1]].sort())
  })
})
