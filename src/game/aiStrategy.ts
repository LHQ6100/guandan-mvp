import type { Card } from './cards'
import type { AnalyzedHand } from './handAnalyzer'
import type { LevelRank } from './level'
import type { PlayerPosition, TributePhase } from './types'

export type ScoredMove = { type: 'play'; cards: Card[]; hand: AnalyzedHand } | { type: 'pass' }

export interface AiStrategyContext {
  currentPlayer: PlayerPosition
  teammate: PlayerPosition
  opponents: PlayerPosition[]
  handCounts: Record<PlayerPosition, number>
  lastPlay: AnalyzedHand | null
  lastPlayPlayer: PlayerPosition | null
  rankings: readonly PlayerPosition[]
  currentLevel: LevelRank
  tributeState: TributePhase
  leading: boolean
}

function isBomb(hand: AnalyzedHand): boolean {
  return hand.type === 'bomb' || hand.type === 'straightFlush' || hand.type === 'jokerBomb'
}

export function scoreMove(move: ScoredMove, context: AiStrategyContext): number {
  const teammateLeading = context.lastPlayPlayer === context.teammate
  const endangeredOpponent = context.opponents.some((player) => context.handCounts[player] <= 3)
  const selfNearFinish = context.handCounts[context.currentPlayer] <= 8
  const selfCanSpendBomb = context.handCounts[context.currentPlayer] <= 3

  if (move.type === 'pass') {
    if (context.leading) {
      return Number.NEGATIVE_INFINITY
    }
    if (teammateLeading) {
      return context.handCounts[context.teammate] <= 3 ? 900 : 150
    }
    return endangeredOpponent ? -300 : 0
  }

  const hand = move.hand
  let score = move.cards.length * 8 - hand.mainRankWeight
  const bomb = isBomb(hand)
  const productiveTypes: AnalyzedHand['type'][] = [
    'straight',
    'consecutivePairs',
    'consecutiveTriples',
    'tripleRunWithPairs',
    'fullHouse',
  ]

  if (context.leading && productiveTypes.includes(hand.type)) {
    score += 52 + move.cards.length * 3
  }
  if (context.leading && hand.type === 'single') {
    score += 12
  }
  if (teammateLeading) {
    score -= context.handCounts[context.teammate] <= 3 ? 1000 : 140
  }
  if (!context.leading && !teammateLeading && endangeredOpponent) {
    score += 145
  }
  if (selfNearFinish) {
    score += move.cards.length * 35
  }
  if (bomb) {
    score -= 100
    if (selfCanSpendBomb || (!teammateLeading && endangeredOpponent)) {
      score += 170
    }
  }
  if (hand.wildcardCount > 0) {
    const valuableUse = ['straight', 'straightFlush', 'bomb', 'fullHouse', 'tripleRunWithPairs'].includes(hand.type)
    score += valuableUse ? 22 : -65
  }
  return score
}
