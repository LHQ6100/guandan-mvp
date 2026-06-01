import { getRankWeight, NORMAL_RANKS, RANK_WEIGHT, sortCards, type Card, type Rank } from './cards'
import type { CardMemoryReport } from './cardMemory'
import { analyzeHand, findStraightFlushes, type AnalyzedHand, type RuleContext } from './handAnalyzer'
import type { LevelRank } from './level'
import { validatePlay } from './rules'
import type { PlayerPosition, TributePhase } from './types'
import { isWildCard } from './wildcard'

export interface AiContext {
  hand: readonly Card[]
  tableCards: readonly Card[] | null
  ruleContext?: RuleContext
  currentPlayer?: PlayerPosition
  teammate?: PlayerPosition
  opponents?: PlayerPosition[]
  handCounts?: Record<PlayerPosition, number>
  lastPlayPlayer?: PlayerPosition | null
  rankings?: readonly PlayerPosition[]
  tributeState?: TributePhase
  lastPlayByTeammate?: boolean
  teammateCardsRemaining?: number
  cardMemory?: CardMemoryReport
}

export type AiDecision = { type: 'play'; cards: Card[] } | { type: 'pass' }

export type CandidateMove = { type: 'play'; cards: Card[]; hand: AnalyzedHand } | { type: 'pass' }

export interface AiStrategyContext {
  hand: readonly Card[]
  tableCards: readonly Card[] | null
  ruleContext: RuleContext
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
  qualityCache: Map<string, HandQuality>
  cardMemory: CardMemoryReport | null
}

export interface HandQuality {
  estimatedTurns: number
  singles: number
  combinations: number
  bombs: number
  wildcards: number
  score: number
}

function rankGroups(hand: readonly Card[], context: RuleContext): Map<Rank, Card[]> {
  const groups = new Map<Rank, Card[]>()
  for (const card of sortCards(hand, context)) {
    if (isWildCard(card, context.currentLevel)) continue
    const cards = groups.get(card.rank) ?? []
    cards.push(card)
    groups.set(card.rank, cards)
  }
  return groups
}

function addCandidate(candidates: Map<string, Card[]>, cards: readonly Card[], context: RuleContext) {
  const sorted = sortCards(cards, context)
  if (analyzeHand(sorted, context) === null) return
  candidates.set(sorted.map((card) => card.id).join('|'), sorted)
}

function takePattern(
  groups: Map<Rank, Card[]>,
  wild: Card[],
  requirements: Array<[Rank, number]>,
): Card[] | null {
  const selected: Card[] = []
  let usedWild = 0
  for (const [rank, count] of requirements) {
    const exact = groups.get(rank)?.slice(0, count) ?? []
    selected.push(...exact)
    const missing = count - exact.length
    if (missing > wild.length - usedWild) return null
    selected.push(...wild.slice(usedWild, usedWild + missing))
    usedWild += missing
  }
  return selected
}

function sequenceRanks(context: RuleContext): Rank[] {
  void context
  return ['2', ...NORMAL_RANKS.filter((rank) => rank !== '2')]
}

function addRuns(
  candidates: Map<string, Card[]>,
  groups: Map<Rank, Card[]>,
  wild: Card[],
  groupSize: number,
  minimumRanks: number,
  context: RuleContext,
) {
  const ranks = sequenceRanks(context)
  const maximumRanks = Math.min(ranks.length, Math.floor(6 / groupSize))
  for (let length = minimumRanks; length <= maximumRanks; length += 1) {
    if (groupSize === 1 && length === 5) {
      const wheel = takePattern(groups, wild, (['A', '2', '3', '4', '5'] as Rank[]).map((rank) => [rank, groupSize]))
      if (wheel !== null) addCandidate(candidates, wheel, context)
    }
    for (let start = 0; start + length <= ranks.length; start += 1) {
      const cards = takePattern(groups, wild, ranks.slice(start, start + length).map((rank) => [rank, groupSize]))
      if (cards !== null) addCandidate(candidates, cards, context)
    }
  }
}

export function generateCandidatePlays(hand: readonly Card[], context: RuleContext = {}): Card[][] {
  const groups = rankGroups(hand, context)
  const wild = hand.filter((card) => isWildCard(card, context.currentLevel))
  const candidates = new Map<string, Card[]>()

  for (const card of hand) addCandidate(candidates, [card], context)
  for (const rank of NORMAL_RANKS) {
    const maximum = Math.min(6, (groups.get(rank)?.length ?? 0) + wild.length)
    for (let count = 2; count <= maximum; count += 1) {
      const cards = takePattern(groups, wild, [[rank, count]])
      if (cards !== null) addCandidate(candidates, cards, context)
    }
  }
  for (const tripleRank of NORMAL_RANKS) {
    for (const pairRank of NORMAL_RANKS) {
      if (pairRank === tripleRank) continue
      const cards = takePattern(groups, wild, [[tripleRank, 3], [pairRank, 2]])
      if (cards !== null) addCandidate(candidates, cards, context)
    }
  }

  addRuns(candidates, groups, wild, 1, 5, context)
  addRuns(candidates, groups, wild, 2, 3, context)
  addRuns(candidates, groups, wild, 3, 2, context)
  for (const straightFlush of findStraightFlushes(hand, context)) addCandidate(candidates, straightFlush.cards, context)

  const smallJokers = hand.filter((card) => card.rank === 'SJ')
  const bigJokers = hand.filter((card) => card.rank === 'BJ')
  if (smallJokers.length >= 2) addCandidate(candidates, smallJokers.slice(0, 2), context)
  if (bigJokers.length >= 2) addCandidate(candidates, bigJokers.slice(0, 2), context)
  if (smallJokers.length >= 2 && bigJokers.length >= 2) {
    addCandidate(candidates, [...smallJokers.slice(0, 2), ...bigJokers.slice(0, 2)], context)
  }
  return [...candidates.values()]
}

function isBombHand(hand: AnalyzedHand): boolean {
  return hand.type === 'bomb' || hand.type === 'straightFlush' || hand.type === 'jokerBomb'
}

function productiveHandBonus(hand: AnalyzedHand): number {
  const bonus: Record<AnalyzedHand['type'], number> = {
    single: 0,
    pair: 8,
    triple: 10,
    fullHouse: 30,
    straight: 34,
    straightFlush: 8,
    consecutivePairs: 32,
    consecutiveTriples: 30,
    tripleRunWithPairs: 0,
    bomb: 0,
    jokerBomb: 0,
  }
  return bonus[hand.type]
}

function wildcardUseScore(hand: AnalyzedHand, context: AiStrategyContext, canFinish: boolean): number {
  if (hand.wildcardCount === 0) return 0
  if (canFinish) return 260
  if (hand.type === 'straightFlush' || hand.type === 'bomb') {
    return context.leading ? 60 : 220
  }
  if (hand.type === 'straight' || hand.type === 'fullHouse' || hand.type === 'consecutiveTriples') {
    return -70
  }
  if (hand.type === 'consecutivePairs') {
    return -110
  }
  return -720
}

function removeCards(hand: readonly Card[], cards: readonly Card[]): Card[] {
  const ids = new Set(cards.map((card) => card.id))
  return hand.filter((card) => !ids.has(card.id))
}

function isJokerCard(card: Card): boolean {
  return card.rank === 'SJ' || card.rank === 'BJ'
}

function isLowOpeningRank(rank: Rank, context: RuleContext): boolean {
  if (rank === 'SJ' || rank === 'BJ' || rank === context.currentLevel) return false
  if (rank === '2') return context.currentLevel !== undefined && context.currentLevel !== '2'
  return RANK_WEIGHT[rank] <= RANK_WEIGHT['7']
}

function lowOpeningRankWeight(rank: Rank, context: RuleContext): number {
  return rank === '2' && context.currentLevel !== undefined && context.currentLevel !== '2'
    ? -1
    : RANK_WEIGHT[rank]
}

function orphanSingleCards(hand: readonly Card[], context: RuleContext): Card[] {
  const groups = rankGroups(hand, context)
  const candidates = generateCandidatePlays(hand, context)
    .map((cards) => ({ cards, hand: analyzeHand(cards, context)! }))
    .filter((move) => move.cards.length >= 2 && !isBombHand(move.hand))
  return [...groups.values()]
    .filter((group) => group.length === 1)
    .map((group) => group[0])
    .filter((card) => !candidates.some((move) => move.cards.some((candidate) => candidate.id === card.id)))
}

function lowOrphanSingles(hand: readonly Card[], context: RuleContext): Card[] {
  return orphanSingleCards(hand, context).filter((card) => isLowOpeningRank(card.rank, context))
}

export function evaluateHandQuality(hand: readonly Card[], currentLevel: LevelRank = '2'): HandQuality {
  const context: RuleContext = { currentLevel }
  const groups = rankGroups(hand, context)
  const wholeHand = analyzeHand(hand, context)
  const analyzed = generateCandidatePlays(hand, context)
    .map((cards) => ({ cards, hand: analyzeHand(cards, context)! }))
  const bombs = analyzed.filter((move) => isBombHand(move.hand)).length
  const wildcards = hand.filter((card) => isWildCard(card, currentLevel)).length
  const singles = [...groups.values()].filter((cards) => cards.length === 1).length + wildcards
  const combinations = analyzed.filter((move) => !isBombHand(move.hand) && move.cards.length >= 2).length
  const playable = analyzed
    .sort((left, right) =>
      right.cards.length - left.cards.length ||
      productiveHandBonus(right.hand) - productiveHandBonus(left.hand) ||
      left.hand.mainRankWeight - right.hand.mainRankWeight,
    )

  let remaining = [...hand]
  let estimatedTurns = wholeHand === null ? 0 : 1
  if (wholeHand === null) {
    for (const move of playable) {
      if (move.cards.every((card) => remaining.some((item) => item.id === card.id))) {
        remaining = removeCards(remaining, move.cards)
        estimatedTurns += 1
      }
    }
    estimatedTurns += remaining.length
  }

  const score =
    estimatedTurns * -45 +
    combinations * 4 +
    bombs * 12 -
    singles * 10 -
    wildcards * 8

  return { estimatedTurns, singles, combinations, bombs, wildcards, score }
}

export function generateCandidateMoves(hand: readonly Card[], context: AiContext): CandidateMove[] {
  const ruleContext = context.ruleContext ?? {}
  return generateCandidatePlays(hand, ruleContext)
    .filter((cards) => context.tableCards === null || context.tableCards.length === 0 || validatePlay(cards, context.tableCards, ruleContext).valid)
    .map((cards) => ({ type: 'play' as const, cards, hand: analyzeHand(cards, ruleContext)! }))
}

function isBombType(cards: readonly Card[], context: RuleContext): boolean {
  const type = analyzeHand(cards, context)?.type
  return type === 'bomb' || type === 'straightFlush' || type === 'jokerBomb'
}

function naturalCardsForRank(hand: readonly Card[], rank: Rank, context: RuleContext): Card[] {
  return hand.filter((card) => card.rank === rank && !isWildCard(card, context.currentLevel))
}

function wastesWildcardByEnlargingCoveredBomb(move: CandidateMove, hand: readonly Card[], context: AiContext): boolean {
  if (move.type !== 'play' || move.hand.type !== 'bomb' || move.hand.wildcardCount === 0) {
    return false
  }
  const ruleContext = context.ruleContext ?? {}
  const naturalBomb = naturalCardsForRank(hand, move.hand.mainRank, ruleContext).slice(0, Math.max(4, move.hand.bombSize! - move.hand.wildcardCount))
  if (naturalBomb.length < 4) return false
  if (context.tableCards === null || context.tableCards.length === 0) return true
  return validatePlay(naturalBomb, context.tableCards, ruleContext).valid
}

function splitsProtectedBomb(
  candidate: readonly Card[],
  hand: readonly Card[],
  context: RuleContext,
  tableCards: readonly Card[] | null,
): boolean {
  if (isBombType(candidate, context)) return false
  const candidateIds = new Set(candidate.map((card) => card.id))
  const naturalGroups = new Map<Rank, Card[]>()
  for (const card of hand) {
    const group = naturalGroups.get(card.rank) ?? []
    group.push(card)
    naturalGroups.set(card.rank, group)
  }
  if ([...naturalGroups.values()].some((group) => group.length >= 4 && group.some((card) => candidateIds.has(card.id)))) {
    return true
  }
  if (findStraightFlushes(hand, context).some((match) => match.cards.some((card) => candidateIds.has(card.id)))) {
    return true
  }
  const hasJokerBomb = (naturalGroups.get('SJ')?.length ?? 0) >= 2 && (naturalGroups.get('BJ')?.length ?? 0) >= 2
  if (!hasJokerBomb || !candidate.some((card) => card.rank === 'SJ' || card.rank === 'BJ')) return false
  const candidateHand = analyzeHand(candidate, context)
  const tableHand = tableCards === null || tableCards.length === 0 ? null : analyzeHand(tableCards, context)
  if (
    tableHand?.type === 'pair' &&
    candidateHand?.type === 'pair' &&
    candidate.every((card) => card.rank === 'SJ' || card.rank === 'BJ')
  ) {
    return false
  }
  return true
}

function fallbackStrategyContext(input: AiContext, currentLevel: LevelRank): AiStrategyContext {
  const currentPlayer = input.currentPlayer ?? 'east'
  const teammate = input.teammate ?? 'west'
  const opponents = input.opponents ?? ['south', 'north']
  const handCounts = input.handCounts ?? {
    south: 10,
    north: 10,
    east: currentPlayer === 'east' ? input.hand.length : 10,
    west: currentPlayer === 'west' ? input.hand.length : (input.teammateCardsRemaining ?? 10),
  }
  return {
    hand: input.hand,
    tableCards: input.tableCards,
    ruleContext: input.ruleContext ?? {},
    currentPlayer,
    teammate,
    opponents,
    handCounts,
    lastPlay: input.tableCards === null ? null : analyzeHand(input.tableCards, input.ruleContext),
    lastPlayPlayer: input.lastPlayByTeammate ? teammate : (input.lastPlayPlayer ?? null),
    rankings: input.rankings ?? [],
    currentLevel,
    tributeState: input.tributeState ?? 'none',
    leading: input.tableCards === null || input.tableCards.length === 0,
    qualityCache: new Map(),
    cardMemory: input.cardMemory ?? null,
  }
}

function qualityKey(hand: readonly Card[], currentLevel: LevelRank): string {
  return `${currentLevel}:${hand.map((card) => card.id).sort().join('|')}`
}

function getHandQuality(hand: readonly Card[], context: AiStrategyContext): HandQuality {
  const key = qualityKey(hand, context.currentLevel)
  const cached = context.qualityCache.get(key)
  if (cached !== undefined) return cached
  const quality = evaluateHandQuality(hand, context.currentLevel)
  context.qualityCache.set(key, quality)
  return quality
}

function opponentBombCount(context: AiStrategyContext): number {
  return context.cardMemory?.likelyBombs.filter((bomb) => bomb.location === 'opponent').length ?? 0
}

function teammateLeadSafety(context: AiStrategyContext): number {
  if (context.lastPlay === null) return 0
  if (isBombHand(context.lastPlay)) return 260
  if (context.lastPlay.type === 'single' || context.lastPlay.type === 'pair' || context.lastPlay.type === 'triple') {
    return context.lastPlay.mainRankWeight * 12
  }
  return context.lastPlay.mainRankWeight * 8
}

function strongerOpponentCardsRemaining(move: CandidateMove, context: AiStrategyContext): number {
  if (move.type === 'pass' || context.leading || isBombHand(move.hand) || context.cardMemory === null) return 0
  if (move.hand.type !== 'single' && move.hand.type !== 'pair' && move.hand.type !== 'triple') return 0
  const moveWeight = getRankWeight(move.hand.mainRank, context.currentLevel)
  return context.cardMemory.rankCounts
    .filter((item) => getRankWeight(item.rank, context.currentLevel) > moveWeight)
    .filter((item) => item.remaining >= move.cards.length)
    .reduce((total, item) => total + item.remaining, 0)
}

function resolvedRankCounts(hand: AnalyzedHand): Map<Rank, number> {
  const substitutions = new Map(hand.substitutions.map((item) => [item.cardId, item.substituteRank]))
  const counts = new Map<Rank, number>()
  for (const card of hand.originalCards) {
    const rank = substitutions.get(card.id) ?? card.rank
    counts.set(rank, (counts.get(rank) ?? 0) + 1)
  }
  return counts
}

function fullHousePairWeight(hand: AnalyzedHand, context: AiStrategyContext): number {
  if (hand.type !== 'fullHouse') return 0
  const pairRank = [...resolvedRankCounts(hand).entries()].find(([rank, count]) => rank !== hand.mainRank && count === 2)?.[0]
  return pairRank === undefined ? 0 : getRankWeight(pairRank, context.currentLevel)
}

function looseSingleCount(cards: readonly Card[], context: RuleContext): number {
  return orphanSingleCards(cards, context).length
}

function hasSameJokerPair(cards: readonly Card[], rank: Rank): boolean {
  return (rank === 'SJ' || rank === 'BJ') && cards.filter((card) => card.rank === rank).length >= 2
}

function splitsAvailableFullHouse(candidate: readonly Card[], hand: readonly Card[], context: RuleContext): boolean {
  if (candidate.length >= 5) return false
  const candidateIds = new Set(candidate.map((card) => card.id))
  return generateCandidatePlays(hand, context).some((cards) => {
    const analyzed = analyzeHand(cards, context)
    return analyzed?.type === 'fullHouse' && candidate.every((card) => cards.some((item) => item.id === card.id)) && cards.some((card) => !candidateIds.has(card.id))
  })
}

function controlRankReservePenalty(hand: AnalyzedHand, context: AiStrategyContext): number {
  if (!context.leading || hand.cardCount > 3) return 0
  if (hand.type !== 'single' && hand.type !== 'pair' && hand.type !== 'triple') return 0
  const levelWeight = getRankWeight(context.currentLevel, context.currentLevel)
  if (hand.mainRankWeight >= levelWeight) return 520 + hand.cardCount * 90
  if (hand.mainRankWeight >= getRankWeight('A', context.currentLevel)) return 120 + hand.cardCount * 30
  return 0
}

export function teammateAwareScore(move: CandidateMove, context: AiStrategyContext): number {
  const teammateLeading = context.lastPlayPlayer === context.teammate
  const teammateAlmostOut = context.handCounts[context.teammate] <= 3
  const opponentAlmostOut = context.opponents.some((player) => context.handCounts[player] <= 3)

  if (move.type === 'pass') {
    if (context.leading) return Number.NEGATIVE_INFINITY
    if (teammateLeading) return teammateAlmostOut ? 1200 : 260
    return opponentAlmostOut ? -500 : 0
  }

  let score = 0
  if (teammateLeading) {
    score -= teammateAlmostOut ? 4200 : Math.max(1400, teammateLeadSafety(context))
  }
  if (!context.leading && !teammateLeading && opponentAlmostOut) {
    score += 420
  }
  return score
}

export function scoreMove(move: CandidateMove, context: AiStrategyContext): number {
  if (move.type === 'pass') return teammateAwareScore(move, context)

  const hand = move.hand
  const bomb = isBombHand(hand)
  const selfAlmostOut = context.hand.length <= 3
  const opponentAlmostOut = context.opponents.some((player) => context.handCounts[player] <= 3)
  const opponentOneCard = context.opponents.some((player) => context.handCounts[player] === 1)
  const remaining = removeCards(context.hand, move.cards)
  const beforeQuality = getHandQuality(context.hand, context)
  const afterQuality = getHandQuality(remaining, context)
  const beforeLowOrphans = lowOrphanSingles(context.hand, context.ruleContext)
  const afterLowOrphans = lowOrphanSingles(remaining, context.ruleContext)
  const canFinish = remaining.length === 0
  const wildSingle = move.cards.length === 1 && move.cards.some((card) => isWildCard(card, context.currentLevel))
  const jokerSingle = move.cards.length === 1 && isJokerCard(move.cards[0])
  const jokerPair = move.cards.length === 2 && move.cards.every(isJokerCard) && move.cards[0].rank === move.cards[1].rank
  const splitJokerForSingleControl = context.leading &&
    jokerSingle &&
    hasSameJokerPair(context.hand, move.cards[0].rank) &&
    looseSingleCount(context.hand, context.ruleContext) >= 4
  const teammateLeading = context.lastPlayPlayer === context.teammate

  let score = teammateAwareScore(move, context)
  score += canFinish ? 5000 + move.cards.length * 260 : 0
  score += (beforeQuality.estimatedTurns - afterQuality.estimatedTurns) * 90
  score += afterQuality.score - beforeQuality.score
  score += productiveHandBonus(hand)
  score += move.cards.length * (context.leading ? 3 : 5)
  score += context.leading && opponentOneCard ? hand.mainRankWeight * 5 : -hand.mainRankWeight * (context.leading ? 0.5 : 2)

  if (!context.leading) {
    score += 120 - hand.mainRankWeight * 4
  }
  if (teammateLeading) {
    const turnGain = beforeQuality.estimatedTurns - afterQuality.estimatedTurns
    if (canFinish) score += 1800
    if (selfAlmostOut) score += 520
    if (opponentAlmostOut) score += 1500
    if (turnGain >= 2) score += 420
    if (teammateLeadSafety(context) < 120) score += 260
  }
  if (context.leading && hand.type === 'single' && !opponentOneCard) {
    score -= 35
  }
  if (context.leading && !opponentOneCard && !canFinish) {
    const clearedLowOrphans = beforeLowOrphans.length - afterLowOrphans.length
    score += clearedLowOrphans * 280
    if (beforeLowOrphans.length > 0 && clearedLowOrphans <= 0 && move.cards.length > 1) {
      score -= 320
    }
    const playedLowOrphan = move.cards.length === 1 && beforeLowOrphans.some((card) => card.id === move.cards[0].id)
    if (playedLowOrphan) {
      score += 260 - getRankWeight(move.cards[0].rank, context.currentLevel) * 8
    }
    if (beforeLowOrphans.length === 0 && hand.type === 'pair' && isLowOpeningRank(hand.mainRank, context.ruleContext)) {
      score += 150 - lowOpeningRankWeight(hand.mainRank, context.ruleContext) * 10
    }
    if (splitsAvailableFullHouse(move.cards, context.hand, context.ruleContext)) {
      score -= 420
    }
  }
  if (context.leading && !opponentOneCard && !canFinish && !splitJokerForSingleControl) {
    score -= controlRankReservePenalty(hand, context)
  }
  if (hand.type === 'fullHouse' && !canFinish) {
    const pairWeight = fullHousePairWeight(hand, context)
    if (context.leading) {
      score -= hand.mainRankWeight * 5
      score -= pairWeight * 4
      if (pairWeight >= getRankWeight('J', context.currentLevel)) score -= 60
    } else {
      score -= pairWeight * 2
    }
  }
  if (context.leading && jokerSingle && !canFinish && !opponentOneCard && !splitJokerForSingleControl) {
    score -= 900
  }
  if (splitJokerForSingleControl && !canFinish) {
    score += 760
  }
  if (jokerPair) {
    score += context.leading ? 90 : 160
  }
  if (context.leading && opponentOneCard) {
    score += hand.type === 'single' ? 120 : 40
  }
  if (bomb) {
    score -= 260
    if (selfAlmostOut || opponentAlmostOut || canFinish) score += 520
    if (!context.leading && opponentAlmostOut) score += opponentBombCount(context) * 20
    if (!context.leading && !selfAlmostOut && !opponentAlmostOut && !canFinish) {
      score -= 1200
    }
  }
  if (!context.leading && !bomb && opponentAlmostOut && context.lastPlayPlayer !== context.teammate) {
    score -= strongerOpponentCardsRemaining(move, context) * 2
  }
  score += wildcardUseScore(hand, context, canFinish)
  if (wildSingle) {
    score -= 600
  }
  return score
}

export function chooseBestMoveWithLookahead(hand: readonly Card[], context: AiContext): AiDecision {
  const ruleContext = context.ruleContext ?? {}
  const currentLevel = ruleContext.currentLevel ?? '2'
  const strategyContext = fallbackStrategyContext({ ...context, hand }, currentLevel)
  const legalCandidates = generateCandidateMoves(hand, context)
  const noBombAgainstTeammate = strategyContext.lastPlayPlayer === strategyContext.teammate
    ? legalCandidates.filter((move) => move.type === 'play' && !isBombHand(move.hand))
    : legalCandidates
  const wildcardEfficientCandidates = legalCandidates.filter((move) => !wastesWildcardByEnlargingCoveredBomb(move, hand, context))
  const wildcardEfficientTeammateSafeCandidates = noBombAgainstTeammate.filter((move) => !wastesWildcardByEnlargingCoveredBomb(move, hand, context))
  const protectedSource = strategyContext.lastPlayPlayer === strategyContext.teammate
    ? wildcardEfficientTeammateSafeCandidates.length > 0
      ? wildcardEfficientTeammateSafeCandidates
      : noBombAgainstTeammate
    : wildcardEfficientCandidates.length > 0
      ? wildcardEfficientCandidates
      : legalCandidates
  const bombPreservingCandidates = protectedSource.filter((move) => move.type === 'play' && !splitsProtectedBomb(move.cards, hand, ruleContext, context.tableCards))
  const protectedCandidates = bombPreservingCandidates.length > 0 ? bombPreservingCandidates : protectedSource
  const ordinaryResponses = protectedCandidates.filter((move) => move.type === 'play' && !isBombHand(move.hand))
  const candidateMoves = ordinaryResponses.length > 0 ? ordinaryResponses : protectedCandidates
  const hasOrdinaryResponse = candidateMoves.some((move) => move.type === 'play' && !isBombHand(move.hand))
  const teammateLeading = strategyContext.lastPlayPlayer === strategyContext.teammate
  const hasBombOnlyResponse = !strategyContext.leading && candidateMoves.some((move) => move.type === 'play' && isBombHand(move.hand)) && !hasOrdinaryResponse
  const bombResponseCount = candidateMoves.filter((move) => move.type === 'play' && isBombHand(move.hand)).length
  const shouldBombToStopOpponentControl = hasBombOnlyResponse && !teammateLeading && bombResponseCount >= 2 && strategyContext.lastPlayPlayer !== null
  const allowPass = !strategyContext.leading && !shouldBombToStopOpponentControl && (teammateLeading || hasBombOnlyResponse || candidateMoves.length === 0)
  const possibleMoves: CandidateMove[] = allowPass ? [...candidateMoves, { type: 'pass' }] : candidateMoves
  const selected = possibleMoves.sort((left, right) => scoreMove(right, strategyContext) - scoreMove(left, strategyContext))[0]
  return selected === undefined || selected.type === 'pass' ? { type: 'pass' } : { type: 'play', cards: selected.cards }
}

export function chooseAiPlay(input: AiContext): AiDecision {
  return chooseBestMoveWithLookahead(input.hand, input)
}
