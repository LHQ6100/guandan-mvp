import { describe, expect, it } from 'vitest'
import { createDeck, type Card, type Rank, type Suit } from './cards'
import { analyzeHand, findStraightFlushes, type HandType } from './handAnalyzer'

const deck = createDeck()

function cards(rank: Rank, count: number): Card[] {
  const selection = deck.filter((card) => card.rank === rank).slice(0, count)
  if (selection.length !== count) {
    throw new Error(`Not enough ${rank} cards for test.`)
  }
  return selection
}

function combine(...sets: Card[][]): Card[] {
  return sets.flat()
}

function suited(suit: Suit, ranks: Rank[]): Card[] {
  return ranks.map((rank) => deck.find((card) => card.suit === suit && card.rank === rank)!)
}

function expectType(hand: Card[], type: HandType, mainRank: Rank) {
  expect(analyzeHand(hand)).toMatchObject({ type, mainRank, cardCount: hand.length })
}

describe('analyzeHand', () => {
  it('recognizes single cards, pairs and triples', () => {
    expectType(cards('3', 1), 'single', '3')
    expectType(cards('K', 2), 'pair', 'K')
    expectType(cards('2', 3), 'triple', '2')
  })

  it('recognizes full houses using the triple rank for comparison', () => {
    expectType(combine(cards('9', 3), cards('4', 2)), 'fullHouse', '9')
  })

  it('recognizes exactly five-card straights by face sequence including A2345 and 10JQKA', () => {
    expectType(
      [
        suited('spades', ['A'])[0],
        suited('hearts', ['2'])[0],
        suited('clubs', ['3'])[0],
        suited('diamonds', ['4'])[0],
        suited('spades', ['5'])[0],
      ],
      'straight',
      '5',
    )
    expectType(
      [
        suited('spades', ['3'])[0],
        suited('hearts', ['4'])[0],
        suited('clubs', ['5'])[0],
        suited('diamonds', ['6'])[0],
        suited('spades', ['7'])[0],
      ],
      'straight',
      '7',
    )
    expectType(
      [
        suited('hearts', ['10'])[0],
        suited('clubs', ['J'])[0],
        suited('diamonds', ['Q'])[0],
        suited('spades', ['K'])[0],
        suited('hearts', ['A'])[0],
      ],
      'straight',
      'A',
    )
  })

  it('keeps 10JQKA valid when K or A is the current level', () => {
    const mixed10ToA = [
      suited('spades', ['10'])[0],
      suited('hearts', ['J'])[0],
      suited('clubs', ['Q'])[0],
      suited('diamonds', ['K'])[0],
      suited('spades', ['A'])[0],
    ]

    expect(analyzeHand(mixed10ToA, { currentLevel: 'K' })).toMatchObject({
      type: 'straight',
      mainRank: 'A',
    })
    expect(analyzeHand(mixed10ToA, { currentLevel: 'A' })).toMatchObject({
      type: 'straight',
      mainRank: 'A',
    })
    expect(analyzeHand(suited('hearts', ['10', 'J', 'Q', 'K', 'A']), { currentLevel: 'K' })).toMatchObject({
      type: 'straightFlush',
      mainRank: 'A',
    })
  })

  it('recognizes a five-card straight flush as a bomb', () => {
    expect(analyzeHand(suited('hearts', ['6', '7', '8', '9', '10']))).toMatchObject({
      type: 'straightFlush',
      mainRank: '10',
      bombSize: 5,
    })
  })

  it('recognizes exactly three consecutive pairs', () => {
    expectType(combine(cards('5', 2), cards('6', 2), cards('7', 2)), 'consecutivePairs', '7')
    expect(analyzeHand(combine(cards('9', 2), cards('10', 2), cards('J', 2), cards('Q', 2)))).toBeNull()
  })

  it('allows 2 and the current level in consecutive pairs because sequences follow face values', () => {
    expect(analyzeHand(combine(cards('2', 2), cards('3', 2), cards('4', 2)), { currentLevel: '2' })).toMatchObject({
      type: 'consecutivePairs',
      mainRank: '4',
    })
    expect(analyzeHand(combine(cards('2', 2), cards('3', 2), cards('4', 2)), { currentLevel: '4' })).toMatchObject({
      type: 'consecutivePairs',
      mainRank: '4',
    })
  })

  it('recognizes exactly two consecutive triples', () => {
    expectType(combine(cards('6', 3), cards('7', 3)), 'consecutiveTriples', '7')
    expect(analyzeHand(combine(cards('J', 3), cards('Q', 3), cards('K', 3)))).toBeNull()
  })

  it('rejects any play over six cards, including triple-run-with-pairs', () => {
    expect(analyzeHand(combine(cards('3', 3), cards('4', 3), cards('5', 2), cards('6', 2)))).toBeNull()
  })

  it('recognizes same-rank bombs from four through six cards', () => {
    expect(analyzeHand(cards('8', 4))).toMatchObject({ type: 'bomb', mainRank: '8', bombSize: 4 })
    expect(analyzeHand(cards('A', 6))).toMatchObject({ type: 'bomb', mainRank: 'A', bombSize: 6 })
    expect(analyzeHand(cards('A', 7))).toBeNull()
  })

  it('recognizes two small and two big jokers as the highest bomb', () => {
    expect(analyzeHand(combine(cards('SJ', 2), cards('BJ', 2)))).toMatchObject({
      type: 'jokerBomb',
      mainRank: 'BJ',
      bombSize: 4,
    })
  })

  it('allows joker singles and same-rank joker pairs only outside the joker bomb', () => {
    expectType(cards('SJ', 1), 'single', 'SJ')
    expectType(cards('BJ', 1), 'single', 'BJ')
    expectType(cards('SJ', 2), 'pair', 'SJ')
    expectType(cards('BJ', 2), 'pair', 'BJ')
    expect(analyzeHand(combine(cards('SJ', 1), cards('BJ', 1)))).toBeNull()
    expect(analyzeHand(combine(cards('SJ', 2), cards('BJ', 1)))).toBeNull()
    expect(analyzeHand(combine(cards('SJ', 1), cards('BJ', 2)))).toBeNull()
  })

  it('does not allow jokers to be used as the pair in a full house', () => {
    expect(analyzeHand(combine(cards('8', 3), cards('SJ', 2)))).toBeNull()
    expect(analyzeHand(combine(cards('8', 3), cards('BJ', 2)))).toBeNull()
  })

  it('rejects unsupported or malformed card groups', () => {
    expect(analyzeHand([])).toBeNull()
    expect(analyzeHand(combine(cards('3', 2), cards('4', 1)))).toBeNull()
    expect(analyzeHand(combine(cards('3', 1), cards('5', 1), cards('6', 1), cards('7', 1), cards('8', 1)))).toBeNull()
  })

  it('allows 2 in continuous hand types but still rejects jokers', () => {
    expect(analyzeHand(combine(cards('J', 1), cards('Q', 1), cards('K', 1), cards('A', 1), cards('2', 1)))).toBeNull()
    expect(analyzeHand(combine(cards('Q', 2), cards('K', 2), cards('A', 2), cards('2', 2)))).toBeNull()
    expect(analyzeHand(combine(cards('A', 3), cards('2', 3)))).toBeNull()
    expect(analyzeHand([
      suited('spades', ['A'])[0],
      suited('hearts', ['2'])[0],
      suited('clubs', ['3'])[0],
      suited('diamonds', ['4'])[0],
      suited('spades', ['5'])[0],
    ])).toMatchObject({
      type: 'straight',
      mainRank: '5',
    })
    expect(analyzeHand(combine(cards('A', 1), cards('2', 1), cards('SJ', 1), cards('BJ', 1), cards('K', 1)))).toBeNull()
  })

  it('uses heart level cards as wildcards and records their interpretation', () => {
    const wild = deck.find((card) => card.rank === '7' && card.suit === 'hearts')!
    const hand = analyzeHand(combine(cards('9', 3), [wild]), { currentLevel: '7' })

    expect(hand).toMatchObject({
      type: 'bomb',
      mainRank: '9',
      wildcardCount: 1,
      substitutions: [{ cardId: wild.id, substituteRank: '9' }],
    })
  })

  it('allows a heart level card to complete a straight flush', () => {
    const wild = deck.find((card) => card.rank === '6' && card.suit === 'hearts')!
    const hand = analyzeHand(
      combine(suited('hearts', ['7', '8', '9', '10']), [wild]),
      { currentLevel: '6' },
    )

    expect(hand).toMatchObject({ type: 'straightFlush', mainRank: 'J', wildcardCount: 1 })
  })
})

describe('findStraightFlushes', () => {
  it('finds five consecutive cards of the same suit in the player hand', () => {
    const matches = findStraightFlushes(
      combine(suited('hearts', ['6', '7', '8', '9', '10']), cards('A', 1)),
    )

    expect(matches).toHaveLength(1)
    expect(matches[0].suit).toBe('hearts')
    expect(matches[0].cards.map((card) => card.rank)).toEqual(['6', '7', '8', '9', '10'])
  })

  it('does not report mixed suits but does report valid A2345 straight flushes', () => {
    expect(
      findStraightFlushes([
        ...suited('spades', ['J', 'Q', 'K', 'A']),
        ...suited('hearts', ['10']),
      ]),
    ).toEqual([])
    expect(findStraightFlushes(suited('clubs', ['A', '2', '3', '4', '5']))).toHaveLength(1)
  })
})
