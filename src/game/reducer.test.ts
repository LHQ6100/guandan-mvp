import { describe, expect, it } from 'vitest'
import { chooseAiPlay } from './ai'
import { createDeck, type Card, type PlayerHands, type Rank } from './cards'
import {
  createGameState,
  createInitialState,
  createNextRoundState,
  gameReducer,
  passTurn,
  playCards,
  type PlayerPosition,
} from './reducer'

const deck = createDeck()

function cards(rank: Rank, count: number, offset = 0): Card[] {
  return deck.filter((card) => card.rank === rank).slice(offset, offset + count)
}

function stateWith(hands: PlayerHands) {
  return createGameState(hands)
}

describe('game turns', () => {
  it('deals control to the human first and advances after a legal play', () => {
    const state = stateWith([cards('3', 2), cards('4', 1), cards('5', 1), cards('6', 1)])
    const next = playCards(state, 'south', cards('3', 1))

    expect(next.players.south.hand).toHaveLength(1)
    expect(next.tableCards.map((card) => card.rank)).toEqual(['3'])
    expect(next.currentPlayer).toBe('east')
  })

  it('rejects invalid player selections without advancing the turn', () => {
    const state = stateWith([[...cards('3', 1), ...cards('5', 1)], cards('4', 1), cards('6', 1), cards('7', 1)])
    const next = playCards(state, 'south', state.players.south.hand)

    expect(next.currentPlayer).toBe('south')
    expect(next.players.south.hand).toHaveLength(2)
    expect(next.message).toContain('不构成')
  })

  it('clears the table and returns lead after all opponents pass', () => {
    let state = stateWith([cards('7', 2), cards('4', 1), cards('5', 1), cards('6', 1)])
    state = playCards(state, 'south', cards('7', 1))
    state = passTurn(state, 'east')
    state = passTurn(state, 'north')
    state = passTurn(state, 'west')

    expect(state.tableCards).toEqual([])
    expect(state.currentPlayer).toBe('south')
    expect(state.message).toContain('一轮结束')
  })

  it('gives the teammate the lead when the last player to play has finished', () => {
    let state = stateWith([cards('7', 1), cards('4', 2), cards('5', 2), cards('6', 2)])
    state = playCards(state, 'south', cards('7', 1))
    state = passTurn(state, 'east')
    state = passTurn(state, 'north')
    state = passTurn(state, 'west')

    expect(state.players.south.finishedRank).toBe(1)
    expect(state.currentPlayer).toBe('north')
    expect(state.tableCards).toEqual([])
  })

  it('assigns the remaining final rank and ends the game', () => {
    const base = stateWith([cards('7', 1), cards('4', 1), [], []])
    const state = {
      ...base,
      rankings: ['north', 'east'] as PlayerPosition[],
      players: {
        ...base.players,
        north: { ...base.players.north, finishedRank: 1 },
        east: { ...base.players.east, finishedRank: 2 },
      },
    }
    const ended = playCards(state, 'south', cards('7', 1))

    expect(ended.status).toBe('finished')
    expect(ended.rankings).toEqual(['north', 'east', 'south', 'west'])
    expect(ended.players.west.finishedRank).toBe(4)
  })

  it('ends immediately when both teammates have finished', () => {
    const base = stateWith([cards('7', 1), cards('4', 2), [], cards('6', 2)])
    const state = {
      ...base,
      rankings: ['north'] as PlayerPosition[],
      players: {
        ...base.players,
        north: { ...base.players.north, finishedRank: 1 },
      },
    }
    const ended = playCards(state, 'south', cards('7', 1))

    expect(ended.status).toBe('finished')
    expect(ended.rankings).toEqual(['north', 'south', 'east', 'west'])
    expect(ended.players.east.finishedRank).toBe(3)
    expect(ended.players.west.finishedRank).toBe(4)
  })

  it('performs an AI turn through the reducer', () => {
    let state = stateWith([cards('3', 2), cards('4', 1), cards('5', 1), cards('6', 1)])
    state = playCards(state, 'south', cards('3', 1))
    state = gameReducer(state, { type: 'aiTurn' })

    expect(state.players.east.hand).toHaveLength(0)
    expect(state.players.east.finishedRank).toBe(1)
    expect(state.currentPlayer).toBe('north')
  })

  it('makes an AI declare before its cards appear on the table', () => {
    let state = stateWith([cards('3', 2), cards('4', 2), cards('5', 2), cards('6', 2)])
    state = playCards(state, 'south', cards('3', 1))
    state = gameReducer(state, { type: 'declareAiAction' })

    expect(state.currentPlayer).toBe('east')
    expect(state.pendingAiMove?.player).toBe('east')
    expect(state.players.east.hand).toHaveLength(2)
    expect(state.tableCards.map((card) => card.rank)).toEqual(['3'])

    state = gameReducer(state, { type: 'resolveAiPlay' })
    expect(state.pendingAiMove).toBeNull()
    expect(state.players.east.hand).toHaveLength(1)
    expect(state.tableCards.map((card) => card.rank)).toEqual(['6'])
  })

  it('keeps an AI pass visible as a declaration before advancing the turn', () => {
    let state = stateWith([cards('7', 2), cards('4', 2), cards('5', 2), cards('6', 2)])
    state = playCards(state, 'south', cards('7', 1))
    state = gameReducer(state, { type: 'declareAiAction' })

    expect(state.currentPlayer).toBe('east')
    expect(state.pendingAiMove).toEqual({ player: 'east', decision: { type: 'pass' } })
    expect(state.players.east.lastAction).toBeNull()

    state = gameReducer(state, { type: 'resolveAiPlay' })
    expect(state.pendingAiMove).toBeNull()
    expect(state.players.east.lastAction).toBe('passed')
    expect(state.currentPlayer).toBe('north')
  })

  it('does not get stuck if an AI pending move tries to pass on an empty table', () => {
    const base = stateWith([cards('3', 2), cards('4', 1), cards('5', 1), cards('6', 1)])
    const state = {
      ...base,
      currentPlayer: 'east' as const,
      tableCards: [],
      pendingAiMove: { player: 'east' as const, decision: { type: 'pass' as const } },
    }
    const next = gameReducer(state, { type: 'resolveAiPlay' })

    expect(next.pendingAiMove).toBeNull()
    expect(next.players.east.hand).toHaveLength(0)
    expect(next.tableCards.map((card) => card.rank)).toEqual(['6'])
  })

  it('forces AI east to pass instead of bombing AI west teammate lead', () => {
    const base = stateWith([cards('3', 2), cards('4', 4), cards('5', 2), cards('9', 4)])
    const state = {
      ...base,
      currentPlayer: 'east' as const,
      lastPlayerToPlay: 'west' as const,
      tableCards: cards('4', 4),
      pendingAiMove: { player: 'east' as const, decision: { type: 'play' as const, cards: cards('9', 4) } },
    }
    const next = gameReducer(state, { type: 'resolveAiPlay' })

    expect(next.pendingAiMove).toBeNull()
    expect(next.players.east.hand).toHaveLength(4)
    expect(next.players.east.lastAction).toBe('passed')
    expect(next.tableCards.map((card) => card.rank)).toEqual(['4', '4', '4', '4'])
  })

  it('forces AI west to pass instead of bombing AI east teammate lead', () => {
    const base = stateWith([cards('3', 2), cards('9', 4), cards('5', 2), cards('4', 4)])
    const state = {
      ...base,
      currentPlayer: 'west' as const,
      lastPlayerToPlay: 'east' as const,
      tableCards: cards('4', 4),
      pendingAiMove: { player: 'west' as const, decision: { type: 'play' as const, cards: cards('9', 4) } },
    }
    const next = gameReducer(state, { type: 'resolveAiPlay' })

    expect(next.pendingAiMove).toBeNull()
    expect(next.players.west.hand).toHaveLength(4)
    expect(next.players.west.lastAction).toBe('passed')
    expect(next.tableCards.map((card) => card.rank)).toEqual(['4', '4', '4', '4'])
  })

  it('blocks direct AI playCards from bombing a teammate lead', () => {
    const base = stateWith([cards('3', 2), cards('9', 4), cards('5', 2), cards('4', 4)])
    const state = {
      ...base,
      currentPlayer: 'west' as const,
      lastPlayerToPlay: 'east' as const,
      tableCards: cards('4', 4),
    }
    const next = playCards(state, 'west', cards('9', 4))

    expect(next.players.west.hand).toHaveLength(4)
    expect(next.players.west.lastAction).toBe('passed')
    expect(next.tableCards.map((card) => card.rank)).toEqual(['4', '4', '4', '4'])
  })

  it('retains completed and current trick actions for two-round table display', () => {
    let state = stateWith([cards('7', 2), cards('4', 2), cards('5', 2), cards('6', 2)])
    state = playCards(state, 'south', cards('7', 1))
    state = passTurn(state, 'east')
    state = passTurn(state, 'north')
    state = passTurn(state, 'west')
    state = playCards(state, 'south', cards('7', 1, 1))

    expect(state.tricks).toHaveLength(2)
    expect(state.tricks[0].complete).toBe(true)
    expect(state.tricks[0].actions).toHaveLength(4)
    expect(state.tricks[1].actions).toHaveLength(1)
  })

  it('preserves the dealt starting hands for post-game replay', () => {
    const state = stateWith([[...cards('4', 2), ...cards('8', 2)], cards('5', 2), cards('6', 2), cards('7', 2)])
    const next = playCards(state, 'south', cards('4', 1))

    expect(next.startingHands.south.map((card) => card.rank)).toEqual(['4', '4', '8', '8'])
    expect(next.players.south.hand).toHaveLength(3)
  })

  it('can run a complete dealt game through to four rankings', () => {
    let state = createInitialState(() => 0.42)
    let turns = 0

    while (state.status === 'playing' && turns < 10000) {
      if (state.currentPlayer === 'south') {
        const decision = chooseAiPlay({
          hand: state.players.south.hand,
          tableCards: state.tableCards.length === 0 ? null : state.tableCards,
        })
        state = decision.type === 'pass'
          ? passTurn(state, 'south')
          : playCards(state, 'south', decision.cards)
      } else {
        state = gameReducer(state, { type: 'aiTurn' })
      }
      turns += 1
    }

    expect(state.status).toBe('finished')
    expect(turns).toBeLessThan(10000)
    expect(state.rankings).toHaveLength(4)
    expect(new Set(state.rankings).size).toBe(4)
  }, 30000)

  it('requires human return choice while AI only resolves its own exchanges', () => {
    const base = stateWith([cards('3', 1), cards('4', 1), cards('5', 1), cards('6', 1)])
    const finished = {
      ...base,
      status: 'finished' as const,
      rankings: ['south', 'north', 'east', 'west'] as PlayerPosition[],
      advancement: { winningTeam: 'teamA' as const, advanceBy: 3 as const, reason: 'double' },
      levels: { teamA: '5' as const, teamB: '2' as const },
    }
    const next = createNextRoundState(finished, [cards('3', 2), cards('A', 2), cards('4', 2), cards('K', 2)])

    expect(next.currentLevel).toBe('5')
    expect(next.status).toBe('tribute')
    expect(next.pendingTributes).toMatchObject([
      { from: 'west', to: 'south' },
      { from: 'east', to: 'north' },
    ])

    const afterWestOffer = gameReducer(next, { type: 'resolveAiExchange' })
    expect(afterWestOffer.tributePhase).toBe('tribute')
    expect(afterWestOffer.pendingTributes[0].cardId).not.toBeNull()
    expect(afterWestOffer.pendingTributes[0].complete).toBe(false)
    const afterWestAccept = gameReducer(afterWestOffer, { type: 'acceptTribute' })
    expect(afterWestAccept.pendingTributes[0].complete).toBe(true)
    const afterEastOffer = gameReducer(afterWestAccept, { type: 'resolveAiExchange' })
    expect(afterEastOffer.pendingTributes[1].cardId).not.toBeNull()
    const afterEastAccept = gameReducer(afterEastOffer, { type: 'resolveAiExchange' })
    expect(afterEastAccept.tributePhase).toBe('return')
    expect(afterEastAccept.pendingReturns[0].from).toBe('south')
    const returnCard = afterEastAccept.players.south.hand.find((card) => card.rank === '3')!
    const selected = gameReducer(afterEastAccept, { type: 'toggleCard', cardId: returnCard.id })
    const afterHuman = gameReducer(selected, { type: 'submitExchange' })
    expect(afterHuman.tributePhase).toBe('return')
    const ready = gameReducer(afterHuman, { type: 'resolveAiExchange' })
    expect(ready.status).toBe('playing')
    expect(ready.tributePhase).toBe('complete')
    expect(ready.currentPlayer).toBe('west')
    expect(ready.lastPlayerToPlay).toBeNull()
    expect(ready.tableCards).toEqual([])
    const declared = gameReducer(ready, { type: 'declareAiAction' })
    expect(declared.pendingAiMove?.player).toBe('west')
    expect(ready.message).toContain('AI 西')
  })

  it('keeps the winner as opening leader only when anti-tribute applies', () => {
    const base = stateWith([cards('3', 1), cards('4', 1), cards('5', 1), cards('6', 1)])
    const finished = {
      ...base,
      status: 'finished' as const,
      rankings: ['south', 'north', 'east', 'west'] as PlayerPosition[],
      advancement: { winningTeam: 'teamA' as const, advanceBy: 3 as const, reason: 'double' },
      levels: { teamA: '5' as const, teamB: '2' as const },
    }
    const next = createNextRoundState(finished, [cards('3', 2), cards('BJ', 1), cards('4', 2), cards('BJ', 1, 1)])

    expect(next.antiTribute).toBe(true)
    expect(next.tributePhase).toBe('complete')
    expect(next.status).toBe('playing')
    expect(next.currentPlayer).toBe('south')
  })

  it('starts with the player who gave the highest tribute card after tribute', () => {
    const base = stateWith([cards('3', 1), cards('4', 1), cards('5', 1), cards('6', 1)])
    const finished = {
      ...base,
      status: 'finished' as const,
      rankings: ['east', 'west', 'north', 'south'] as PlayerPosition[],
      advancement: { winningTeam: 'teamB' as const, advanceBy: 3 as const, reason: 'double' },
      levels: { teamA: '2' as const, teamB: '5' as const },
    }
    let next = createNextRoundState(finished, [cards('3', 1), cards('4', 1), cards('A', 1), cards('5', 1)])
    const tributeCard = next.players.south.hand[0]
    next = gameReducer(next, { type: 'toggleCard', cardId: tributeCard.id })
    next = gameReducer(next, { type: 'submitExchange' })
    next = gameReducer(next, { type: 'resolveAiExchange' })
    next = gameReducer(next, { type: 'resolveAiExchange' })
    next = gameReducer(next, { type: 'resolveAiExchange' })
    next = gameReducer(next, { type: 'resolveAiExchange' })
    next = gameReducer(next, { type: 'resolveAiExchange' })

    expect(next.status).toBe('playing')
    expect(next.currentPlayer).toBe('north')
    expect(next.roundLeader).toBe('north')
    expect(next.message).toContain('AI 北')
  })

  it('starts with the only tribute giver after single tribute', () => {
    const base = stateWith([cards('3', 1), cards('4', 1), cards('5', 1), cards('6', 1)])
    const finished = {
      ...base,
      status: 'finished' as const,
      rankings: ['south', 'east', 'north', 'west'] as PlayerPosition[],
      advancement: { winningTeam: 'teamA' as const, advanceBy: 1 as const, reason: 'single' },
      levels: { teamA: '3' as const, teamB: '2' as const },
    }
    let next = createNextRoundState(finished, [cards('3', 1), cards('4', 1), cards('5', 1), cards('A', 1)])

    expect(next.pendingTributes).toMatchObject([{ from: 'west', to: 'south' }])
    expect(next.pendingTributes).toHaveLength(1)

    next = gameReducer(next, { type: 'resolveAiExchange' })
    next = gameReducer(next, { type: 'acceptTribute' })
    const returnCard = next.players.south.hand.find((card) => card.rank === '3')!
    next = gameReducer(next, { type: 'toggleCard', cardId: returnCard.id })
    next = gameReducer(next, { type: 'submitExchange' })

    expect(next.status).toBe('playing')
    expect(next.currentPlayer).toBe('west')
    expect(next.roundLeader).toBe('west')
    expect(next.message).toContain('AI 西')
  })

  it('requires playing the A level before the match is won', () => {
    const base = stateWith([cards('7', 1), cards('4', 2), [], cards('6', 2)])
    const almostA = {
      ...base,
      levels: { teamA: 'K' as const, teamB: '2' as const },
      rankings: ['north'] as PlayerPosition[],
      players: {
        ...base.players,
        north: { ...base.players.north, finishedRank: 1 },
      },
    }
    const reachedA = playCards(almostA, 'south', cards('7', 1))

    expect(reachedA.status).toBe('finished')
    expect(reachedA.levels.teamA).toBe('A')
    expect(reachedA.matchWinner).toBeNull()

    const atA = {
      ...base,
      levels: { teamA: 'A' as const, teamB: '2' as const },
      currentLevel: 'A' as const,
      rankings: ['north'] as PlayerPosition[],
      players: {
        ...base.players,
        north: { ...base.players.north, finishedRank: 1 },
      },
    }
    const passedA = playCards(atA, 'south', cards('7', 1))

    expect(passedA.levels.teamA).toBe('A')
    expect(passedA.matchWinner).toBe('teamA')
  })
})
