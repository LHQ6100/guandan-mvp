import { describe, expect, it } from 'vitest'
import { createDeck, type Card, type Rank } from './cards'
import { DEFAULT_GAME_CONFIG } from './config'
import { DEFAULT_TEAMS } from './team'
import {
  createTributeSetup,
  eligibleReturnCards,
  eligibleTributeCards,
  selectAutomaticReturn,
  selectAutomaticTribute,
} from './tribute'

const deck = createDeck()
function cards(rank: Rank, count: number): Card[] {
  return deck.filter((card) => card.rank === rank).slice(0, count)
}

describe('tribute', () => {
  it('creates a single tribute when third and fourth are not teammates', () => {
    const hands = { south: cards('3', 1), east: cards('4', 1), north: cards('5', 1), west: cards('6', 1) }
    const setup = createTributeSetup(['south', 'east', 'north', 'west'], hands, DEFAULT_TEAMS)

    expect(setup.antiTribute).toBe(false)
    expect(setup.pendingTributes).toMatchObject([
      { from: 'west', to: 'south' },
    ])
    expect(setup.pendingReturns).toMatchObject([
      { from: 'south', to: 'west' },
    ])
  })

  it('creates double tribute when third and fourth are teammates', () => {
    const hands = { south: cards('3', 1), east: cards('4', 1), north: cards('5', 1), west: cards('6', 1) }
    const setup = createTributeSetup(['south', 'north', 'east', 'west'], hands, DEFAULT_TEAMS)

    expect(setup.pendingTributes).toMatchObject([
      { from: 'west', to: 'south' },
      { from: 'east', to: 'north' },
    ])
  })

  it('cancels tribute when contributing players hold both big jokers', () => {
    const hands = { south: cards('3', 1), east: cards('BJ', 1), north: cards('5', 1), west: cards('BJ', 1, ) }
    const setup = createTributeSetup(['south', 'north', 'east', 'west'], hands, DEFAULT_TEAMS)

    expect(setup.antiTribute).toBe(true)
    expect(setup.pendingTributes).toEqual([])
  })

  it('requires the highest non-wild tribute and permits return cards through ten', () => {
    const wild = deck.find((card) => card.rank === '7' && card.suit === 'hearts')!
    expect(selectAutomaticTribute([...cards('A', 1), wild], '7', DEFAULT_GAME_CONFIG)?.rank).toBe('A')
    expect(selectAutomaticReturn(cards('10', 1), '7')?.rank).toBe('10')
    expect(selectAutomaticReturn([...cards('10', 1), ...cards('9', 1)], '7')?.rank).toBe('9')
  })

  it('falls back to the lowest non-wild card if no return card is ten or lower', () => {
    expect(selectAutomaticReturn([...cards('J', 1), ...cards('A', 1)], '7')?.rank).toBe('J')
  })

  it('only lets a human tribute maximum cards and return cards no higher than ten', () => {
    expect(
      eligibleTributeCards([...cards('4', 1), ...cards('A', 2)], '7', DEFAULT_GAME_CONFIG).map((card) => card.rank),
    ).toEqual(['A', 'A'])
    expect(
      eligibleReturnCards([...cards('10', 1), ...cards('J', 1), ...cards('9', 1)], '7').map((card) => card.rank),
    ).toEqual(['10', '9'])
  })
})
