import type { Rank } from './cards'
import type { PlayerPosition, TeamId, TeamMap } from './types'

export const LEVEL_ORDER = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'] as const
export type LevelRank = (typeof LEVEL_ORDER)[number]
export type TeamLevels = Record<TeamId, LevelRank>

export interface LevelAdvance {
  winningTeam: TeamId
  advanceBy: 1 | 2 | 3
  reason: string
}

export function isLevelRank(rank: Rank): rank is LevelRank {
  return (LEVEL_ORDER as readonly string[]).includes(rank)
}

export function nextLevel(level: LevelRank, count: number): LevelRank | null {
  const nextIndex = LEVEL_ORDER.indexOf(level) + count
  return nextIndex >= LEVEL_ORDER.length ? null : LEVEL_ORDER[nextIndex]
}

export function advanceLevel(level: LevelRank, count: number): LevelRank {
  return nextLevel(level, count) ?? 'A'
}

export function calculateLevelAdvance(
  rankings: readonly PlayerPosition[],
  teams: TeamMap,
): LevelAdvance {
  if (rankings.length !== 4) {
    throw new Error('Rankings must contain four players.')
  }
  const winningTeam = teams[rankings[0]]
  const teammateFinish = rankings.findIndex(
    (player, index) => index > 0 && teams[player] === winningTeam,
  ) + 1

  if (teammateFinish === 2) {
    return { winningTeam, advanceBy: 3, reason: '同队包揽头游和二游，升 3 级。' }
  }
  if (teammateFinish === 3) {
    return { winningTeam, advanceBy: 2, reason: '同队获得头游和三游，升 2 级。' }
  }
  return { winningTeam, advanceBy: 1, reason: '同队获得头游和末游，升 1 级。' }
}
