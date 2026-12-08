import { describe, expect, it, vi } from 'vitest'
import { rankFinalStandings } from '../final-ranking'
import { loadFinalStandings, loadWithRetry, type LoadRetryOptions } from '../final-standings-loader'

const fast: LoadRetryOptions = { timeoutMs: 30, attempts: 3, retryDelayMs: 1 }

// 第 3 次錄製的終局：27:27 平手，場上隻數也相同
const tiedPlayers = [
  { playerId: 'a', name: '玩家甲', score: 27, summonedCount: 5 },
  { playerId: 'b', name: '玩家乙', score: 27, summonedCount: 5 },
]

describe('loadWithRetry', () => {
  it('失敗兩次後第三次成功', async () => {
    const load = vi.fn()
      .mockRejectedValueOnce(new Error('連線中斷'))
      .mockRejectedValueOnce(new Error('連線中斷'))
      .mockResolvedValueOnce('ok')
    await expect(loadWithRetry(load, fast)).resolves.toBe('ok')
    expect(load).toHaveBeenCalledTimes(3)
  })

  it('每次都不回應時以逾時錯誤結束', async () => {
    const load = vi.fn(() => new Promise<string>(() => {}))
    await expect(loadWithRetry(load, fast)).rejects.toThrow('讀取逾時')
    expect(load).toHaveBeenCalledTimes(3)
  })
})

describe('loadFinalStandings', () => {
  it('平手：伺服器回來的兩位玩家同為第 1 名', async () => {
    const result = await loadFinalStandings(async () => rankFinalStandings(tiedPlayers), tiedPlayers, fast)
    expect(result.source).toBe('server')
    expect(result.standings.map(s => s.rank)).toEqual([1, 1])
  })

  it('平手且結算讀取一直沒回應：改用本機資料，仍是兩位第 1 名並附錯誤原因', async () => {
    const load = vi.fn(() => new Promise<never>(() => {}))
    const result = await loadFinalStandings(load, tiedPlayers, fast)
    expect(load).toHaveBeenCalledTimes(3)
    expect(result.source).toBe('local')
    expect(result.standings.map(s => [s.playerId, s.rank])).toEqual([['a', 1], ['b', 1]])
    if (result.source === 'local') expect(result.error).toContain('讀取逾時')
  })

  it('結算讀取失敗且本機沒有玩家資料：丟出錯誤', async () => {
    const load = vi.fn().mockRejectedValue(new Error('No players found'))
    await expect(loadFinalStandings(load, [], fast)).rejects.toThrow('No players found')
  })
})
