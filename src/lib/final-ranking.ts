export interface FinalRankingInput {
  playerId: string
  score: number
  summonedCount: number
}

export type FinalStanding<T extends FinalRankingInput = FinalRankingInput> = T & {
  /** 1 起算；分數與召喚數都相同的玩家共享名次 */
  rank: number
}

/** 依計分軌分數排名，同分比場上召喚的生物數，仍相同則同名次 */
export function rankFinalStandings<T extends FinalRankingInput>(players: readonly T[]): FinalStanding<T>[] {
  const sorted = [...players].sort(
    (a, b) => b.score - a.score || b.summonedCount - a.summonedCount
  )
  return sorted.map((player, index) => {
    const firstEqual = sorted.findIndex(
      other => other.score === player.score && other.summonedCount === player.summonedCount
    )
    return { ...player, rank: (firstEqual === -1 ? index : firstEqual) + 1 }
  })
}
