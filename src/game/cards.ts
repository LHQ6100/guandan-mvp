export const SUITS = ['spades', 'hearts', 'clubs', 'diamonds'] as const
export type Suit = (typeof SUITS)[number]

export const NORMAL_RANKS = [
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  '10',
  'J',
  'Q',
  'K',
  'A',
  '2',
] as const
export const JOKER_RANKS = ['SJ', 'BJ'] as const
export type Rank = (typeof NORMAL_RANKS)[number] | (typeof JOKER_RANKS)[number]

export const RANKS: readonly Rank[] = [...NORMAL_RANKS, ...JOKER_RANKS]
export const RANK_WEIGHT: Record<Rank, number> = Object.fromEntries(
  RANKS.map((rank, index) => [rank, index]),
) as Record<Rank, number>

export interface Card {
  id: string
  rank: Rank
  suit: Suit | null
  deckIndex: 0 | 1
}

export type PlayerHands = [Card[], Card[], Card[], Card[]]

export interface CardOrderContext {
  currentLevel?: (typeof NORMAL_RANKS)[number]
}

export function createDeck(): Card[] {
  const cards: Card[] = []

  for (const deckIndex of [0, 1] as const) {
    for (const rank of NORMAL_RANKS) {
      for (const suit of SUITS) {
        cards.push({
          id: `${deckIndex}-${suit}-${rank}`,
          rank,
          suit,
          deckIndex,
        })
      }
    }

    for (const rank of JOKER_RANKS) {
      cards.push({
        id: `${deckIndex}-joker-${rank}`,
        rank,
        suit: null,
        deckIndex,
      })
    }
  }

  return cards
}

export function shuffleDeck(deck: readonly Card[], random = Math.random): Card[] {
  const shuffled = [...deck]

  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1))
    ;[shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]]
  }

  return shuffled
}

export function getRankWeight(rank: Rank, currentLevel?: (typeof NORMAL_RANKS)[number]): number {
  if (rank === 'SJ') {
    return 20
  }
  if (rank === 'BJ') {
    return 21
  }
  if (currentLevel !== undefined && rank === currentLevel) {
    return 19
  }
  if (currentLevel !== undefined && currentLevel !== '2' && rank === '2') {
    return -1
  }
  return RANK_WEIGHT[rank]
}

export function sortCards(cards: readonly Card[], context: CardOrderContext = {}): Card[] {
  const suitWeight: Record<Suit, number> = {
    clubs: 0,
    diamonds: 1,
    spades: 2,
    hearts: 3,
  }

  return [...cards].sort((left, right) => {
    const rankDifference =
      getRankWeight(left.rank, context.currentLevel) -
      getRankWeight(right.rank, context.currentLevel)
    if (rankDifference !== 0) {
      return rankDifference
    }

    const leftSuit = left.suit === null ? 4 : suitWeight[left.suit]
    const rightSuit = right.suit === null ? 4 : suitWeight[right.suit]
    return leftSuit - rightSuit || left.deckIndex - right.deckIndex
  })
}

export function dealCards(deck: readonly Card[], context: CardOrderContext = {}): PlayerHands {
  if (deck.length !== 108) {
    throw new Error('A Guandan deal requires exactly 108 cards.')
  }

  const hands: PlayerHands = [[], [], [], []]
  deck.forEach((card, index) => {
    hands[index % 4].push(card)
  })

  return hands.map((hand) => sortCards(hand, context)) as PlayerHands
}
