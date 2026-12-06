/**
 * database.rules.json 的身分與授權，以及結算、回合結束的重複送出。
 * 以 emulator 的 mock token 代表各玩家的匿名登入 uid，規則照正式環境檢查。
 */
import { describe, expect, it } from 'vitest'
import { get, ref, set, update, type Database } from 'firebase/database'
import { actAs, database, guestDatabase } from './firebase'
import { multiplayerGameService as service } from '@/services/multiplayer-game'
import { arrange, finishHunting, instanceOf, readGame, readPlayer, startRoom } from './helpers'

const DENIED = /permission/i

/** 以 uid 身分取得連線。 */
function as(uid: string): Database {
  actAs(uid)
  return database
}

/** 不經測試的身分切換，以目前連線的身分呼叫服務方法（模擬改了 playerId 參數的用戶端）。 */
type ServiceMethod = (...args: unknown[]) => Promise<unknown>
function callAs(uid: string, name: string, ...args: unknown[]): Promise<unknown> {
  actAs(uid)
  const original = (Object.getPrototypeOf(service) as Record<string, ServiceMethod>)[name]
  return original.apply(service, args)
}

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

describe('非成員', () => {
  it('AUTH-1 未登入不能讀寫房間與房號索引', async () => {
    const gameId = await startRoom(2)
    const { roomCode } = await readGame(gameId)
    await expect(get(ref(guestDatabase, `games/${gameId}`))).rejects.toThrow(DENIED)
    await expect(get(ref(guestDatabase, `roomCodes/${roomCode}`))).rejects.toThrow(DENIED)
    await expect(update(ref(guestDatabase, `games/${gameId}`), { status: 'ENDED' })).rejects.toThrow(DENIED)
  })

  it('AUTH-2 已登入的外人讀不到房間內容，也不能寫入任何欄位', async () => {
    const gameId = await actionRoom()
    const db = as('outsider')
    await expect(get(ref(db, `games/${gameId}`))).rejects.toThrow(DENIED)
    await expect(get(ref(db, `games/${gameId}/players/p0`))).rejects.toThrow(DENIED)
    await expect(update(ref(db, `games/${gameId}`), { status: 'ENDED' })).rejects.toThrow(DENIED)
    await expect(update(ref(db, `games/${gameId}`), { lightningEffect: { isActive: true } })).rejects.toThrow(DENIED)
    await expect(set(ref(db, `games/${gameId}/actionLog`), { message: 'x' })).rejects.toThrow(DENIED)
    expect((await readGame(gameId)).status).toBe('ACTION')
  })

  it('AUTH-3 外人呼叫服務方法時一律被拒絕', async () => {
    const gameId = await actionRoom()
    await expect(callAs('outsider', 'passTurn', gameId, 'p0')).rejects.toThrow()
    await expect(service.takeCoinFromBank(gameId, 'outsider', 'ONE' as never)).rejects.toThrow()
    expect((await readGame(gameId)).currentPlayerIndex).toBe(0)
  })
})

describe('冒充其他玩家', () => {
  it('AUTH-4 p1 以 p0 的 playerId 結束回合、召喚、拿石頭都被規則拒絕，狀態不變', async () => {
    const gameId = await actionRoom()
    const before = await readGame(gameId)
    const hand = (await readPlayer(gameId, 'p0')).hand ?? []
    await expect(callAs('p1', 'passTurn', gameId, 'p0')).rejects.toThrow(DENIED)
    await expect(callAs('p1', 'takeCoinFromBank', gameId, 'p0', 'ONE')).rejects.toThrow(DENIED)
    if (hand[0]) await expect(callAs('p1', 'tameCard', gameId, 'p0', hand[0])).rejects.toThrow(DENIED)
    const after = await readGame(gameId)
    expect([after.currentPlayerIndex, after.passedPlayerIds ?? []]).toEqual([before.currentPlayerIndex, before.passedPlayerIds ?? []])
    expect(after.players.p0).toEqual(before.players.p0)
  })

  it('AUTH-5 非自己回合不能改共用狀態或別人的玩家資料；自己的玩家資料可以改', async () => {
    const gameId = await actionRoom()
    const db = as('p1')
    await expect(update(ref(db, `games/${gameId}`), { currentPlayerIndex: 1 })).rejects.toThrow(DENIED)
    await expect(update(ref(db, `games/${gameId}/players/p0`), { score: 99 })).rejects.toThrow(DENIED)
    await expect(update(ref(db, `games/${gameId}`), { deckIds: [] })).rejects.toThrow(DENIED)
    await update(ref(db, `games/${gameId}/players/p1`), { isFlipped: true })
    await expect(update(ref(db, `games/${gameId}/players/p1`), { playerId: 'p0' })).rejects.toThrow(DENIED)
    await expect(update(ref(db, `games/${gameId}/players/p1`), { index: 0 })).rejects.toThrow(DENIED)
    await update(ref(db, `games/${gameId}`), { lightningEffect: null, updatedAt: 1 })
    expect((await readPlayer(gameId, 'p1')).isFlipped).toBe(true)
  })

  it('AUTH-6 結算階段只有輪到的玩家能寫入共用狀態', async () => {
    const { gameId, card } = await resolutionRoom()
    await expect(callAs('p1', 'processResolutionCard', gameId, 'p0', card, true)).rejects.toThrow(DENIED)
    await expect(update(ref(as('p1'), `games/${gameId}`), { status: 'HUNTING' })).rejects.toThrow(DENIED)
    expect((await readGame(gameId)).resolutionState?.pendingCards?.p0).toEqual([card])
  })

  it('AUTH-7 房主欄位與座位不能被改寫', async () => {
    const gameId = await actionRoom()
    const db = as('p0')
    await expect(update(ref(db, `games/${gameId}`), { hostId: 'p1' })).rejects.toThrow(DENIED)
    await expect(update(ref(db, `games/${gameId}`), { 'playerIds/1': 'outsider' })).rejects.toThrow(DENIED)
    await expect(update(ref(db, `games/${gameId}`), { 'playerIds/2': 'outsider' })).rejects.toThrow(DENIED)
  })
})

describe('建房與加入', () => {
  it('AUTH-8 不能替別人建房，也不能搶用已存在的房號', async () => {
    const gameId = await startRoom(2)
    const { roomCode } = await readGame(gameId)
    const db = as('p1')
    const fake = { gameId: 'game_fake', hostId: 'p0', playerIds: ['p0'], players: { p0: { playerId: 'p0', index: 0 } }, status: 'WAITING', roomCode: '000000' }
    await expect(set(ref(db, 'games/game_fake'), fake)).rejects.toThrow(DENIED)
    await expect(set(ref(db, `roomCodes/${roomCode}`), 'game_fake')).rejects.toThrow(DENIED)
    expect((await get(ref(db, `roomCodes/${roomCode}`))).val()).toBe(gameId)
  })

  it('AUTH-9 加入只能用自己的 uid、只能坐下一個空位，滿房或已開局不能加入', async () => {
    const { gameId, roomCode } = await service.createRoom('p0', 'P0', 2, false)
    const seat = (uid: string, index: number) => ({ playerId: uid, name: uid, index, score: index + 1 })
    const db = as('p1')
    await expect(update(ref(db, `games/${gameId}`), { 'players/p2': seat('p2', 1), 'playerIds/1': 'p2' })).rejects.toThrow(DENIED)
    await expect(update(ref(db, `games/${gameId}`), { 'players/p1': seat('p1', 2), 'playerIds/2': 'p1' })).rejects.toThrow(DENIED)
    await service.joinRoom(roomCode, 'p1', 'P1')
    await expect(service.joinRoom(roomCode, 'p2', 'P2')).rejects.toThrow('Room is full')
    await expect(update(ref(as('p2'), `games/${gameId}`), { 'players/p2': seat('p2', 2), 'playerIds/2': 'p2' })).rejects.toThrow(DENIED)

    const started = await startRoom(3)
    const code = (await readGame(started)).roomCode
    await expect(service.joinRoom(code, 'outsider', 'X')).rejects.toThrow('Game already started')
    await expect(update(ref(as('outsider'), `games/${started}`), { 'players/outsider': seat('outsider', 3), 'playerIds/3': 'outsider' })).rejects.toThrow(DENIED)
  })

  it('AUTH-10 兩人同時加入最後一個空位：只有一人成功，座位與玩家資料一致', async () => {
    const { gameId, roomCode } = await service.createRoom('p0', 'P0', 2, false)
    const results = await Promise.allSettled([
      callAs('p1', 'joinRoom', roomCode, 'p1', 'P1'),
      callAs('p2', 'joinRoom', roomCode, 'p2', 'P2'),
    ])
    expect(results.map(r => r.status).sort()).toEqual(['fulfilled', 'rejected'])
    const game = await readGame(gameId)
    expect(game.playerIds).toHaveLength(2)
    expect(Object.keys(game.players).sort()).toEqual([...game.playerIds].sort())
  })
})

describe('重複送出', () => {
  it('CONC-5 同一張結算牌同時處理兩次：效果只套用一次', async () => {
    const control = await resolutionRoom()
    const before = await readPlayer(control.gameId, 'p0')
    await service.processResolutionCard(control.gameId, 'p0', control.card, true)
    const once = await readPlayer(control.gameId, 'p0')

    const { gameId, card } = await resolutionRoom()
    const results = await Promise.allSettled([
      service.processResolutionCard(gameId, 'p0', card, true),
      service.processResolutionCard(gameId, 'p0', card, true),
    ])
    expect(results.map(r => r.status).sort()).toEqual(['fulfilled', 'rejected'])
    const twice = await readPlayer(gameId, 'p0')
    expect([twice.score - before.score, twice.stones]).toEqual([once.score - before.score, once.stones])
    expect((await readGame(gameId)).resolutionState?.processedCards?.p0).toEqual([card])
  })

  it('CONC-6 同時按兩次回合結束：只結束一次，輪到下一位', async () => {
    const gameId = await actionRoom()
    const results = await Promise.allSettled([service.passTurn(gameId, 'p0'), service.passTurn(gameId, 'p0')])
    expect(results.map(r => r.status).sort()).toEqual(['fulfilled', 'rejected'])
    const game = await readGame(gameId)
    expect([game.status, game.currentPlayerIndex, game.passedPlayerIds]).toEqual(['ACTION', 1, ['p0']])
  })

  it('CONC-7 結算時同時按兩次結束結算：只結束一次', async () => {
    const { gameId, card } = await resolutionRoom()
    await service.processResolutionCard(gameId, 'p0', card, true)
    const results = await Promise.allSettled([service.finishResolution(gameId, 'p0'), service.finishResolution(gameId, 'p0')])
    expect(results.map(r => r.status).sort()).toEqual(['fulfilled', 'rejected'])
    const game = await readGame(gameId)
    expect([game.status, game.currentRound, game.playerIds[game.currentPlayerIndex]]).toEqual(['RESOLUTION', 1, 'p1'])
  })

  it('ACT-7 結算階段不能召喚', async () => {
    const { gameId } = await resolutionRoom()
    await arrange(gameId, { 'resolutionState/pendingCards/p0': null })
    const hand = (await readPlayer(gameId, 'p0')).hand ?? []
    const card = hand[0] ?? (await instanceOf(gameId, 'E003'))
    if (!hand[0]) await arrange(gameId, { 'players/p0/hand': [card] })
    await expect(service.tameCard(gameId, 'p0', card)).rejects.toThrow('只有行動階段可以召喚')
  })
})
