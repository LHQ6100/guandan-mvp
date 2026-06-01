export const PLAYER_ORDER = ['south', 'east', 'north', 'west'] as const
export type PlayerPosition = (typeof PLAYER_ORDER)[number]

export type TeamId = 'teamA' | 'teamB'
export type TeamMap = Record<PlayerPosition, TeamId>

export type TributePhase = 'none' | 'tribute' | 'return' | 'complete'

export interface TributeTransfer {
  from: PlayerPosition
  to: PlayerPosition
  cardId: string | null
  complete: boolean
  accepted: boolean
}
