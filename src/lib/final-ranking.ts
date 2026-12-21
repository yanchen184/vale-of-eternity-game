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

export type ViewerOutcome = 'victory' | 'tie' | 'defeat' | 'solo' | 'unknown'

/** 從看畫面的玩家視角判定勝負：只有一位玩家是單人局，唯一第一名是勝利，與他人並列第一是平手，其餘落敗 */
export function getViewerOutcome(
  standings: readonly FinalStanding[],
  viewerId: string | null | undefined,
): ViewerOutcome {
  const viewer = standings.find(standing => standing.playerId === viewerId)
  if (!viewer) return 'unknown'
  if (standings.length === 1) return 'solo'
  if (viewer.rank !== 1) return 'defeat'
  const sharedFirst = standings.filter(standing => standing.rank === 1).length
  return sharedFirst > 1 ? 'tie' : 'victory'
}
