import {
  NORMAL_RANKS,
  SUITS,
  getRankWeight,
  sortCards,
  type Card,
  type Rank,
  type Suit,
} from './cards'
import { DEFAULT_GAME_CONFIG, type GameConfig } from './config'
import type { LevelRank } from './level'
import { isWildCard, type WildcardSubstitution } from './wildcard'

export type HandType =
  | 'single'
  | 'pair'
  | 'triple'
  | 'fullHouse'
  | 'straight'
  | 'straightFlush'
  | 'consecutivePairs'
  | 'consecutiveTriples'
  | 'tripleRunWithPairs'
  | 'bomb'
  | 'jokerBomb'

export interface RuleContext {
  currentLevel?: LevelRank
  config?: GameConfig
}

export interface AnalyzedHand {
  type: HandType
  originalCards: Card[]
  cardCount: number
  mainRank: Rank
  mainRankWeight: number
  bombSize?: number
  wildcardCount: number
  substitutions: WildcardSubstitution[]
}

export interface StraightFlushMatch {
  suit: Suit
  cards: Card[]
}

const FACE_SEQUENCE_RANKS: Rank[] = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A']

function sequenceWindows(length: number): Rank[][] {
  const windows: Rank[][] = []
  if (length === 5) {
    windows.push(['A', '2', '3', '4', '5'])
  }
  for (let start = 0; start + length <= FACE_SEQUENCE_RANKS.length; start += 1) {
    windows.push(FACE_SEQUENCE_RANKS.slice(start, start + length))
  }
  return windows
}

function sequenceRankWeight(rank: Rank): number {
  if (rank === 'SJ' || rank === 'BJ') return -1
  return FACE_SEQUENCE_RANKS.indexOf(rank)
}

function configFor(context: RuleContext): GameConfig {
  return context.config ?? DEFAULT_GAME_CONFIG
}

function groupCards(cards: readonly Card[]): Map<Rank, Card[]> {
  const groups = new Map<Rank, Card[]>()
  for (const card of cards) {
    const group = groups.get(card.rank) ?? []
    group.push(card)
    groups.set(card.rank, group)
  }
  return groups
}

function sequenceMainRank(groups: Map<Rank, Card[]>, requiredGroupSize: number, context: RuleContext): Rank | null {
  void context
  const ranks = [...groups.keys()]
  if (ranks.some((rank) => rank === 'SJ' || rank === 'BJ') || [...groups.values()].some((group) => group.length !== requiredGroupSize)) {
    return null
  }
  const rankSet = new Set(ranks)
  const window = sequenceWindows(groups.size).find((candidate) =>
    candidate.length === groups.size && candidate.every((rank) => rankSet.has(rank)),
  )
  return window?.[window.length - 1] ?? null
}

function analyzed(
  type: HandType,
  originalCards: readonly Card[],
  mainRank: Rank,
  substitutions: WildcardSubstitution[],
  context: RuleContext,
  bombSize?: number,
): AnalyzedHand {
  const sequenceTypes: HandType[] = ['straight', 'straightFlush', 'consecutivePairs', 'consecutiveTriples', 'tripleRunWithPairs']
  const mainRankWeight = sequenceTypes.includes(type) ? sequenceRankWeight(mainRank) : getRankWeight(mainRank, context.currentLevel)
  return {
    type,
    originalCards: [...originalCards],
    cardCount: originalCards.length,
    mainRank,
    mainRankWeight,
    ...(bombSize === undefined ? {} : { bombSize }),
    wildcardCount: substitutions.length,
    substitutions,
  }
}

function analyzeResolved(
  originalCards: readonly Card[],
  cards: readonly Card[],
  substitutions: WildcardSubstitution[],
  context: RuleContext,
): AnalyzedHand | null {
  const groups = groupCards(cards)
  const counts = [...groups.values()].map((group) => group.length).sort((left, right) => left - right)
  const onlyRank = groups.size === 1 ? cards[0].rank : null
  const jokerCount = (groups.get('SJ')?.length ?? 0) + (groups.get('BJ')?.length ?? 0)

  if (cards.length === 4 && groups.get('SJ')?.length === 2 && groups.get('BJ')?.length === 2) {
    return analyzed('jokerBomb', originalCards, 'BJ', substitutions, context, 4)
  }
  if (jokerCount > 0) {
    if (cards.length === 1 && onlyRank !== null) {
      return analyzed('single', originalCards, onlyRank, substitutions, context)
    }
    if (cards.length === 2 && onlyRank !== null) {
      return analyzed('pair', originalCards, onlyRank, substitutions, context)
    }
    return null
  }
  if (onlyRank !== null && cards.length >= 4) {
    return analyzed('bomb', originalCards, onlyRank, substitutions, context, cards.length)
  }
  if (cards.length === 1 && onlyRank !== null) {
    return analyzed('single', originalCards, onlyRank, substitutions, context)
  }
  if (cards.length === 2 && onlyRank !== null) {
    return analyzed('pair', originalCards, onlyRank, substitutions, context)
  }
  if (cards.length === 3 && onlyRank !== null) {
    return analyzed('triple', originalCards, onlyRank, substitutions, context)
  }
  if (cards.length === 5 && counts.length === 2 && counts[0] === 2 && counts[1] === 3) {
    const tripleRank = [...groups.entries()].find(([, group]) => group.length === 3)?.[0]
    return tripleRank === undefined
      ? null
      : analyzed('fullHouse', originalCards, tripleRank, substitutions, context)
  }
  if (cards.length === 5 && groups.size === 5) {
    const mainRank = sequenceMainRank(groups, 1, context)
    if (mainRank === null) {
      return null
    }
    const suit = cards[0].suit
    if (
      configFor(context).allowStraightFlushBomb &&
      suit !== null &&
      cards.every((card) => card.suit === suit)
    ) {
      return analyzed('straightFlush', originalCards, mainRank, substitutions, context, 5)
    }
    return analyzed('straight', originalCards, mainRank, substitutions, context)
  }
  if (cards.length === 6 && groups.size === 3) {
    const mainRank = sequenceMainRank(groups, 2, context)
    if (mainRank !== null) {
      return analyzed('consecutivePairs', originalCards, mainRank, substitutions, context)
    }
  }
  if (cards.length >= 6 && cards.length % 3 === 0 && groups.size >= 2) {
    const mainRank = sequenceMainRank(groups, 3, context)
    if (mainRank !== null) {
      return analyzed('consecutiveTriples', originalCards, mainRank, substitutions, context)
    }
  }
  return null
}

function resolvedOptions(cards: readonly Card[], context: RuleContext): Array<{
  cards: Card[]
  substitutions: WildcardSubstitution[]
}> {
  const wildCards = cards.filter((card) => isWildCard(card, context.currentLevel))
  if (wildCards.length === 0) {
    return [{ cards: [...cards], substitutions: [] }]
  }
  const options: Array<{ cards: Card[]; substitutions: WildcardSubstitution[] }> = []
  function assign(index: number, ranks: Rank[]) {
    if (index < wildCards.length) {
      for (const rank of NORMAL_RANKS) {
        assign(index + 1, [...ranks, rank])
      }
      return
    }
    const substitutions = wildCards.map((card, wildcardIndex) => ({
      cardId: card.id,
      substituteRank: ranks[wildcardIndex],
    }))
    const replacementById = new Map(substitutions.map((substitution) => [substitution.cardId, substitution.substituteRank]))
    options.push({
      cards: cards.map((card) => (
        replacementById.has(card.id) ? { ...card, rank: replacementById.get(card.id)! } : card
      )),
      substitutions,
    })
  }
  assign(0, [])
  return options
}

function analysisValue(hand: AnalyzedHand): [number, number, number] {
  if (hand.type === 'jokerBomb') return [10, hand.cardCount, hand.mainRankWeight]
  if (hand.type === 'straightFlush') return [9, hand.cardCount, hand.mainRankWeight]
  if (hand.type === 'bomb') return [8, hand.cardCount, hand.mainRankWeight]
  const ordinary: Record<Exclude<HandType, 'jokerBomb' | 'straightFlush' | 'bomb'>, number> = {
    single: 0,
    pair: 1,
    triple: 2,
    fullHouse: 3,
    straight: 4,
    consecutivePairs: 5,
    consecutiveTriples: 6,
    tripleRunWithPairs: 7,
  }
  return [ordinary[hand.type], hand.cardCount, hand.mainRankWeight]
}

export function analyzeHandOptions(cards: readonly Card[], context: RuleContext = {}): AnalyzedHand[] {
  if (cards.length === 0 || cards.length > 6) {
    return []
  }
  const unique = new Map<string, AnalyzedHand>()
  for (const option of resolvedOptions(cards, context)) {
    const result = analyzeResolved(cards, option.cards, option.substitutions, context)
    if (result !== null) {
      const key = `${result.type}-${result.cardCount}-${result.mainRank}-${result.substitutions.map((item) => item.substituteRank).join('-')}`
      unique.set(key, result)
    }
  }
  return [...unique.values()]
}

export function analyzeHand(cards: readonly Card[], context: RuleContext = {}): AnalyzedHand | null {
  return analyzeHandOptions(cards, context).sort((left, right) => {
    const leftValue = analysisValue(left)
    const rightValue = analysisValue(right)
    return rightValue[0] - leftValue[0] || rightValue[1] - leftValue[1] || rightValue[2] - leftValue[2]
  })[0] ?? null
}

export function findStraightFlushes(cards: readonly Card[], context: RuleContext = {}): StraightFlushMatch[] {
  const matches: StraightFlushMatch[] = []
  for (const suit of SUITS) {
    for (const ranks of sequenceWindows(5)) {
      const available = [...cards]
      const selected: Card[] = []
      for (const rank of ranks) {
        const exactIndex = available.findIndex((card) => card.suit === suit && card.rank === rank && !isWildCard(card, context.currentLevel))
        if (exactIndex >= 0) {
          selected.push(available.splice(exactIndex, 1)[0])
          continue
        }
        const wildIndex = suit === 'hearts'
          ? available.findIndex((card) => isWildCard(card, context.currentLevel))
          : -1
        if (wildIndex >= 0) {
          selected.push(available.splice(wildIndex, 1)[0])
        }
      }
      if (selected.length === 5) {
        matches.push({ suit, cards: sortCards(selected, context) })
      }
    }
  }
  return matches
}
