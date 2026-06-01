import { describe, expect, it } from 'vitest'
import { createDeck, type Card, type Rank, type Suit } from './cards'
import { chooseAiPlay, evaluateHandQuality, generateCandidateMoves } from './ai'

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

function mixedStraight(ranks: Rank[]): Card[] {
  const suits: Suit[] = ['spades', 'hearts', 'clubs', 'diamonds', 'spades']
  return ranks.map((rank, index) => deck.find((card) => card.suit === suits[index] && card.rank === rank)!)
}

describe('chooseAiPlay', () => {
  it('leads with its smallest single card', () => {
    const decision = chooseAiPlay({ hand: combine(cards('A', 1), cards('3', 1)), tableCards: null })

    expect(decision).toMatchObject({ type: 'play', cards: [{ rank: '3' }] })
  })

  it('does not break a bomb for a small opening single when another single exists', () => {
    const decision = chooseAiPlay({
      hand: combine(cards('3', 4), cards('8', 1), cards('K', 1), cards('A', 1), cards('2', 1), cards('SJ', 1)),
      tableCards: null,
    })

    expect(decision).toMatchObject({ type: 'play', cards: [{ rank: '8' }] })
  })

  it('uses a whole combination in the endgame when it can shed more cards', () => {
    const decision = chooseAiPlay({
      hand: combine(cards('3', 1), cards('4', 1), cards('5', 1), cards('6', 1), cards('7', 1)),
      tableCards: null,
    })

    expect(decision.type).toBe('play')
    if (decision.type === 'play') {
      expect(decision.cards).toHaveLength(5)
    }
  })

  it('plays the smallest ordinary hand that beats the table', () => {
    const decision = chooseAiPlay({
      hand: combine(cards('3', 1), cards('8', 1), cards('Q', 1)),
      tableCards: cards('7', 1),
    })

    expect(decision).toMatchObject({ type: 'play', cards: [{ rank: '8' }] })
  })

  it('east plays a normal response against an opponent instead of passing', () => {
    const decision = chooseAiPlay({
      hand: combine(cards('3', 1), cards('8', 1), cards('Q', 1)),
      tableCards: cards('7', 1),
      currentPlayer: 'east',
      teammate: 'west',
      opponents: ['south', 'north'],
      lastPlayPlayer: 'south',
      handCounts: { south: 10, east: 3, north: 10, west: 10 },
    })

    expect(decision).toMatchObject({ type: 'play', cards: [{ rank: '8' }] })
  })

  it('preserves bombs when a normal response is available', () => {
    const decision = chooseAiPlay({
      hand: combine(cards('8', 1), cards('4', 4)),
      tableCards: cards('7', 1),
    })

    expect(decision).toMatchObject({ type: 'play', cards: [{ rank: '8' }] })
  })

  it('does not split a straight flush bomb when another opening single exists', () => {
    const decision = chooseAiPlay({
      hand: combine(
        suited('hearts', ['6', '7', '8', '9', '10']),
        cards('A', 1),
        cards('2', 1),
        cards('SJ', 1),
        cards('BJ', 1),
      ),
      tableCards: null,
    })

    expect(decision).toMatchObject({ type: 'play', cards: [{ rank: 'A' }] })
  })

  it('does not split a bomb to follow a pair when a regular pair can win', () => {
    const decision = chooseAiPlay({
      hand: combine(cards('6', 4), cards('7', 2)),
      tableCards: cards('5', 2),
    })

    expect(decision.type).toBe('play')
    if (decision.type === 'play') {
      expect(decision.cards.map((card) => card.rank)).toEqual(['7', '7'])
    }
  })

  it('passes instead of bombing in a normal situation when no ordinary response exists', () => {
    expect(chooseAiPlay({
      hand: combine(cards('4', 4), cards('9', 4)),
      tableCards: cards('A', 2),
    })).toEqual({ type: 'pass' })
  })

  it('uses the smallest available bomb when an opponent is about to finish', () => {
    const decision = chooseAiPlay({
      hand: combine(cards('4', 4), cards('9', 4)),
      tableCards: cards('A', 2),
      currentPlayer: 'east',
      teammate: 'west',
      opponents: ['south', 'north'],
      lastPlayPlayer: 'south',
      handCounts: { south: 1, east: 8, north: 8, west: 8 },
    })

    expect(decision.type).toBe('play')
    if (decision.type === 'play') {
      expect(decision.cards).toHaveLength(4)
      expect(decision.cards.every((card) => card.rank === '4')).toBe(true)
    }
  })

  it('uses the smallest bomb to stop an opponent from keeping control when holding multiple bombs', () => {
    const decision = chooseAiPlay({
      hand: combine(cards('4', 4), cards('9', 4), cards('K', 4), cards('A', 4)),
      tableCards: cards('A', 2),
      currentPlayer: 'west',
      teammate: 'east',
      opponents: ['south', 'north'],
      lastPlayPlayer: 'south',
      handCounts: { south: 12, east: 12, north: 12, west: 16 },
    })

    expect(decision.type).toBe('play')
    if (decision.type === 'play') {
      expect(decision.cards).toHaveLength(4)
      expect(decision.cards.every((card) => card.rank === '4')).toBe(true)
    }
  })

  it('does not spend a wildcard to enlarge a bomb that already beats the table', () => {
    const wild = deck.find((card) => card.rank === '2' && card.suit === 'hearts')!
    const decision = chooseAiPlay({
      hand: combine(cards('7', 4), [wild], cards('K', 1)),
      tableCards: cards('5', 4),
      ruleContext: { currentLevel: '2' },
      currentPlayer: 'east',
      teammate: 'west',
      opponents: ['south', 'north'],
      lastPlayPlayer: 'south',
      handCounts: { south: 1, east: 6, north: 8, west: 8 },
    })

    expect(decision.type).toBe('play')
    if (decision.type === 'play') {
      expect(decision.cards).toHaveLength(4)
      expect(decision.cards.every((card) => card.rank === '7')).toBe(true)
      expect(decision.cards.some((card) => card.id === wild.id)).toBe(false)
    }
  })

  it('does not lead an enlarged natural bomb with a wildcard when the natural bomb already exists', () => {
    const wild = deck.find((card) => card.rank === '2' && card.suit === 'hearts')!
    const decision = chooseAiPlay({
      hand: combine(cards('7', 4), [wild], cards('3', 1), cards('4', 1)),
      tableCards: null,
      ruleContext: { currentLevel: '2' },
    })

    expect(decision.type).toBe('play')
    if (decision.type === 'play') {
      expect(decision.cards.some((card) => card.id === wild.id)).toBe(false)
      expect(decision.cards).not.toHaveLength(5)
    }
  })

  it('uses a straight flush to beat a five-card bomb', () => {
    const decision = chooseAiPlay({
      hand: suited('clubs', ['6', '7', '8', '9', '10']),
      tableCards: cards('A', 5),
      currentPlayer: 'east',
      teammate: 'west',
      opponents: ['south', 'north'],
      lastPlayPlayer: 'south',
      handCounts: { south: 1, east: 5, north: 8, west: 8 },
    })

    expect(decision.type).toBe('play')
    if (decision.type === 'play') {
      expect(decision.cards).toHaveLength(5)
      expect(decision.cards.every((card) => card.suit === 'clubs')).toBe(true)
    }
  })

  it('passes when no legal response exists', () => {
    expect(chooseAiPlay({ hand: cards('3', 1), tableCards: cards('A', 1) })).toEqual({ type: 'pass' })
  })

  it('passes to a teammate who is about to finish instead of overtaking', () => {
    expect(
      chooseAiPlay({
        hand: combine(cards('8', 1), cards('3', 1)),
        tableCards: cards('7', 1),
        lastPlayByTeammate: true,
        teammateCardsRemaining: 1,
      }),
    ).toEqual({ type: 'pass' })
  })

  it('still beats an opponent who is about to finish', () => {
    const decision = chooseAiPlay({
      hand: cards('8', 1),
      tableCards: cards('7', 1),
      lastPlayByTeammate: false,
      teammateCardsRemaining: 1,
    })

    expect(decision).toMatchObject({ type: 'play', cards: [{ rank: '8' }] })
  })

  it('does not overtake an ordinary teammate lead when passing preserves the lead', () => {
    expect(chooseAiPlay({
      hand: combine(cards('8', 1), cards('3', 1)),
      tableCards: cards('7', 1),
      currentPlayer: 'east',
      teammate: 'west',
      opponents: ['south', 'north'],
      lastPlayPlayer: 'west',
      handCounts: { south: 8, east: 8, north: 8, west: 8 },
    })).toEqual({ type: 'pass' })
  })

  it('may overtake a teammate to block an opponent who has one card left', () => {
    const decision = chooseAiPlay({
      hand: cards('8', 1),
      tableCards: cards('7', 1),
      currentPlayer: 'east',
      teammate: 'west',
      opponents: ['south', 'north'],
      lastPlayPlayer: 'west',
      handCounts: { south: 1, east: 8, north: 8, west: 8 },
    })

    expect(decision).toMatchObject({ type: 'play', cards: [{ rank: '8' }] })
  })

  it('may overtake a teammate when it can finish immediately', () => {
    const decision = chooseAiPlay({
      hand: cards('8', 1),
      tableCards: cards('7', 1),
      currentPlayer: 'east',
      teammate: 'west',
      opponents: ['south', 'north'],
      lastPlayPlayer: 'west',
      handCounts: { south: 8, east: 1, north: 8, west: 8 },
    })

    expect(decision).toMatchObject({ type: 'play', cards: [{ rank: '8' }] })
  })

  it('never bombs a teammate lead even when opponents are almost out', () => {
    expect(chooseAiPlay({
      hand: combine(cards('4', 4), cards('9', 4)),
      tableCards: cards('A', 2),
      currentPlayer: 'east',
      teammate: 'west',
      opponents: ['south', 'north'],
      lastPlayPlayer: 'west',
      handCounts: { south: 1, east: 8, north: 1, west: 8 },
    })).toEqual({ type: 'pass' })
  })

  it('intercepts an opponent near finishing instead of passing', () => {
    const decision = chooseAiPlay({
      hand: cards('8', 1),
      tableCards: cards('7', 1),
      currentPlayer: 'east',
      teammate: 'west',
      opponents: ['south', 'north'],
      lastPlayPlayer: 'south',
      handCounts: { south: 1, east: 7, north: 6, west: 8 },
    })

    expect(decision).toMatchObject({ type: 'play', cards: [{ rank: '8' }] })
  })

  it('leads high instead of low when an opponent has one card left', () => {
    const decision = chooseAiPlay({
      hand: combine(cards('3', 1), cards('9', 1), cards('A', 1)),
      tableCards: null,
      currentPlayer: 'east',
      teammate: 'west',
      opponents: ['south', 'north'],
      handCounts: { south: 1, east: 3, north: 6, west: 8 },
    })

    expect(decision).toMatchObject({ type: 'play', cards: [{ rank: 'A' }] })
  })

  it('prioritizes finishing immediately when it can go out', () => {
    const decision = chooseAiPlay({
      hand: cards('9', 2),
      tableCards: null,
    })

    expect(decision.type).toBe('play')
    if (decision.type === 'play') {
      expect(decision.cards.map((card) => card.rank)).toEqual(['9', '9'])
    }
  })

  it('does not casually lead a heart level wildcard as a single', () => {
    const wild = deck.find((card) => card.rank === '7' && card.suit === 'hearts')!
    const decision = chooseAiPlay({
      hand: combine([wild], cards('3', 1), cards('K', 1)),
      tableCards: null,
      ruleContext: { currentLevel: '7' },
    })

    expect(decision).toMatchObject({ type: 'play', cards: [{ rank: '3' }] })
  })

  it('does not lead a joker single when ordinary cards are available', () => {
    const decision = chooseAiPlay({
      hand: combine(cards('SJ', 1), cards('3', 1), cards('9', 1)),
      tableCards: null,
    })

    expect(decision).toMatchObject({ type: 'play', cards: [{ rank: '3' }] })
  })

  it('does not lead a pair of level twos while small loose cards remain', () => {
    const decision = chooseAiPlay({
      hand: combine(cards('3', 1), cards('6', 1), cards('2', 2)),
      tableCards: null,
      ruleContext: { currentLevel: '2' },
    })

    expect(decision).toMatchObject({ type: 'play', cards: [{ rank: '3' }] })
  })

  it('leads a smaller pair instead of wasting a pair of level twos', () => {
    const decision = chooseAiPlay({
      hand: combine(cards('4', 2), cards('2', 2), cards('9', 1)),
      tableCards: null,
      ruleContext: { currentLevel: '2' },
    })

    expect(decision.type).toBe('play')
    if (decision.type === 'play') {
      expect(decision.cards.map((card) => card.rank)).toEqual(['4', '4'])
    }
  })

  it('treats 2 as a small loose card when the current level is not two', () => {
    const decision = chooseAiPlay({
      hand: combine(cards('2', 1), cards('3', 1), cards('9', 1)),
      tableCards: null,
      ruleContext: { currentLevel: '7' },
    })

    expect(decision).toMatchObject({ type: 'play', cards: [{ rank: '2' }] })
  })

  it('can lead a pair of twos when the current level is not two', () => {
    const decision = chooseAiPlay({
      hand: combine(cards('2', 2), cards('4', 2), cards('9', 1)),
      tableCards: null,
      ruleContext: { currentLevel: '7' },
    })

    expect(decision.type).toBe('play')
    if (decision.type === 'play') {
      expect(decision.cards.map((card) => card.rank)).toEqual(['2', '2'])
    }
  })

  it('can lead a same-joker pair instead of wasting jokers as singles', () => {
    const decision = chooseAiPlay({
      hand: cards('SJ', 2),
      tableCards: null,
    })

    expect(decision.type).toBe('play')
    if (decision.type === 'play') {
      expect(decision.cards).toHaveLength(2)
      expect(decision.cards.every((card) => card.rank === 'SJ')).toBe(true)
    }
  })

  it('uses a small-joker pair to beat an opponent pair even when holding all four jokers', () => {
    const decision = chooseAiPlay({
      hand: combine(cards('SJ', 2), cards('BJ', 2), cards('4', 1)),
      tableCards: cards('A', 2),
      currentPlayer: 'east',
      teammate: 'west',
      opponents: ['south', 'north'],
      lastPlayPlayer: 'south',
      handCounts: { south: 1, east: 5, north: 8, west: 8 },
    })

    expect(decision.type).toBe('play')
    if (decision.type === 'play') {
      expect(decision.cards.map((card) => card.rank)).toEqual(['SJ', 'SJ'])
    }
  })

  it('can split a joker pair as a single to control the lead when holding many loose singles', () => {
    const decision = chooseAiPlay({
      hand: combine(cards('SJ', 2), cards('3', 1), cards('6', 1), cards('9', 1), cards('Q', 1)),
      tableCards: null,
    })

    expect(decision).toMatchObject({ type: 'play', cards: [{ rank: 'SJ' }] })
  })

  it('does not waste a heart level wildcard to make a small pair when leading', () => {
    const wild = deck.find((card) => card.rank === '2' && card.suit === 'hearts')!
    const decision = chooseAiPlay({
      hand: combine([wild], cards('3', 1), cards('9', 1), cards('K', 1)),
      tableCards: null,
      ruleContext: { currentLevel: '2' },
    })

    expect(decision.type).toBe('play')
    if (decision.type === 'play') {
      expect(decision.cards).toHaveLength(1)
      expect(decision.cards[0].id).not.toBe(wild.id)
    }
  })

  it('leads a useful combination before scattered singles in a normal opening', () => {
    const decision = chooseAiPlay({
      hand: combine(
        mixedStraight(['3', '4', '5', '6', '7']),
        cards('9', 1),
        cards('K', 1),
      ),
      tableCards: null,
    })

    expect(decision.type).toBe('play')
    if (decision.type === 'play') {
      expect(decision.cards).toHaveLength(5)
    }
  })

  it('clears a low orphan single before a longer combination when leading', () => {
    const decision = chooseAiPlay({
      hand: combine(
        cards('3', 1),
        mixedStraight(['6', '7', '8', '9', '10']),
        cards('A', 1),
      ),
      tableCards: null,
    })

    expect(decision).toMatchObject({ type: 'play', cards: [{ rank: '3' }] })
  })

  it('clears low orphan singles before spending a pair just because it has more cards', () => {
    const decision = chooseAiPlay({
      hand: combine(cards('3', 1), cards('4', 1), cards('9', 2), cards('K', 1)),
      tableCards: null,
    })

    expect(decision).toMatchObject({ type: 'play', cards: [{ rank: '3' }] })
  })

  it('leads the smaller full house instead of spending a larger triple first', () => {
    const decision = chooseAiPlay({
      hand: combine(cards('3', 3), cards('4', 3), cards('9', 2), cards('K', 2)),
      tableCards: null,
    })

    expect(decision.type).toBe('play')
    if (decision.type === 'play') {
      expect(decision.cards.map((card) => card.rank).sort()).toEqual(['3', '3', '3', '9', '9'])
    }
  })

  it('uses the smaller pair as the kicker when leading a full house', () => {
    const decision = chooseAiPlay({
      hand: combine(cards('3', 3), cards('4', 2), cards('A', 2)),
      tableCards: null,
    })

    expect(decision.type).toBe('play')
    if (decision.type === 'play') {
      expect(decision.cards.map((card) => card.rank).sort()).toEqual(['3', '3', '3', '4', '4'])
    }
  })

  it('exports candidate generation and hand quality for lookahead scoring', () => {
    const hand = combine(cards('3', 1), cards('4', 1), cards('5', 1), cards('6', 1), cards('7', 1))

    expect(generateCandidateMoves(hand, { hand, tableCards: null }).some((move) => move.type === 'play' && move.cards.length === 5)).toBe(true)
    expect(evaluateHandQuality(hand, '2').estimatedTurns).toBe(1)
  })
})
