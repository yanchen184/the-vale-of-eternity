/**
 * L4 自動對戰代理指標：用固定種子打多局完整對局，量對局長度、強弱打法勝率、座位公平性、召喚多樣性，各自有通過區間。
 * 局數由 SELFPLAY_GAMES 決定（預設 200；座位勝率區間在局數少時沒有統計意義），結果寫到 node_modules/.cache/vale-selfplay/metrics.json。
 * 區間的依據寫在 docs/ACCEPTANCE.md 的 L4 一節。
 */
import { mkdirSync, writeFileSync } from 'fs'
import { afterEach, describe, expect, it } from 'vitest'
import { BASE_CARDS } from '@/data/cards/base-cards'
import { MAX_ROUNDS } from '@/services/round-transition'
import { readPlayer, startRoom } from './helpers'
import { CHEAPEST_FIRST, playToEnd, type BotPolicy } from './autoplay'
import { seededRandom, setReshuffleSeed } from './seeded'

const GAMES = Number(process.env.SELFPLAY_GAMES ?? 200)
const OUT_DIR = 'node_modules/.cache/vale-selfplay'
const GAME_TIMEOUT = 30 * 60_000

const templateOf = (instanceId: string) => BASE_CARDS.find(c => instanceId.startsWith(`${c.id}-`))!

/** 強打法：賣掉費用高的那張、留便宜的，召喚最便宜的牌，盡快把場上格子填滿。 */
const TEMPO: BotPolicy = {
  sell: drawn => [...drawn].sort((a, b) => templateOf(b).cost - templateOf(a).cost)[0],
  summon: candidates => candidates[0],
}

/** 弱打法：隨機賣牌，每次有一半機率停止召喚，否則隨機挑一張。 */
function randomPolicy(seed: number): BotPolicy {
  const random = seededRandom(seed)
  const pick = <T,>(items: readonly T[]) => items[Math.floor(random() * items.length)]
  return {
    sell: drawn => pick(drawn),
    summon: candidates => (candidates.length === 0 || random() < 0.5 ? undefined : pick(candidates)),
  }
}

interface GameResult {
  seed: number
  rounds: number
  scores: number[]
  summoned: string[]
}

async function playSeeded(seed: number, policies: BotPolicy[]): Promise<GameResult> {
  setReshuffleSeed(seed)
  const gameId = await startRoom(policies.length, false, seed)
  const seat = (playerId: string) => Number(playerId.slice(1))
  const summoned: string[] = []
  const { game } = await playToEnd(gameId, MAX_ROUNDS, id => policies[seat(id)], (_, ids) =>
    summoned.push(...ids.map(id => templateOf(id).id)))
  const scores = await Promise.all(game.playerIds.map(async id => (await readPlayer(gameId, id)).score))
  return { seed, rounds: game.currentRound, scores, summoned }
}

/** 每個座位的勝場；同分並列時平分一勝。 */
function winsBySeat(results: GameResult[], seats: number): number[] {
  const wins = Array<number>(seats).fill(0)
  for (const { scores } of results) {
    const top = Math.max(...scores)
    const winners = scores.flatMap((s, i) => (s === top ? [i] : []))
    for (const i of winners) wins[i] += 1 / winners.length
  }
  return wins
}

const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length
const seeds = (offset: number) => Array.from({ length: GAMES }, (_, i) => offset + i)
const metrics: Record<string, unknown> = { games: GAMES }

afterEach(() => setReshuffleSeed(undefined))

describe('L4 自動對戰指標', () => {
  it('SELF-1 4 人同打法：對局長度、座位公平、召喚多樣性落在區間內', async () => {
    const results: GameResult[] = []
    for (const seed of seeds(100)) results.push(await playSeeded(seed, Array(4).fill(CHEAPEST_FIRST)))

    const rounds = results.map(r => r.rounds)
    const wins = winsBySeat(results, 4)
    const seatMeanScore = [0, 1, 2, 3].map(i => mean(results.map(r => r.scores[i])))
    const overallMean = mean(seatMeanScore)
    const seatScoreRatio = seatMeanScore.map(s => s / overallMean)

    const summoned = results.flatMap(r => r.summoned)
    const counts = summoned.reduce<Record<string, number>>((acc, id) => ({ ...acc, [id]: (acc[id] ?? 0) + 1 }), {})
    const distinct = Object.keys(counts).length
    const topShare = Math.max(...Object.values(counts)) / summoned.length

    metrics.length = {
      rounds, mean: mean(rounds), min: Math.min(...rounds), max: Math.max(...rounds),
      endedAtRoundCap: rounds.filter(r => r === MAX_ROUNDS).length / GAMES,
    }
    metrics.fairness = { winsBySeat: wins, seatMeanScore, seatScoreRatio }
    metrics.diversity = { summons: summoned.length, distinct, topShare, top: Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 5) }

    expect(Math.min(...rounds)).toBeGreaterThanOrEqual(5)
    expect(mean(rounds)).toBeGreaterThanOrEqual(7)
    expect(mean(rounds)).toBeLessThanOrEqual(MAX_ROUNDS)
    for (const ratio of seatScoreRatio) expect(Math.abs(ratio - 1)).toBeLessThanOrEqual(0.2)
    for (const w of wins) expect(w / GAMES).toBeGreaterThanOrEqual(0.15)
    for (const w of wins) expect(w / GAMES).toBeLessThanOrEqual(0.35)
    expect(distinct).toBeGreaterThanOrEqual(30)
    expect(topShare).toBeLessThanOrEqual(0.1)
  }, GAMES * GAME_TIMEOUT)

  it('SELF-2 2 人強打法對隨機打法：強打法勝率至少 70%，座位輪流', async () => {
    const results: GameResult[] = []
    let strongWins = 0
    for (const seed of seeds(200)) {
      const strongSeat = seed % 2
      const policies = strongSeat === 0 ? [TEMPO, randomPolicy(seed)] : [randomPolicy(seed), TEMPO]
      const result = await playSeeded(seed, policies)
      results.push(result)
      strongWins += winsBySeat([result], 2)[strongSeat]
    }
    const strongScores = results.map(r => r.scores[r.seed % 2])
    const weakScores = results.map(r => r.scores[1 - (r.seed % 2)])
    metrics.strength = {
      strongWinRate: strongWins / GAMES,
      strongMeanScore: mean(strongScores),
      weakMeanScore: mean(weakScores),
      rounds: results.map(r => r.rounds),
    }

    expect(strongWins / GAMES).toBeGreaterThanOrEqual(0.7)
  }, GAMES * GAME_TIMEOUT)

  it('SELF-3 寫出指標檔', () => {
    mkdirSync(OUT_DIR, { recursive: true })
    writeFileSync(`${OUT_DIR}/metrics.json`, JSON.stringify(metrics, null, 2))
    console.warn(`SELFPLAY ${JSON.stringify(metrics)}`)
  })
})
