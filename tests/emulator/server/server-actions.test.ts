/**
 * 伺服器權威模式：用戶端只能讀，寫入一律經 `gameAction`。
 * 規則為 database.rules.server.json，服務方法經 remote-service 以各玩家的 ID token 呼叫。
 */
import { describe, expect, it } from 'vitest'
import { get, ref, set, update } from 'firebase/database'
import { actAs, adminDatabase, database } from '../firebase'
import { multiplayerGameService as service } from '@/services/multiplayer-game'
import { arrange, finishHunting, instanceOf, readGame, readPlayer, startRoom } from '../helpers'
import { callerFor } from './callers'

const DENIED = /permission/i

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

describe('用戶端直接寫入', () => {
  it('SRV-1 房間成員、輪到的玩家都不能直接寫房間與房號索引，但讀得到房間', async () => {
    const gameId = await actionRoom()
    const { roomCode } = await readGame(gameId)
    actAs('p0')
    const db = database
    expect((await get(ref(db, `games/${gameId}/status`))).val()).toBe('ACTION')
    await expect(update(ref(db, `games/${gameId}/players/p0`), { score: 60 })).rejects.toThrow(DENIED)
    await expect(update(ref(db, `games/${gameId}`), { status: 'ENDED' })).rejects.toThrow(DENIED)
    await expect(set(ref(db, `games/${gameId}/lightningEffect`), { isActive: true })).rejects.toThrow(DENIED)
    await expect(set(ref(db, `roomCodes/${roomCode}`), gameId)).rejects.toThrow(DENIED)
    await expect(set(ref(db, 'roomCodes/000000'), gameId)).rejects.toThrow(DENIED)
    await expect(set(ref(db, 'games/forged'), { hostId: 'p0', status: 'WAITING' })).rejects.toThrow(DENIED)
    expect((await readPlayer(gameId, 'p0')).score).not.toBe(60)
  })

  it('SRV-2 外人讀不到房間內容', async () => {
    const gameId = await startRoom(2)
    actAs('outsider')
    await expect(get(ref(database, `games/${gameId}/players`))).rejects.toThrow(DENIED)
    expect((await get(ref(database, `games/${gameId}/status`))).val()).toBe('HUNTING')
    actAs('p0')
  })
})

describe('gameAction 的身分與白名單', () => {
  it('SRV-3 未登入呼叫被拒', async () => {
    const gameId = await actionRoom()
    await expect(callerFor(null)({ method: 'passTurn', args: [gameId, 'p0'] })).rejects.toMatchObject({ code: 'functions/unauthenticated' })
  })

  it('SRV-4 以別人的 playerId 行動被拒，狀態不變', async () => {
    const gameId = await actionRoom()
    await expect(callerFor('p1')({ method: 'passTurn', args: [gameId, 'p0'] })).rejects.toMatchObject({ code: 'functions/permission-denied' })
    await expect(callerFor('p1')({ method: 'createRoom', args: ['p0', 'X', 2] })).rejects.toMatchObject({ code: 'functions/permission-denied' })
    expect((await readGame(gameId)).currentPlayerIndex).toBe(0)
  })

  it('SRV-5 外人不能對房間送沒有 playerId 的動作', async () => {
    const gameId = await actionRoom()
    await arrange(gameId, { lightningEffect: { isActive: true } })
    await expect(callerFor('outsider')({ method: 'clearLightningEffect', args: [gameId] })).rejects.toMatchObject({ code: 'functions/permission-denied' })
    expect((await readGame(gameId)).lightningEffect?.isActive).toBe(true)
  })

  it('SRV-6 白名單以外的方法與格式錯誤的參數被拒', async () => {
    const gameId = await actionRoom()
    const call = callerFor('p0')
    for (const method of ['endGame', 'updateGameRoom', 'calculateFinalScores', 'adjustPlayerScore', 'togglePlayerFlip', 'constructor', '__proto__', 'toString']) {
      await expect(call({ method: method as 'passTurn', args: [gameId, 'p0'] })).rejects.toMatchObject({ code: 'functions/invalid-argument' })
    }
    await expect(call({ method: 'passTurn', args: { 0: gameId, 1: 'p0' } as unknown as unknown[] })).rejects.toMatchObject({ code: 'functions/invalid-argument' })
    await expect(call({ method: 'clearScoreGainEffect', args: ['../roomCodes'] })).rejects.toMatchObject({ code: 'functions/invalid-argument' })
    expect((await readGame(gameId)).status).toBe('ACTION')
  })

  it('SRV-7 非法行動回傳服務的錯誤訊息：結算階段不能召喚、不是自己的回合不能結束', async () => {
    const { gameId } = await resolutionRoom()
    await arrange(gameId, { 'resolutionState/pendingCards/p0': null })
    const card = await instanceOf(gameId, 'E003')
    await arrange(gameId, { 'players/p0/hand': [card] })
    await expect(service.tameCard(gameId, 'p0', card)).rejects.toMatchObject({
      code: 'functions/failed-precondition',
      message: '只有行動階段可以召喚',
    })

    const actionGame = await actionRoom()
    await expect(service.passTurn(actionGame, 'p1')).rejects.toMatchObject({ code: 'functions/failed-precondition' })
  })

  it('SRV-8 單人房由 createRoom 參數建立，開局只需 1 人', async () => {
    const { gameId } = await service.createRoom('p0', 'P0', 2, false, true)
    expect((await readGame(gameId)).isSinglePlayer).toBe(true)
    await service.startGame(gameId, 'p0')
    expect((await readGame(gameId)).status).toBe('HUNTING')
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
