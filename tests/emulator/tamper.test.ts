/**
 * 規則模式（database.rules.json）下房間成員竄改行動紀錄與對局資料的範圍。
 * 「已擋下」是規則會拒絕的寫入；「仍可寫入」是規則模式擋不住、要靠伺服器權威模式的部分，
 * 對照組在 tests/emulator/server/tamper.test.ts。
 */
import { describe, expect, it } from 'vitest'
import { ref, set, update, type Database } from 'firebase/database'
import { actAs, database } from './firebase'
import { multiplayerGameService as service, type ActionLogEntry } from '@/services/multiplayer-game'
import { arrange, finishHunting, readGame, readPlayer, startRoom } from './helpers'

const DENIED = /permission/i

function as(uid: string): Database {
  actAs(uid)
  return database
}

/** 行動階段、輪到 p0，兩位玩家各留一筆行動紀錄。 */
async function loggedRoom(): Promise<string> {
  const gameId = await startRoom(2)
  await finishHunting(gameId)
  await service.addActionLog(gameId, 'p0', 'P0', 'sell', '火龍', '獲得 3 元')
  await service.addActionLog(gameId, 'p1', 'P1', 'move_to_hand', '水精', '上手')
  return gameId
}

const logOf = async (gameId: string): Promise<ActionLogEntry[]> => (await readGame(gameId)).actionLog ?? []

function entry(playerId: string, playerName: string): ActionLogEntry {
  return { id: `forged-${playerId}`, timestamp: Date.now(), round: 1, playerId, playerName, action: 'sell', cardName: '火龍' }
}

describe('行動紀錄：已擋下', () => {
  it('TAMP-1 輪到與沒輪到的成員都不能刪掉整份行動紀錄', async () => {
    const gameId = await loggedRoom()
    for (const uid of ['p0', 'p1']) {
      const db = as(uid)
      await expect(set(ref(db, `games/${gameId}/actionLog`), null)).rejects.toThrow(DENIED)
      await expect(update(ref(db, `games/${gameId}`), { actionLog: null })).rejects.toThrow(DENIED)
    }
    expect((await logOf(gameId)).map(e => e.playerId)).toEqual(['p0', 'p1'])
  })

  it('TAMP-2 既有紀錄的玩家、名稱、動作、卡名與說明都不能改', async () => {
    const gameId = await loggedRoom()
    const db = as('p0')
    const base = `games/${gameId}/actionLog/1`
    await expect(set(ref(db, `${base}/playerName`), 'P0')).rejects.toThrow(DENIED)
    await expect(set(ref(db, `${base}/playerId`), 'p0')).rejects.toThrow(DENIED)
    await expect(set(ref(db, `${base}/action`), 'cheat')).rejects.toThrow(DENIED)
    await expect(set(ref(db, `${base}/details`), '偷了 9 分')).rejects.toThrow(DENIED)
    await expect(set(ref(db, `${base}/cardName`), null)).rejects.toThrow(DENIED)
    await expect(set(ref(db, base), entry('p1', 'P1'))).rejects.toThrow(DENIED)
    const [, kept] = await logOf(gameId)
    expect(kept).toMatchObject({ playerId: 'p1', playerName: 'P1', action: 'move_to_hand', cardName: '水精', details: '上手' })
  })

  it('TAMP-3 新增的紀錄只能用自己的 uid 與自己的玩家名稱', async () => {
    const gameId = await loggedRoom()
    const db = as('p1')
    await expect(set(ref(db, `games/${gameId}/actionLog/2`), entry('p0', 'P0'))).rejects.toThrow(DENIED)
    await expect(set(ref(db, `games/${gameId}/actionLog/2`), entry('p1', 'P0'))).rejects.toThrow(DENIED)
    await expect(set(ref(db, `games/${gameId}/actionLog/2`), entry('p1', '管理員'))).rejects.toThrow(DENIED)
    await expect(set(ref(db, `games/${gameId}/actionLog/2`), { ...entry('p1', 'P1'), extra: 1 })).rejects.toThrow(DENIED)
    await expect(callAddActionLogAs('p1', gameId, 'p0', 'P0')).rejects.toThrow(DENIED)
    expect(await logOf(gameId)).toHaveLength(2)

    await set(ref(db, `games/${gameId}/actionLog/2`), entry('p1', 'P1'))
    expect((await logOf(gameId))[2]).toMatchObject({ playerId: 'p1', playerName: 'P1' })

    await callAddActionLogAs('p1', gameId, 'p1', 'P0')
    expect((await logOf(gameId))[3]).toMatchObject({ playerId: 'p1', playerName: 'P1' })
  })

  it('TAMP-4 沒有程式使用的 actionLogs 路徑不能寫入', async () => {
    const gameId = await loggedRoom()
    for (const uid of ['p0', 'p1']) {
      const db = as(uid)
      await expect(set(ref(db, `games/${gameId}/actionLogs/x`), { playerName: '管理員' })).rejects.toThrow(DENIED)
      await expect(update(ref(db, `games/${gameId}`), { 'actionLogs/x': { playerName: '管理員' } })).rejects.toThrow(DENIED)
    }
    expect((await readGame(gameId) as unknown as { actionLogs?: unknown }).actionLogs).toBeUndefined()
  })

  it('TAMP-5 兩位玩家同時新增紀錄，兩筆都保留', async () => {
    const gameId = await loggedRoom()
    await Promise.all([
      callAddActionLogAs('p0', gameId, 'p0', 'P0'),
      callAddActionLogAs('p1', gameId, 'p1', 'P1'),
    ])
    const log = await logOf(gameId)
    expect(log).toHaveLength(4)
    expect(log.slice(2).map(e => e.playerId).sort()).toEqual(['p0', 'p1'])
  })
})

describe('結束後的對局：已擋下', () => {
  it('TAMP-6 遊戲結束後，任何成員都不能改分數、狀態或自己的玩家資料', async () => {
    const gameId = await loggedRoom()
    await arrange(gameId, { status: 'ENDED', 'players/p0/score': 20, 'players/p1/score': 30 })
    for (const uid of ['p0', 'p1']) {
      const db = as(uid)
      await expect(set(ref(db, `games/${gameId}/players/${uid}/score`), 99)).rejects.toThrow(DENIED)
      await expect(update(ref(db, `games/${gameId}`), { 'players/p0/score': 0, 'players/p1/score': 0 })).rejects.toThrow(DENIED)
      await expect(update(ref(db, `games/${gameId}`), { status: 'WAITING' })).rejects.toThrow(DENIED)
    }
    expect((await readPlayer(gameId, 'p0')).score).toBe(20)
    expect((await readPlayer(gameId, 'p1')).score).toBe(30)
    expect((await readGame(gameId)).status).toBe('ENDED')
  })
})

describe('規則模式仍可寫入（需要伺服器權威模式才擋得住）', () => {
  it('KNOWN-1 對局中玩家可以直接改自己的分數與石頭', async () => {
    const gameId = await loggedRoom()
    await set(ref(as('p1'), `games/${gameId}/players/p1/score`), 99)
    expect((await readPlayer(gameId, 'p1')).score).toBe(99)
  })

  it('KNOWN-2 輪到的玩家可以改對手的分數', async () => {
    const gameId = await loggedRoom()
    await update(ref(as('p0'), `games/${gameId}`), { 'players/p1/score': 0 })
    expect((await readPlayer(gameId, 'p1')).score).toBe(0)
  })

  it('KNOWN-3 選牌階段任何成員都能改整個房間，例如直接把狀態改成結束', async () => {
    const gameId = await startRoom(2)
    await update(ref(as('p1'), `games/${gameId}`), { status: 'ENDED' })
    expect((await readGame(gameId)).status).toBe('ENDED')
  })

  it('KNOWN-5 成員可以刪掉單筆紀錄或截短紀錄（規則無法比對筆數），但刪掉後補上的只能是自己的紀錄', async () => {
    const gameId = await loggedRoom()
    await set(ref(as('p1'), `games/${gameId}/actionLog/0`), null)
    expect((await logOf(gameId)).filter(Boolean).map(e => e.playerId)).toEqual(['p1'])
    await expect(set(ref(as('p1'), `games/${gameId}/actionLog/0`), entry('p0', 'P0'))).rejects.toThrow(DENIED)
  })

  it('KNOWN-4 任何成員都能觸發或清除全房的閃電與計分特效', async () => {
    const gameId = await loggedRoom()
    await update(ref(as('p1'), `games/${gameId}`), { lightningEffect: { isActive: true, cardNameTw: '假特效', scoreChange: 99 } })
    expect((await readGame(gameId)).lightningEffect?.scoreChange).toBe(99)
  })
})

/** 以 uid 的連線呼叫 addActionLog，不經測試的身分切換（模擬竄改參數的用戶端）。 */
function callAddActionLogAs(uid: string, gameId: string, playerId: string, playerName: string): Promise<void> {
  actAs(uid)
  const original = (Object.getPrototypeOf(service) as typeof service).addActionLog
  return original.call(service, gameId, playerId, playerName, 'sell', '火龍')
}
