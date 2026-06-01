import { describe, expect, it } from 'vitest'
import { createDeck, type Rank } from './cards'
import { buildReplayFrame } from './replay'
import type { TurnRecord } from './reducer'

const deck = createDeck()
function card(rank: Rank, offset = 0) {
  return deck.filter((item) => item.rank === rank)[offset]
}

describe('replay', () => {
  it('reveals all starting hands and applies the original actions in order', () => {
    const turns: TurnRecord[] = [
      { sequence: 1, player: 'south', type: 'play', cards: [card('3')] },
      { sequence: 2, player: 'east', type: 'pass', cards: [] },
      { sequence: 3, player: 'north', type: 'play', cards: [card('5')] },
    ]
    const frame = buildReplayFrame({
      south: [card('3'), card('4')],
      east: [card('6')],
      north: [card('5'), card('7')],
      west: [card('8')],
    }, turns, 2)

    expect(frame.seats.south.hand.map((item) => item.rank)).toEqual(['4'])
    expect(frame.seats.east.lastAction).toBe('passed')
    expect(frame.seats.north.hand.map((item) => item.rank)).toEqual(['5', '7'])
    expect(frame.visibleTurns.map((turn) => turn.sequence)).toEqual([1, 2])
    expect(frame.complete).toBe(false)
  })
})
