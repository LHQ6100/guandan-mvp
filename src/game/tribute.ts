import { getRankWeight, type Card } from './cards'
import type { GameConfig } from './config'
import type { LevelRank } from './level'
import type { PlayerPosition, TeamMap, TributeTransfer } from './types'
import { isWildCard } from './wildcard'

export type HandsByPlayer = Record<PlayerPosition, readonly Card[]>

export interface TributeSetup {
  antiTribute: boolean
  pendingTributes: TributeTransfer[]
  pendingReturns: TributeTransfer[]
}

function transfer(from: PlayerPosition, to: PlayerPosition): TributeTransfer {
  return { from, to, cardId: null, complete: false, accepted: false }
}

export function createTributeSetup(
  rankings: readonly PlayerPosition[],
  hands: HandsByPlayer,
  teams: TeamMap,
): TributeSetup {
  if (rankings.length !== 4) {
    return { antiTribute: false, pendingTributes: [], pendingReturns: [] }
  }

  const doubleTribute = teams[rankings[2]] === teams[rankings[3]]
  const pendingTributes = doubleTribute
    ? [
      transfer(rankings[3], rankings[0]),
      transfer(rankings[2], rankings[1]),
    ]
    : [transfer(rankings[3], rankings[0])]
  const contributors = pendingTributes.map((item) => item.from)
  const bigJokers = contributors.flatMap((player) => hands[player]).filter((card) => card.rank === 'BJ').length
  const antiTribute = bigJokers >= 2

  return {
    antiTribute,
    pendingTributes: antiTribute ? [] : pendingTributes,
    pendingReturns: antiTribute
      ? []
      : pendingTributes.map((item) => transfer(item.to, item.from)),
  }
}

export function eligibleTributeCards(
  hand: readonly Card[],
  currentLevel: LevelRank,
  config: GameConfig,
): Card[] {
  const eligible = hand.filter((card) => config.tributeCanGiveWild || !isWildCard(card, currentLevel))
  const maximumWeight = eligible.reduce(
    (weight, card) => Math.max(weight, getRankWeight(card.rank, currentLevel)),
    Number.NEGATIVE_INFINITY,
  )
  return eligible.filter((card) => getRankWeight(card.rank, currentLevel) === maximumWeight)
}

export function selectAutomaticTribute(
  hand: readonly Card[],
  currentLevel: LevelRank,
  config: GameConfig,
): Card | null {
  return [...eligibleTributeCards(hand, currentLevel, config)].sort(
    (left, right) => getRankWeight(right.rank, currentLevel) - getRankWeight(left.rank, currentLevel),
  )[0] ?? null
}

const RETURNABLE_RANKS = new Set(['2', '3', '4', '5', '6', '7', '8', '9', '10'])

export function eligibleReturnCards(hand: readonly Card[], currentLevel: LevelRank): Card[] {
  return hand.filter(
    (card) => card.suit !== null && RETURNABLE_RANKS.has(card.rank) && !isWildCard(card, currentLevel),
  )
}

export function fallbackReturnCards(hand: readonly Card[], currentLevel: LevelRank): Card[] {
  const nonWildNumberCards = hand.filter(
    (card) => card.suit !== null && !isWildCard(card, currentLevel),
  )
  if (nonWildNumberCards.length > 0) return nonWildNumberCards
  return hand.filter((card) => card.suit !== null)
}

export function selectAutomaticReturn(hand: readonly Card[], currentLevel: LevelRank): Card | null {
  const eligible = eligibleReturnCards(hand, currentLevel)
  const fallback = eligible.length > 0 ? eligible : fallbackReturnCards(hand, currentLevel)
  return [...fallback].sort(
    (left, right) => getRankWeight(left.rank, currentLevel) - getRankWeight(right.rank, currentLevel),
  )[0] ?? null
}
