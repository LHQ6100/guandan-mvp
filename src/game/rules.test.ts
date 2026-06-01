import { describe, expect, it } from 'vitest'
import { createDeck, type Card, type Rank, type Suit } from './cards'
import { analyzeHand, type AnalyzedHand } from './handAnalyzer'
import { canBeat, validatePlay } from './rules'

const deck = createDeck()

function cards(rank: Rank, count: number): Card[] {
  return deck.filter((card) => card.rank === rank).slice(0, count)
}

function combine(...sets: Card[][]): Card[] {
  return sets.flat()
}

function suited(suit: Suit, ranks: Rank[]): Card[] {
  return ranks.map((rank) => deck.find((card) => card.suit === suit && card.rank === rank)!)
}

function hand(selected: Card[]): AnalyzedHand {
  const result = analyzeHand(selected)
  if (result === null) {
    throw new Error('Test attempted to compare an invalid hand.')
  }
  return result
}

describe('canBeat', () => {
  it('allows higher ordinary hands of the same type and length', () => {
    expect(canBeat(hand(cards('Q', 1)), hand(cards('10', 1)))).toBe(true)
    expect(
      canBeat(
        hand(combine(cards('5', 2), cards('6', 2), cards('7', 2))),
        hand(combine(cards('3', 2), cards('4', 2), cards('5', 2))),
      ),
    ).toBe(true)
  })

  it('compares consecutive pairs by natural sequence order instead of level-card weight', () => {
    expect(
      validatePlay(
        combine(cards('5', 2), cards('6', 2), cards('7', 2)),
        combine(cards('7', 2), cards('8', 2), cards('9', 2)),
        { currentLevel: 'K' },
      ),
    ).toMatchObject({ valid: false })
    expect(
      validatePlay(
        combine(cards('8', 2), cards('9', 2), cards('10', 2)),
        combine(cards('7', 2), cards('8', 2), cards('9', 2)),
        { currentLevel: 'K' },
      ),
    ).toMatchObject({ valid: true })
  })

  it('allows 223344 as consecutive pairs even when 2 is the current level', () => {
    const hand223344 = combine(cards('2', 2), cards('3', 2), cards('4', 2))

    expect(validatePlay(hand223344, null, { currentLevel: '7' })).toMatchObject({
      valid: true,
      hand: { type: 'consecutivePairs', mainRank: '4' },
    })
    expect(validatePlay(hand223344, null, { currentLevel: '2' })).toMatchObject({
      valid: true,
      hand: { type: 'consecutivePairs', mainRank: '4' },
    })
  })

  it('rejects ordinary hands of a different type, length or equal rank', () => {
    expect(canBeat(hand(cards('8', 2)), hand(cards('7', 1)))).toBe(false)
    expect(validatePlay(combine(cards('5', 2), cards('6', 2), cards('7', 2), cards('8', 2)), null)).toMatchObject({ valid: false })
    expect(canBeat(hand(cards('A', 2)), hand(cards('A', 2)))).toBe(false)
  })

  it('allows joker pairs to beat ordinary pairs with big jokers above small jokers', () => {
    expect(canBeat(hand(cards('SJ', 2)), hand(cards('A', 2)))).toBe(true)
    expect(canBeat(hand(cards('BJ', 2)), hand(cards('SJ', 2)))).toBe(true)
    expect(canBeat(hand(cards('SJ', 2)), hand(cards('BJ', 2)))).toBe(false)
  })

  it('allows any rank bomb to beat a normal hand but not the reverse', () => {
    expect(canBeat(hand(cards('3', 4)), hand(cards('2', 1)))).toBe(true)
    expect(canBeat(hand(cards('BJ', 1)), hand(cards('3', 4)))).toBe(false)
  })

  it('orders bombs by size first and then rank', () => {
    expect(canBeat(hand(cards('3', 5)), hand(cards('A', 4)))).toBe(true)
    expect(canBeat(hand(cards('A', 4)), hand(cards('3', 5)))).toBe(false)
    expect(canBeat(hand(cards('K', 4)), hand(cards('8', 4)))).toBe(true)
  })

  it('places a straight flush above five-card bombs and below longer bombs', () => {
    const straightFlush = hand(suited('hearts', ['6', '7', '8', '9', '10']))
    expect(canBeat(straightFlush, hand(cards('2', 5)))).toBe(true)
    expect(canBeat(hand(cards('3', 6)), straightFlush)).toBe(true)
    expect(canBeat(hand(cards('2', 5)), straightFlush)).toBe(false)
    expect(canBeat(straightFlush, hand(cards('2', 6)))).toBe(false)
  })

  it('orders straight flush bombs by their highest rank', () => {
    expect(
      canBeat(
        hand(suited('spades', ['7', '8', '9', '10', 'J'])),
        hand(suited('clubs', ['6', '7', '8', '9', '10'])),
      ),
    ).toBe(true)
  })

  it('makes the joker bomb highest', () => {
    const jokerBomb = hand(combine(cards('SJ', 2), cards('BJ', 2)))
    expect(canBeat(jokerBomb, hand(cards('2', 6)))).toBe(true)
    expect(canBeat(hand(cards('2', 6)), jokerBomb)).toBe(false)
    expect(canBeat(jokerBomb, jokerBomb)).toBe(false)
  })

  it('compares interpreted wildcard bombs using current level context', () => {
    const wild = deck.find((card) => card.rank === '6' && card.suit === 'hearts')!
    expect(
      validatePlay(combine(cards('9', 3), [wild]), cards('8', 4), { currentLevel: '6' }),
    ).toMatchObject({ valid: true, hand: { type: 'bomb', mainRank: '9', wildcardCount: 1 } })
  })
})

describe('validatePlay', () => {
  it('accepts any supported opening play', () => {
    expect(validatePlay(cards('7', 3), null)).toMatchObject({ valid: true, hand: { type: 'triple' } })
    expect(validatePlay(suited('diamonds', ['5', '6', '7', '8', '9']), null)).toMatchObject({
      valid: true,
      hand: { type: 'straightFlush' },
    })
  })

  it('reports invalid selections and hands that cannot beat the table', () => {
    expect(validatePlay(combine(cards('3', 1), cards('5', 1)), null)).toMatchObject({ valid: false })
    expect(validatePlay(cards('6', 1), cards('7', 1))).toMatchObject({ valid: false })
  })

  it('rejects mixed three-joker plays and joker-assisted full houses', () => {
    expect(validatePlay(combine(cards('SJ', 2), cards('BJ', 1)), null)).toMatchObject({ valid: false })
    expect(validatePlay(combine(cards('9', 3), cards('BJ', 2)), null)).toMatchObject({ valid: false })
  })
})
