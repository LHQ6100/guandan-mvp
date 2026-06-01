import type { PlayerPosition, TeamId, TeamMap } from './types'

export const DEFAULT_TEAMS: TeamMap = {
  south: 'teamA',
  north: 'teamA',
  east: 'teamB',
  west: 'teamB',
}

export const TEAM_NAMES: Record<TeamId, string> = {
  teamA: '南北队',
  teamB: '东西队',
}

export function teammateOf(player: PlayerPosition, teams: TeamMap = DEFAULT_TEAMS): PlayerPosition {
  const team = teams[player]
  return (Object.keys(teams) as PlayerPosition[]).find(
    (candidate) => candidate !== player && teams[candidate] === team,
  )!
}

export function opponentsOf(player: PlayerPosition, teams: TeamMap = DEFAULT_TEAMS): PlayerPosition[] {
  return (Object.keys(teams) as PlayerPosition[]).filter((candidate) => teams[candidate] !== teams[player])
}
