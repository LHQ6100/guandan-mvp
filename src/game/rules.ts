import type { Card } from './cards'
import { analyzeHand, analyzeHandOptions, type AnalyzedHand, type RuleContext } from './handAnalyzer'

export interface PlayValidation {
  valid: boolean
  reason?: string
  hand?: AnalyzedHand
}

export function isBomb(hand: AnalyzedHand): boolean {
  return hand.type === 'bomb' || hand.type === 'straightFlush' || hand.type === 'jokerBomb'
}

function bombTier(hand: AnalyzedHand): number {
  if (hand.type === 'jokerBomb') {
    return Number.MAX_SAFE_INTEGER
  }
  return hand.type === 'straightFlush' ? 11 : hand.cardCount * 2
}

export function canBeat(candidate: AnalyzedHand, previous: AnalyzedHand): boolean {
  if (candidate.type === 'jokerBomb') {
    return previous.type !== 'jokerBomb'
  }
  if (previous.type === 'jokerBomb') {
    return false
  }
  if (isBomb(candidate)) {
    if (!isBomb(previous)) {
      return true
    }
    if (bombTier(candidate) !== bombTier(previous)) {
      return bombTier(candidate) > bombTier(previous)
    }
    return candidate.mainRankWeight > previous.mainRankWeight
  }
  if (isBomb(previous)) {
    return false
  }
  return (
    candidate.type === previous.type &&
    candidate.cardCount === previous.cardCount &&
    candidate.mainRankWeight > previous.mainRankWeight
  )
}

export function validatePlay(
  cards: readonly Card[],
  previousCards: readonly Card[] | null,
  context: RuleContext = {},
): PlayValidation {
  const hands = analyzeHandOptions(cards, context)
  if (hands.length === 0) {
    return { valid: false, reason: '所选牌不构成支持的牌型。' }
  }
  if (previousCards === null || previousCards.length === 0) {
    return { valid: true, hand: analyzeHand(cards, context)! }
  }
  const previous = analyzeHand(previousCards, context)
  if (previous === null) {
    return { valid: false, reason: '桌面牌型无效，无法比较。' }
  }
  const winningHands = hands.filter((hand) => canBeat(hand, previous))
  const hand = winningHands.sort((left, right) => right.mainRankWeight - left.mainRankWeight)[0]
  if (hand === undefined) {
    return { valid: false, reason: '所选牌无法压过当前桌面牌。', hand: analyzeHand(cards, context)! }
  }
  return { valid: true, hand }
}
