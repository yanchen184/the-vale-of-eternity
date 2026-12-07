/**
 * 4 人完整對局：只透過多人服務的公開方法，從開局打到遊戲結束。
 * 自動玩家的打法見 ./autoplay。
 * 原版規則：回合結束時已是第 10 回合，或有人達到 60 分，遊戲結束。
 * FULL-1、FULL-2 用固定種子洗牌，結果可重現：開局洗牌用固定種子的亂數，之後棄牌洗回牌庫改用依牌內容排序的洗牌。
 * 伺服器模式的洗牌在 functions emulator 執行，種子無效，只跑 FULL-3。
 */
import { afterEach, describe, expect, it } from 'vitest'
import { type GameRoom } from '@/services/multiplayer-game'
import { endScoreThreshold, MAX_ROUNDS } from '@/services/round-transition'
import { countStones, stoneLimit } from '@/lib/card-rules'
import { fieldTemplates, readPlayer, startRoom } from './helpers'
import { discardedStones, playToEnd, type RoundLog } from './autoplay'
import { setReshuffleSeed } from './seeded'

const PLAYERS = ['p0', 'p1', 'p2', 'p3']
const THRESHOLD = endScoreThreshold(false)
const SERVER_MODE = Boolean(process.env.VITE_FUNCTIONS_EMULATOR_HOST)
/** 打滿 10 回合、沒人達 60 分的牌序 */
const SEED_TEN_ROUNDS = 4
/** 有人在第 10 回合前達 60 分的牌序 */
const SEED_EARLY_END = 9

afterEach(() => {
  setReshuffleSeed(undefined)
})

/** 以固定種子開局，之後棄牌洗回牌庫也照同一個種子。 */
async function startSeededRoom(seed: number): Promise<string> {
  setReshuffleSeed(seed)
  return startRoom(PLAYERS.length, false, seed)
}

/** 依規則結束：只有最後一回合達到結束條件，前面每回合都該繼續。 */
async function expectEndedByRules(gameId: string, game: GameRoom, log: RoundLog[]): Promise<void> {
  expect(game.status).toBe('ENDED')
  expect(game.endedAt).toEqual(expect.any(Number))
  expect(log.map(r => r.round)).toEqual(Array.from({ length: game.currentRound }, (_, i) => i + 1))
  expect(log.slice(0, -1).every(r => r.topScore < THRESHOLD)).toBe(true)
  const last = log[log.length - 1]
  expect(last.round === MAX_ROUNDS || last.topScore >= THRESHOLD).toBe(true)
  expect(log.slice(0, -1).every(r => r.market === PLAYERS.length * 2)).toBe(true)
  expect(log.reduce((sum, r) => sum + r.tamed, 0)).toBeGreaterThan(0)

  for (const id of PLAYERS) {
    const player = await readPlayer(gameId, id)
    expect(player.field?.length ?? 0).toBeLessThanOrEqual(MAX_ROUNDS)
    expect(Object.values(player.stones).every(n => n >= 0)).toBe(true)
    expect(countStones(player.stones)).toBeLessThanOrEqual(stoneLimit(await fieldTemplates(gameId, player.field ?? [])))
  }
  console.info('FULL rounds', JSON.stringify(log), 'discarded', discardedStones())
}

describe('4 人完整對局', () => {
  it.skipIf(SERVER_MODE)('FULL-1 固定牌序：沒人達 60 分，打滿 10 回合後結束，中途洗回棄牌，牌數守恆', async () => {
    const gameId = await startSeededRoom(SEED_TEN_ROUNDS)
    const { game, log } = await playToEnd(gameId)

    await expectEndedByRules(gameId, game, log)
    expect(game.currentRound).toBe(MAX_ROUNDS)
    expect(log.every(r => r.topScore < THRESHOLD)).toBe(true)
    expect(log.some(r => r.reshuffled)).toBe(true)
  }, 300_000)

  it.skipIf(SERVER_MODE)('FULL-2 固定牌序：有人達 60 分，該回合結算完就結束，不打到第 10 回合', async () => {
    const gameId = await startSeededRoom(SEED_EARLY_END)
    const { game, log } = await playToEnd(gameId)

    await expectEndedByRules(gameId, game, log)
    expect(game.currentRound).toBeLessThan(MAX_ROUNDS)
    expect(log[log.length - 1].topScore).toBeGreaterThanOrEqual(THRESHOLD)
  }, 300_000)

  it('FULL-3 隨機牌序：依規則在第 10 回合或有人達 60 分時結束，牌數守恆', async () => {
    const gameId = await startRoom(PLAYERS.length)
    const { game, log } = await playToEnd(gameId)

    await expectEndedByRules(gameId, game, log)
  }, 300_000)
})
