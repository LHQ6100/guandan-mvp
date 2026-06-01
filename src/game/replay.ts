import type { Card } from './cards'
import type { TurnRecord } from './reducer'
import type { PlayerPosition } from './types'

export type ReplayHands = Record<PlayerPosition, Card[]>

export interface ReplaySeatFrame {
  hand: Card[]
  lastPlay: Card[]
  lastAction: 'played' | 'passed' | null
}

export interface ReplayFrame {
  seats: Record<PlayerPosition, ReplaySeatFrame>
  visibleTurns: TurnRecord[]
  activeTurn: TurnRecord | null
  complete: boolean
}

export function buildReplayFrame(
  startingHands: ReplayHands,
  turns: readonly TurnRecord[],
  appliedTurns: number,
): ReplayFrame {
  const createSeat = (hand: Card[]): ReplaySeatFrame => ({
    hand: [...hand],
    lastPlay: [],
    lastAction: null,
  })
  const seats: Record<PlayerPosition, ReplaySeatFrame> = {
    south: createSeat(startingHands.south),
    east: createSeat(startingHands.east),
    north: createSeat(startingHands.north),
    west: createSeat(startingHands.west),
  }
  const applied = turns.slice(0, appliedTurns)

  for (const turn of applied) {
    const seat = seats[turn.player]
    if (turn.type === 'pass') {
      seat.lastAction = 'passed'
      continue
    }
    const playedIds = new Set(turn.cards.map((card) => card.id))
    seat.hand = seat.hand.filter((card) => !playedIds.has(card.id))
    seat.lastPlay = [...turn.cards]
    seat.lastAction = 'played'
  }

  return {
    seats,
    visibleTurns: applied.slice(-4),
    activeTurn: applied[applied.length - 1] ?? null,
    complete: appliedTurns >= turns.length,
  }
}
