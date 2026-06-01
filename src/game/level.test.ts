import { describe, expect, it } from 'vitest'
import { advanceLevel, calculateLevelAdvance, nextLevel } from './level'
import { DEFAULT_TEAMS } from './team'

describe('level advance', () => {
  it('advances three levels for a double finish', () => {
    expect(calculateLevelAdvance(['south', 'north', 'east', 'west'], DEFAULT_TEAMS)).toMatchObject({
      winningTeam: 'teamA',
      advanceBy: 3,
    })
  })

  it('advances two levels for first and third place, and one for first and last', () => {
    expect(calculateLevelAdvance(['south', 'east', 'north', 'west'], DEFAULT_TEAMS).advanceBy).toBe(2)
    expect(calculateLevelAdvance(['south', 'east', 'west', 'north'], DEFAULT_TEAMS).advanceBy).toBe(1)
  })

  it('ends level progression after advancing beyond A', () => {
    expect(nextLevel('K', 1)).toBe('A')
    expect(nextLevel('A', 1)).toBeNull()
    expect(advanceLevel('K', 3)).toBe('A')
    expect(advanceLevel('A', 1)).toBe('A')
  })
})
