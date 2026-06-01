import { describe, expect, it } from 'vitest'
import { createDeck, type Card, type Rank, type Suit } from './cards'
import { buildCardMemoryReport } from './cardMemory'
import { DEFAULT_TEAMS } from './team'
import type { PlayerPosition } from './types'

const deck = createDeck()

function card(rank: Rank, suit: Suit | null = null, offset = 0): Card {
  const matches = deck.filter((item) => item.rank === rank && (suit === null || item.suit === suit))
  return matches[offset]
}

function cards(rank: Rank, count: number): Card[] {
  return deck.filter((item) => item.rank === rank).slice(0, count)
}

function emptyHands(): Record<PlayerPosition, Card[]> {
  return { south: [], east: [], north: [], west: [] }
}

describe('buildCardMemoryReport', () => {
  it('counts played jokers and remaining cards by rank', () => {
    const report = buildCardMemoryReport({
      playedCards: [card('SJ'), card('BJ')],
      hands: emptyHands(),
      teams: DEFAULT_TEAMS,
    })

    expect(report.playedJokers).toEqual({ small: 1, big: 1 })
    expect(report.rankCounts.find((item) => item.rank === 'SJ')).toMatchObject({ played: 1, remaining: 1, total: 2 })
    expect(report.rankCounts.find((item) => item.rank === '3')).toMatchObject({ played: 0, remaining: 8, total: 8 })
  })

  it('marks bombs by teammate or opponent from the perspective player', () => {
    const report = buildCardMemoryReport({
      playedCards: [],
      hands: {
        ...emptyHands(),
        north: cards('8', 4),
        east: cards('K', 4),
      },
      teams: DEFAULT_TEAMS,
      perspective: 'south',
    })

    expect(report.likelyBombs).toEqual(expect.arrayContaining([
      expect.objectContaining({ label: '8 4 炸', owner: 'north', location: 'teammate' }),
      expect.objectContaining({ label: 'K 4 炸', owner: 'east', location: 'opponent' }),
    ]))
  })

  it('detects joker bombs and straight flush bombs in current hands', () => {
    const report = buildCardMemoryReport({
      playedCards: [],
      hands: {
        ...emptyHands(),
        west: [...cards('SJ', 2), ...cards('BJ', 2)],
        east: ['3', '4', '5', '6', '7'].map((rank) => card(rank as Rank, 'spades')),
      },
      teams: DEFAULT_TEAMS,
      perspective: 'south',
    })

    expect(report.likelyBombs).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: 'jokerBomb', owner: 'west', location: 'opponent' }),
      expect.objectContaining({ type: 'straightFlush', owner: 'east', location: 'opponent' }),
    ]))
  })
})
