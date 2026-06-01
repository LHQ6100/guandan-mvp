import { chooseAiPlay, type AiDecision } from './ai'
import { buildCardMemoryReport } from './cardMemory'
import { createDeck, dealCards, getRankWeight, shuffleDeck, sortCards, type Card, type PlayerHands } from './cards'
import { DEFAULT_GAME_CONFIG, type GameConfig } from './config'
import type { RuleContext } from './handAnalyzer'
import { advanceLevel, calculateLevelAdvance, type LevelAdvance, type LevelRank, type TeamLevels } from './level'
import { isBomb, validatePlay } from './rules'
import { DEFAULT_TEAMS, TEAM_NAMES, opponentsOf, teammateOf } from './team'
import {
  createTributeSetup,
  eligibleReturnCards,
  eligibleTributeCards,
  fallbackReturnCards,
  selectAutomaticReturn,
  selectAutomaticTribute,
} from './tribute'
import { PLAYER_ORDER, type PlayerPosition, type TeamId, type TeamMap, type TributePhase, type TributeTransfer } from './types'

export { PLAYER_ORDER }
export type { PlayerPosition }

export const PLAYER_NAMES: Record<PlayerPosition, string> = {
  south: '玩家',
  west: 'AI 西',
  north: 'AI 北',
  east: 'AI 东',
}

export interface PlayerState {
  position: PlayerPosition
  hand: Card[]
  lastPlay: Card[]
  lastAction: 'played' | 'passed' | null
  finishedRank: number | null
}

export interface TurnRecord {
  sequence: number
  player: PlayerPosition
  type: 'play' | 'pass'
  cards: Card[]
}

export interface TrickRecord {
  id: number
  actions: TurnRecord[]
  complete: boolean
}

export interface PendingAiMove {
  player: Exclude<PlayerPosition, 'south'>
  decision: AiDecision
}

export interface GameState {
  config: GameConfig
  teams: TeamMap
  levels: TeamLevels
  currentLevel: LevelRank
  roundNumber: number
  roundLeader: PlayerPosition
  advancement: LevelAdvance | null
  matchWinner: TeamId | null
  tributePhase: TributePhase
  pendingTributes: TributeTransfer[]
  pendingReturns: TributeTransfer[]
  antiTribute: boolean
  startingHands: Record<PlayerPosition, Card[]>
  players: Record<PlayerPosition, PlayerState>
  currentPlayer: PlayerPosition | null
  lastPlayerToPlay: PlayerPosition | null
  tableCards: Card[]
  playedCards: Card[]
  selectedCardIds: string[]
  passCount: number
  rankings: PlayerPosition[]
  status: 'playing' | 'tribute' | 'finished'
  message: string | null
  tricks: TrickRecord[]
  nextTrickId: number
  nextSequence: number
  pendingAiMove: PendingAiMove | null
}

interface CreateGameOptions {
  config?: GameConfig
  teams?: TeamMap
  levels?: TeamLevels
  currentLevel?: LevelRank
  roundNumber?: number
  roundLeader?: PlayerPosition
}

export type GameAction =
  | { type: 'newGame' }
  | { type: 'nextRound' }
  | { type: 'toggleCard'; cardId: string }
  | { type: 'playSelected' }
  | { type: 'pass' }
  | { type: 'resolveAiExchange' }
  | { type: 'acceptTribute' }
  | { type: 'submitExchange' }
  | { type: 'declareAiAction' }
  | { type: 'resolveAiPlay' }
  | { type: 'aiTurn' }

function ruleContext(state: Pick<GameState, 'currentLevel' | 'config'>): RuleContext {
  return { currentLevel: state.currentLevel, config: state.config }
}

export function createGameState(hands: PlayerHands, options: CreateGameOptions = {}): GameState {
  const currentLevel = options.currentLevel ?? '2'
  function player(position: PlayerPosition, hand: Card[]): PlayerState {
    return { position, hand: sortCards(hand, { currentLevel }), lastPlay: [], lastAction: null, finishedRank: null }
  }
  return {
    config: options.config ?? DEFAULT_GAME_CONFIG,
    teams: options.teams ?? DEFAULT_TEAMS,
    levels: options.levels ?? { teamA: '2', teamB: '2' },
    currentLevel,
    roundNumber: options.roundNumber ?? 1,
    roundLeader: options.roundLeader ?? 'south',
    advancement: null,
    matchWinner: null,
    tributePhase: 'none',
    pendingTributes: [],
    pendingReturns: [],
    antiTribute: false,
    players: {
      south: player('south', hands[0]),
      west: player('west', hands[1]),
      north: player('north', hands[2]),
      east: player('east', hands[3]),
    },
    startingHands: {
      south: sortCards(hands[0], { currentLevel }),
      west: sortCards(hands[1], { currentLevel }),
      north: sortCards(hands[2], { currentLevel }),
      east: sortCards(hands[3], { currentLevel }),
    },
    currentPlayer: options.roundLeader ?? 'south',
    lastPlayerToPlay: null,
    tableCards: [],
    playedCards: [],
    selectedCardIds: [],
    passCount: 0,
    rankings: [],
    status: 'playing',
    message: `第 ${options.roundNumber ?? 1} 局，级牌为 ${currentLevel}。`,
    tricks: [{ id: 1, actions: [], complete: false }],
    nextTrickId: 2,
    nextSequence: 1,
    pendingAiMove: null,
  }
}

export function createInitialState(random = Math.random): GameState {
  return createGameState(dealCards(shuffleDeck(createDeck(), random), { currentLevel: '2' }))
}

function activePlayers(players: Record<PlayerPosition, PlayerState>): PlayerPosition[] {
  return PLAYER_ORDER.filter((position) => players[position].finishedRank === null)
}

function nextActivePlayer(players: Record<PlayerPosition, PlayerState>, position: PlayerPosition): PlayerPosition {
  const startingIndex = PLAYER_ORDER.indexOf(position)
  for (let offset = 1; offset <= PLAYER_ORDER.length; offset += 1) {
    const candidate = PLAYER_ORDER[(startingIndex + offset) % PLAYER_ORDER.length]
    if (players[candidate].finishedRank === null) return candidate
  }
  return position
}

function finaliseRankings(players: Record<PlayerPosition, PlayerState>, rankings: PlayerPosition[], teams: TeamMap) {
  const teamFinished = Object.values(teams).some((team) =>
    rankings.filter((player) => teams[player] === team).length === 2,
  )
  if (teamFinished) {
    const remaining = activePlayers(players)
    const finalRankings = [...rankings, ...remaining]
    const finalPlayers = { ...players }
    for (const player of remaining) {
      finalPlayers[player] = { ...finalPlayers[player], finishedRank: finalRankings.indexOf(player) + 1 }
    }
    return { players: finalPlayers, rankings: finalRankings, finished: true }
  }
  const remaining = activePlayers(players)
  if (remaining.length !== 1) return { players, rankings, finished: false }
  const last = remaining[0]
  const finalRankings = [...rankings, last]
  return {
    players: { ...players, [last]: { ...players[last], finishedRank: finalRankings.length } },
    rankings: finalRankings,
    finished: true,
  }
}

function recordTurn(state: GameState, player: PlayerPosition, type: 'play' | 'pass', cards: readonly Card[]) {
  const turn: TurnRecord = { sequence: state.nextSequence, player, type, cards: [...cards] }
  const tricks = [...state.tricks]
  const activeTrick = tricks[tricks.length - 1]
  tricks[tricks.length - 1] = { ...activeTrick, actions: [...activeTrick.actions, turn] }
  return { tricks, nextSequence: state.nextSequence + 1 }
}

function aiContext(state: GameState, player: PlayerPosition) {
  const teammate = teammateOf(player, state.teams)
  return {
    hand: state.players[player].hand,
    tableCards: state.tableCards.length === 0 ? null : state.tableCards,
    ruleContext: ruleContext(state),
    currentPlayer: player,
    teammate,
    opponents: opponentsOf(player, state.teams),
    handCounts: Object.fromEntries(PLAYER_ORDER.map((position) => [position, state.players[position].hand.length])) as Record<PlayerPosition, number>,
    lastPlayPlayer: state.lastPlayerToPlay,
    rankings: state.rankings,
    tributeState: state.tributePhase,
    lastPlayByTeammate: state.lastPlayerToPlay === teammate,
    teammateCardsRemaining: state.players[teammate].hand.length,
    cardMemory: buildCardMemoryReport({
      playedCards: state.playedCards,
      hands: Object.fromEntries(PLAYER_ORDER.map((position) => [position, state.players[position].hand])) as Record<PlayerPosition, Card[]>,
      teams: state.teams,
      perspective: player,
      currentLevel: state.currentLevel,
      includeStraightFlushBombs: false,
    }),
  }
}

function completedRoundState(state: GameState, players: Record<PlayerPosition, PlayerState>, rankings: PlayerPosition[], recorded: ReturnType<typeof recordTurn>, player: PlayerPosition, cards: readonly Card[]): GameState {
  const advancement = calculateLevelAdvance(rankings, state.teams)
  const previousLevel = state.levels[advancement.winningTeam]
  const advancedLevel = advanceLevel(previousLevel, advancement.advanceBy)
  const levels = { ...state.levels, [advancement.winningTeam]: advancedLevel }
  const matchWinner = previousLevel === 'A' ? advancement.winningTeam : null
  return {
    ...state, ...recorded, players, rankings, currentPlayer: null, lastPlayerToPlay: player,
    tableCards: [...cards], playedCards: [...state.playedCards, ...cards], selectedCardIds: [], passCount: 0, status: 'finished', pendingAiMove: null,
    advancement, levels, matchWinner,
    message: matchWinner === null
      ? `本局结束。${advancement.reason}`
      : `${TEAM_NAMES[matchWinner]} 已通过 A，本场比赛结束。`,
  }
}

export function playCards(state: GameState, player: PlayerPosition, cards: readonly Card[]): GameState {
  if (state.status !== 'playing' || state.currentPlayer !== player) return state
  const tableCards = state.tableCards.length === 0 ? null : state.tableCards
  const validation = validatePlay(cards, tableCards, ruleContext(state))
  if (!validation.valid) return { ...state, message: validation.reason ?? '出牌不合法。' }
  if (cards.some((card) => !state.players[player].hand.some((inHand) => inHand.id === card.id))) {
    return { ...state, message: '所选牌不在当前手牌中。' }
  }
  if (tableCards !== null && validation.hand !== undefined && isBomb(validation.hand) && state.lastPlayerToPlay === teammateOf(player, state.teams)) {
    return player === 'south'
      ? { ...state, message: '不能用炸弹压对家牌。' }
      : passTurn({ ...state, pendingAiMove: null }, player)
  }
  const cardIds = new Set(cards.map((card) => card.id))
  const remainingHand = state.players[player].hand.filter((card) => !cardIds.has(card.id))
  const recorded = recordTurn(state, player, 'play', cards)
  let rankings = [...state.rankings]
  let players: Record<PlayerPosition, PlayerState> = {
    ...state.players,
    [player]: { ...state.players[player], hand: remainingHand, lastPlay: [...cards], lastAction: 'played' },
  }
  let finishMessage = ''
  if (remainingHand.length === 0) {
    rankings.push(player)
    players = { ...players, [player]: { ...players[player], finishedRank: rankings.length } }
    finishMessage = `${PLAYER_NAMES[player]} 第 ${rankings.length} 名出完。`
  }
  const finalised = finaliseRankings(players, rankings, state.teams)
  if (finalised.finished) {
    return completedRoundState(state, finalised.players, finalised.rankings, recorded, player, cards)
  }
  return {
    ...state, ...recorded, players, currentPlayer: nextActivePlayer(players, player), lastPlayerToPlay: player,
    tableCards: [...cards], playedCards: [...state.playedCards, ...cards], selectedCardIds: [], passCount: 0, rankings,
    message: finishMessage || `${PLAYER_NAMES[player]} 已出牌，等待下家表态。`, pendingAiMove: null,
  }
}

export function passTurn(state: GameState, player: PlayerPosition): GameState {
  if (state.status !== 'playing' || state.currentPlayer !== player) return state
  if (state.tableCards.length === 0) return { ...state, message: '新一轮必须出牌，不能过牌。' }
  const recorded = recordTurn(state, player, 'pass', [])
  const players = { ...state.players, [player]: { ...state.players[player], lastAction: 'passed' as const } }
  const nextPassCount = state.passCount + 1
  const playersWhoMustPass = activePlayers(players).filter((position) => position !== state.lastPlayerToPlay).length
  if (nextPassCount >= playersWhoMustPass && state.lastPlayerToPlay !== null) {
    const teammate = teammateOf(state.lastPlayerToPlay, state.teams)
    const leader = players[state.lastPlayerToPlay].finishedRank === null
      ? state.lastPlayerToPlay
      : players[teammate].finishedRank === null
        ? teammate
        : nextActivePlayer(players, state.lastPlayerToPlay)
    const completedTricks = [...recorded.tricks]
    completedTricks[completedTricks.length - 1] = { ...completedTricks[completedTricks.length - 1], complete: true }
    return {
      ...state, ...recorded, players, currentPlayer: leader, tableCards: [], selectedCardIds: [], passCount: 0,
      message: `一轮结束，${PLAYER_NAMES[leader]} 先出。`,
      tricks: [...completedTricks, { id: state.nextTrickId, actions: [], complete: false }],
      nextTrickId: state.nextTrickId + 1, pendingAiMove: null,
    }
  }
  return {
    ...state, ...recorded, players, currentPlayer: nextActivePlayer(players, player), selectedCardIds: [],
    passCount: nextPassCount, message: `${PLAYER_NAMES[player]} 过牌，等待下家表态。`, pendingAiMove: null,
  }
}

export function createNextRoundState(state: GameState, hands?: PlayerHands): GameState {
  if (state.status !== 'finished' || state.matchWinner !== null || state.advancement === null) return state
  const leader = state.rankings[0]
  const currentLevel = state.levels[state.teams[leader]]
  const dealtHands = hands ?? dealCards(shuffleDeck(createDeck()), { currentLevel })
  const next = createGameState(dealtHands, {
    config: state.config, teams: state.teams, levels: state.levels, currentLevel,
    roundNumber: state.roundNumber + 1, roundLeader: leader,
  })
  const setup = createTributeSetup(state.rankings, {
    south: next.players.south.hand,
    east: next.players.east.hand,
    north: next.players.north.hand,
    west: next.players.west.hand,
  }, state.teams)
  if (setup.antiTribute) {
    return {
      ...next,
      antiTribute: true,
      tributePhase: 'complete',
      currentPlayer: leader,
      roundLeader: leader,
      lastPlayerToPlay: null,
      tableCards: [],
      passCount: 0,
      pendingAiMove: null,
      message: `抗贡成立，${PLAYER_NAMES[leader]} 先出。级牌为 ${currentLevel}。`,
    }
    return { ...next, antiTribute: true, tributePhase: 'complete', message: `第 ${next.roundNumber} 局，抗贡成立，级牌为 ${currentLevel}。` }
  }
  return {
    ...next, currentPlayer: null, status: 'tribute', tributePhase: 'tribute',
    pendingTributes: setup.pendingTributes, pendingReturns: setup.pendingReturns,
    message: `第 ${next.roundNumber} 局开始前先处理进贡，级牌为 ${currentLevel}。`,
  }
}

function transferCard(state: GameState, obligation: TributeTransfer, card: Card): GameState {
  const fromHand = state.players[obligation.from].hand.filter((item) => item.id !== card.id)
  const toHand = sortCards([...state.players[obligation.to].hand, card], { currentLevel: state.currentLevel })
  return {
    ...state,
    players: {
      ...state.players,
      [obligation.from]: { ...state.players[obligation.from], hand: fromHand },
      [obligation.to]: { ...state.players[obligation.to], hand: toHand },
    },
  }
}

function cardById(state: GameState, cardId: string): Card | null {
  for (const position of PLAYER_ORDER) {
    const card = state.players[position].hand.find((item) => item.id === cardId)
    if (card !== undefined) return card
  }
  return null
}

function tributeOpeningLeader(state: GameState): PlayerPosition {
  const ranked = state.pendingTributes
    .map((item, index) => {
      const card = item.cardId === null ? null : cardById(state, item.cardId)
      return card === null ? null : { player: item.from, card, index }
    })
    .filter((item): item is { player: PlayerPosition; card: Card; index: number } => item !== null)
    .sort((left, right) =>
      getRankWeight(right.card.rank, state.currentLevel) - getRankWeight(left.card.rank, state.currentLevel) ||
      left.index - right.index,
    )
  return ranked[0]?.player ?? state.roundLeader
}

function completeTributePhase(state: GameState): GameState {
  const leader = tributeOpeningLeader(state)
  return {
    ...state,
    status: 'playing',
    tributePhase: 'complete',
    selectedCardIds: [],
    currentPlayer: leader,
    roundLeader: leader,
    lastPlayerToPlay: null,
    tableCards: [],
    passCount: 0,
    pendingAiMove: null,
    startingHands: {
      south: [...state.players.south.hand],
      east: [...state.players.east.hand],
      north: [...state.players.north.hand],
      west: [...state.players.west.hand],
    },
    message: `贡牌交换完成，${PLAYER_NAMES[leader]} 先出。`,
  }
}

function activeExchange(state: GameState): TributeTransfer | null {
  const obligations = state.tributePhase === 'tribute' ? state.pendingTributes : state.pendingReturns
  return obligations.find((item) => !item.complete) ?? null
}

function updateActiveExchange(state: GameState, transfer: TributeTransfer): GameState {
  if (state.tributePhase === 'tribute') {
    return {
      ...state,
      pendingTributes: state.pendingTributes.map((item) => (
        item.from === transfer.from && item.to === transfer.to ? transfer : item
      )),
    }
  }
  return {
    ...state,
    pendingReturns: state.pendingReturns.map((item) => (
      item.from === transfer.from && item.to === transfer.to ? transfer : item
    )),
  }
}

function moveToReturnPhaseIfReady(state: GameState): GameState {
  if (state.tributePhase !== 'tribute' || state.pendingTributes.some((item) => !item.complete)) return state
  const firstReturn = state.pendingReturns.find((item) => !item.complete)!
  return {
    ...state,
    tributePhase: 'return',
    selectedCardIds: [],
    message: `进贡完成，${PLAYER_NAMES[firstReturn.from]} 请选择不大于 10 的牌还贡。`,
  }
}

function finishReturnPhaseIfReady(state: GameState): GameState {
  if (state.tributePhase !== 'return' || state.pendingReturns.some((item) => !item.complete)) return state
  return completeTributePhase(state)
  const leader = tributeOpeningLeader(state)
  return {
    ...state, status: 'playing', tributePhase: 'complete', selectedCardIds: [], currentPlayer: leader,
    lastPlayerToPlay: null, tableCards: [], passCount: 0, pendingAiMove: null,
    startingHands: {
      south: [...state.players.south.hand],
      east: [...state.players.east.hand],
      north: [...state.players.north.hand],
      west: [...state.players.west.hand],
    },
    message: `贡牌交换完成，${PLAYER_NAMES[leader]} 先出。`,
  }
}

function stageTribute(state: GameState, obligation: TributeTransfer, card: Card): GameState {
  return {
    ...updateActiveExchange(state, { ...obligation, cardId: card.id, accepted: false }),
    selectedCardIds: [],
    message: `${PLAYER_NAMES[obligation.from]} 向 ${PLAYER_NAMES[obligation.to]} 进贡，请 ${PLAYER_NAMES[obligation.to]} 接受。`,
  }
}

function acceptActiveTribute(state: GameState, automatic: boolean): GameState {
  if (state.status !== 'tribute' || state.tributePhase !== 'tribute') return state
  const obligation = activeExchange(state)
  if (obligation === null || obligation.cardId === null || obligation.complete) return state
  if (automatic && obligation.to === 'south') return state
  const card = state.players[obligation.from].hand.find((item) => item.id === obligation.cardId)
  if (card === undefined) return state
  const transferred = transferCard(state, obligation, card)
  const updated = updateActiveExchange(transferred, { ...obligation, accepted: true, complete: true })
  const next = moveToReturnPhaseIfReady(updated)
  if (next.tributePhase === 'tribute') {
    const upcoming = activeExchange(next)
    return upcoming === null
      ? next
      : { ...next, selectedCardIds: [], message: `${PLAYER_NAMES[upcoming.from]} 请选择最大牌进贡。` }
  }
  return next
}

function resolveExchange(state: GameState, automatic: boolean): GameState {
  if (state.status !== 'tribute' || (state.tributePhase !== 'tribute' && state.tributePhase !== 'return')) return state
  const obligation = activeExchange(state)
  if (obligation === null) return state
  if (state.tributePhase === 'tribute' && obligation.cardId !== null) {
    return acceptActiveTribute(state, automatic)
  }
  if ((automatic && obligation.from === 'south') || (!automatic && obligation.from !== 'south')) {
    return state
  }
  const hand = state.players[obligation.from].hand
  const selected = automatic
    ? state.tributePhase === 'tribute'
      ? selectAutomaticTribute(hand, state.currentLevel, state.config)
      : selectAutomaticReturn(hand, state.currentLevel)
    : hand.find((card) => state.selectedCardIds.includes(card.id)) ?? null
  const strictEligible = state.tributePhase === 'tribute'
    ? eligibleTributeCards(hand, state.currentLevel, state.config)
    : eligibleReturnCards(hand, state.currentLevel)
  const eligible = state.tributePhase === 'return' && strictEligible.length === 0
    ? fallbackReturnCards(hand, state.currentLevel)
    : strictEligible
  if (selected === null || !eligible.some((card) => card.id === selected.id)) {
    return { ...state, message: state.tributePhase === 'tribute' ? '进贡必须选择手中的最大牌。' : '还贡必须选择点数不大于 10 的牌。' }
  }
  if (state.tributePhase === 'tribute') {
    return stageTribute(state, obligation, selected)
  }
  let next = transferCard(state, obligation, selected)
  next = updateActiveExchange(next, { ...obligation, cardId: selected.id, accepted: true, complete: true })
  const updated = next.pendingReturns
  if (updated.some((item) => !item.complete)) {
    const nextObligation = updated.find((item) => !item.complete)!
    return {
      ...next,
      selectedCardIds: [],
      message: `${PLAYER_NAMES[nextObligation.from]} 请选择不大于 10 的牌还贡。`,
    }
  }
  if (false) return finishReturnPhaseIfReady(next)
  if (false) {
    const firstReturn = next.pendingReturns.find((item) => !item.complete)!
    return {
      ...next,
      tributePhase: 'return',
      selectedCardIds: [],
      message: `进贡完成，${PLAYER_NAMES[firstReturn.from]} 请选择不大于 10 的牌还贡。`,
    }
  }
  return finishReturnPhaseIfReady(next)
  const leader = tributeOpeningLeader(next)
  return {
    ...next, status: 'playing', tributePhase: 'complete', selectedCardIds: [], currentPlayer: leader,
    lastPlayerToPlay: null, tableCards: [], passCount: 0, pendingAiMove: null,
    startingHands: {
      south: [...next.players.south.hand],
      east: [...next.players.east.hand],
      north: [...next.players.north.hand],
      west: [...next.players.west.hand],
    },
    message: `贡牌交换完成，${PLAYER_NAMES[leader]} 先出。`,
  }
}

function decideAi(state: GameState, player: Exclude<PlayerPosition, 'south'>): AiDecision {
  return chooseAiPlay(aiContext(state, player))
}

function aiBombsTeammateLead(state: GameState, player: Exclude<PlayerPosition, 'south'>, cards: readonly Card[]): boolean {
  if (state.tableCards.length === 0 || state.lastPlayerToPlay !== teammateOf(player, state.teams)) return false
  const validation = validatePlay(cards, state.tableCards, ruleContext(state))
  return validation.valid && validation.hand !== undefined && isBomb(validation.hand)
}

function safeAiDecision(state: GameState, player: Exclude<PlayerPosition, 'south'>, decision: AiDecision): AiDecision {
  return decision.type === 'play' && aiBombsTeammateLead(state, player, decision.cards)
    ? { type: 'pass' }
    : decision
}

function forceAiLead(state: GameState, player: Exclude<PlayerPosition, 'south'>): GameState {
  const card = sortCards(state.players[player].hand, ruleContext(state))
    .find((item) => validatePlay([item], null, ruleContext(state)).valid)
  if (card === undefined) {
    return { ...state, pendingAiMove: null, message: `${PLAYER_NAMES[player]} 暂无可出牌。` }
  }
  return playCards({ ...state, pendingAiMove: null }, player, [card])
}

function resolveAiPendingMove(state: GameState, player: Exclude<PlayerPosition, 'south'>, decision: AiDecision): GameState {
  decision = safeAiDecision(state, player, decision)
  if (decision.type === 'pass') {
    return state.tableCards.length === 0
      ? forceAiLead(state, player)
      : passTurn({ ...state, pendingAiMove: null }, player)
  }
  const ownsCards = decision.cards.every((card) =>
    state.players[player].hand.some((inHand) => inHand.id === card.id),
  )
  const validation = validatePlay(
    decision.cards,
    state.tableCards.length === 0 ? null : state.tableCards,
    ruleContext(state),
  )
  if (ownsCards && validation.valid) {
    return playCards(state, player, decision.cards)
  }
  return state.tableCards.length === 0
    ? forceAiLead(state, player)
    : passTurn({ ...state, pendingAiMove: null }, player)
}

export function gameReducer(state: GameState, action: GameAction): GameState {
  switch (action.type) {
    case 'newGame': return createInitialState()
    case 'nextRound': return createNextRoundState(state)
    case 'toggleCard':
      if ((state.currentPlayer !== 'south' || state.status !== 'playing') &&
        !(state.status === 'tribute' && (
          (state.tributePhase === 'tribute' && state.pendingTributes.some((item) => !item.complete && item.cardId === null && item.from === 'south')) ||
          (state.tributePhase === 'return' && state.pendingReturns.some((item) => !item.complete && item.from === 'south'))
        ))) return state
      return {
        ...state,
        selectedCardIds: state.selectedCardIds.includes(action.cardId)
          ? state.selectedCardIds.filter((id) => id !== action.cardId)
          : [...state.selectedCardIds, action.cardId],
        message: null,
      }
    case 'playSelected':
      return playCards(state, 'south', state.players.south.hand.filter((card) => state.selectedCardIds.includes(card.id)))
    case 'pass': return passTurn(state, 'south')
    case 'resolveAiExchange': return resolveExchange(state, true)
    case 'acceptTribute': return acceptActiveTribute(state, false)
    case 'submitExchange': return resolveExchange(state, false)
    case 'declareAiAction': {
      if (state.currentPlayer === null || state.currentPlayer === 'south' || state.pendingAiMove !== null || state.status !== 'playing') return state
      const player = state.currentPlayer
      const decision = safeAiDecision(state, player, decideAi(state, player))
      return { ...state, pendingAiMove: { player, decision }, message: decision.type === 'pass' ? `${PLAYER_NAMES[player]} 表态：过牌。` : `${PLAYER_NAMES[player]} 表态：要出牌。` }
    }
    case 'resolveAiPlay':
      if (state.pendingAiMove === null || state.currentPlayer !== state.pendingAiMove.player) return state
      return resolveAiPendingMove(state, state.pendingAiMove.player, state.pendingAiMove.decision)
    case 'aiTurn':
      if (state.currentPlayer === null || state.currentPlayer === 'south' || state.status !== 'playing') return state
      const decision = safeAiDecision(state, state.currentPlayer, decideAi(state, state.currentPlayer))
      return decision.type === 'pass' ? passTurn(state, state.currentPlayer) : playCards(state, state.currentPlayer, decision.cards)
  }
}
