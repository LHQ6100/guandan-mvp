import { describe, expect, it } from 'vitest'
import { createDeck, dealCards, RANK_WEIGHT, sortCards, type Card, type Rank } from './cards'

function take(deck: readonly Card[], rank: Rank, count: number): Card[] {
  return deck.filter((card) => card.rank === rank).slice(0, count)
}

describe('cards', () => {
  it('creates two complete decks with unique card ids', () => {
    const deck = createDeck()

    expect(deck).toHaveLength(108)
    expect(new Set(deck.map((card) => card.id)).size).toBe(108)
    expect(take(deck, 'SJ', 2)).toHaveLength(2)
    expect(take(deck, 'BJ', 2)).toHaveLength(2)
  })

  it('deals exactly 27 cards to every player', () => {
    const hands = dealCards(createDeck())

    expect(hands).toHaveLength(4)
    expect(hands.every((hand) => hand.length === 27)).toBe(true)
  })

  it('sorts by the MVP rank order with jokers highest', () => {
    const deck = createDeck()
    const sorted = sortCards([
      ...take(deck, 'BJ', 1),
      ...take(deck, '2', 1),
      ...take(deck, '3', 1),
      ...take(deck, 'A', 1),
      ...take(deck, 'SJ', 1),
    ])

    expect(sorted.map((card) => card.rank)).toEqual(['3', 'A', '2', 'SJ', 'BJ'])
    expect(RANK_WEIGHT['3']).toBeLessThan(RANK_WEIGHT['BJ'])
  })

  it('raises the current level above ordinary ranks and demotes 2 when 2 is not level', () => {
    const deck = createDeck()
    const sorted = sortCards(
      [...take(deck, 'SJ', 1), ...take(deck, '2', 1), ...take(deck, 'A', 1), ...take(deck, '7', 1)],
      { currentLevel: '7' },
    )

    expect(sorted.map((card) => card.rank)).toEqual(['2', 'A', '7', 'SJ'])
  })

  it('keeps 2 high when 2 is the current level', () => {
    const deck = createDeck()
    const sorted = sortCards(
      [...take(deck, 'SJ', 1), ...take(deck, '2', 1), ...take(deck, 'A', 1), ...take(deck, '3', 1)],
      { currentLevel: '2' },
    )

    expect(sorted.map((card) => card.rank)).toEqual(['3', 'A', '2', 'SJ'])
  })
})
