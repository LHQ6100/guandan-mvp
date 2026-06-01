import { RANKS, type Card, type Rank } from './cards'
import { findStraightFlushes } from './handAnalyzer'
import type { LevelRank } from './level'
import { teammateOf } from './team'
import type { PlayerPosition, TeamMap } from './types'

export interface CardMemoryInput {
  playedCards: readonly Card[]
  hands: Record<PlayerPosition, readonly Card[]>
  teams: TeamMap
  perspective?: PlayerPosition
  currentLevel?: LevelRank
  includeStraightFlushBombs?: boolean
}

export interface RankMemory {
  rank: Rank
  played: number
  remaining: number
  total: number
}

export type BombLocation = 'self' | 'teammate' | 'opponent' | 'mixed'

export interface BombMemory {
  type: 'rankBomb' | 'straightFlush' | 'jokerBomb'
  label: string
  owner: PlayerPosition
  location: BombLocation
  cardCount: number
  certainty: 'known'
}

export interface CardMemoryReport {
  playedJokers: {
    small: number
    big: number
  }
  rankCounts: RankMemory[]
  likelyBombs: BombMemory[]
  possibleRankBombs: RankMemory[]
}

function totalCopies(rank: Rank): number {
  if (rank === 'SJ' || rank === 'BJ') return 2
  return 8
}

function locationOf(owner: PlayerPosition, perspective: PlayerPosition, teams: TeamMap): BombLocation {
  if (owner === perspective) return 'self'
  if (owner === teammateOf(perspective, teams)) return 'teammate'
  return 'opponent'
}

function rankLabel(rank: Rank): string {
  if (rank === 'SJ') return '小王'
  if (rank === 'BJ') return '大王'
  return rank
}

export function buildCardMemoryReport(input: CardMemoryInput): CardMemoryReport {
  const perspective = input.perspective ?? 'south'
  const includeStraightFlushBombs = input.includeStraightFlushBombs ?? true
  const playedCounts = new Map<Rank, number>()
  for (const card of input.playedCards) {
    playedCounts.set(card.rank, (playedCounts.get(card.rank) ?? 0) + 1)
  }

  const rankCounts = RANKS.map((rank) => {
    const played = playedCounts.get(rank) ?? 0
    const total = totalCopies(rank)
    return { rank, played, remaining: total - played, total }
  })

  const likelyBombs: BombMemory[] = []
  for (const [owner, hand] of Object.entries(input.hands) as Array<[PlayerPosition, readonly Card[]]>) {
    for (const rank of RANKS) {
      if (rank === 'SJ' || rank === 'BJ') continue
      const count = hand.filter((card) => card.rank === rank).length
      if (count >= 4) {
        likelyBombs.push({
          type: 'rankBomb',
          label: `${rankLabel(rank)} ${count} 炸`,
          owner,
          location: locationOf(owner, perspective, input.teams),
          cardCount: count,
          certainty: 'known',
        })
      }
    }

    const smallJokers = hand.filter((card) => card.rank === 'SJ').length
    const bigJokers = hand.filter((card) => card.rank === 'BJ').length
    if (smallJokers >= 2 && bigJokers >= 2) {
      likelyBombs.push({
        type: 'jokerBomb',
        label: '王炸',
        owner,
        location: locationOf(owner, perspective, input.teams),
        cardCount: 4,
        certainty: 'known',
      })
    }

    if (includeStraightFlushBombs) {
      for (const match of findStraightFlushes(hand, { currentLevel: input.currentLevel })) {
        likelyBombs.push({
          type: 'straightFlush',
          label: `同花顺 ${match.cards.map((card) => rankLabel(card.rank)).join('-')}`,
          owner,
          location: locationOf(owner, perspective, input.teams),
          cardCount: 5,
          certainty: 'known',
        })
      }
    }
  }

  const possibleRankBombs = rankCounts.filter((item) => item.rank !== 'SJ' && item.rank !== 'BJ' && item.remaining >= 4)

  return {
    playedJokers: {
      small: playedCounts.get('SJ') ?? 0,
      big: playedCounts.get('BJ') ?? 0,
    },
    rankCounts,
    likelyBombs,
    possibleRankBombs,
  }
}
