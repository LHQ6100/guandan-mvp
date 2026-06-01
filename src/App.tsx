import { useEffect, useMemo, useReducer, useState } from 'react'
import './App.css'
import { Card } from './components/Card'
import { PlayerArea } from './components/PlayerArea'
import { buildCardMemoryReport, type CardMemoryReport } from './game/cardMemory'
import { findStraightFlushes } from './game/handAnalyzer'
import type { LevelRank } from './game/level'
import { buildReplayFrame } from './game/replay'
import {
  createInitialState,
  gameReducer,
  PLAYER_NAMES,
  type PlayerPosition,
  type TurnRecord,
} from './game/reducer'
import { TEAM_NAMES } from './game/team'

function rankLabel(rank: string) {
  if (rank === 'SJ') return '小王'
  if (rank === 'BJ') return '大王'
  return rank
}

function locationLabel(location: string) {
  if (location === 'self') return '自己'
  if (location === 'teammate') return '对家'
  if (location === 'opponent') return '对手'
  return '混合'
}

function CircleAction({ turn, currentLevel }: { turn: TurnRecord; currentLevel: LevelRank }) {
  return (
    <div className="circle-action">
      <span className="circle-player">{PLAYER_NAMES[turn.player]}</span>
      {turn.type === 'pass' ? (
        <span className="circle-pass">过牌</span>
      ) : (
        <div className="circle-cards">
          {turn.cards.map((card) => <Card key={card.id} card={card} currentLevel={currentLevel} />)}
        </div>
      )}
    </div>
  )
}

function CardMemoryPanel({ report }: { report: CardMemoryReport }) {
  return (
    <section className="card-memory-panel" aria-label="记牌信息">
      <div className="memory-summary">
        <strong>记牌信息</strong>
        <span>小王已出 {report.playedJokers.small}/2</span>
        <span>大王已出 {report.playedJokers.big}/2</span>
      </div>
      <div className="memory-ranks">
        {report.rankCounts.map((item) => (
          <span key={item.rank} className={item.remaining >= 4 && item.rank !== 'SJ' && item.rank !== 'BJ' ? 'memory-risk' : undefined}>
            {rankLabel(item.rank)}：出 {item.played} / 剩 {item.remaining}
          </span>
        ))}
      </div>
      <div className="memory-bombs">
        <strong>炸弹判断</strong>
        {report.likelyBombs.length === 0 ? (
          <p>当前未看到确定炸弹。</p>
        ) : (
          <ul>
            {report.likelyBombs.slice(0, 12).map((bomb, index) => (
              <li key={`${bomb.owner}-${bomb.label}-${index}`}>
                {bomb.label}：{PLAYER_NAMES[bomb.owner]}（{locationLabel(bomb.location)}）
              </li>
            ))}
          </ul>
        )}
        <p className="memory-note">
          仍可能形成普通炸弹的点数：
          {report.possibleRankBombs.length === 0
            ? ' 无'
            : ` ${report.possibleRankBombs.map((item) => `${rankLabel(item.rank)}剩${item.remaining}`).join('、')}`}
        </p>
      </div>
    </section>
  )
}

function App() {
  const [game, dispatch] = useReducer(gameReducer, undefined, () => createInitialState())
  const [straightFlushOpen, setStraightFlushOpen] = useState(false)
  const [cardMemoryOpen, setCardMemoryOpen] = useState(false)
  const [collectedCardIdGroups, setCollectedCardIdGroups] = useState<string[][]>([])
  const [replayStep, setReplayStep] = useState<number | null>(null)
  const [replayPaused, setReplayPaused] = useState(false)
  const replaying = replayStep !== null
  const allTurns = useMemo(() => game.tricks.flatMap((trick) => trick.actions), [game.tricks])
  const replayFrame = replaying ? buildReplayFrame(game.startingHands, allTurns, replayStep) : null
  const pendingExchange = game.tributePhase === 'tribute' ? game.pendingTributes : game.pendingReturns
  const activeExchange = pendingExchange.find((item) => !item.complete) ?? null
  const humanOwesExchange = game.status === 'tribute' &&
    activeExchange?.from === 'south' &&
    (game.tributePhase === 'return' || activeExchange.cardId === null)
  const canAcceptTribute = game.status === 'tribute' &&
    game.tributePhase === 'tribute' &&
    activeExchange !== null &&
    activeExchange.cardId !== null &&
    activeExchange.to === 'south'
  const humanTurn = !replaying && game.status === 'playing' && game.currentPlayer === 'south'
  const visibleTurns = replayFrame?.visibleTurns ?? allTurns.slice(-4)
  const visibleCircle = visibleTurns.length === 0
    ? 1
    : Math.ceil(visibleTurns[visibleTurns.length - 1].sequence / 4)
  const importantStatus = !replaying && (
    game.status === 'tribute' ||
    ((game.antiTribute || game.tributePhase === 'complete') && allTurns.length === 0 && game.roundNumber > 1)
  )
  const statusText = !replaying &&
    game.status === 'playing' &&
    game.tributePhase === 'complete' &&
    allTurns.length === 0 &&
    game.currentPlayer !== null
    ? `贡牌交换完成，${PLAYER_NAMES[game.currentPlayer]} 先出。`
    : game.message
  const straightFlushes = useMemo(
    () => findStraightFlushes(game.players.south.hand, { currentLevel: game.currentLevel, config: game.config }),
    [game.players.south.hand, game.currentLevel, game.config],
  )
  const cardMemory = useMemo(
    () => buildCardMemoryReport({
      playedCards: game.playedCards,
      hands: {
        south: game.players.south.hand,
        east: game.players.east.hand,
        north: game.players.north.hand,
        west: game.players.west.hand,
      },
      teams: game.teams,
      perspective: 'south',
      currentLevel: game.currentLevel,
    }),
    [game.playedCards, game.currentLevel, game.players.east.hand, game.players.north.hand, game.players.south.hand, game.players.west.hand, game.teams],
  )
  const handCardIds = new Set(game.players.south.hand.map((card) => card.id))
  const collectedCardGroups = collectedCardIdGroups
    .map((group) => group.filter((id) => handCardIds.has(id)))
    .filter((group) => group.length > 0)
  const collectedIdSet = new Set(collectedCardGroups.flat())
  const collectedGroups = collectedCardGroups.map((group) =>
    game.players.south.hand.filter((card) => group.includes(card.id)),
  )
  const normalCards = game.players.south.hand.filter((card) => !collectedIdSet.has(card.id))

  function shownSeat(position: PlayerPosition) {
    return replayFrame?.seats[position] ?? game.players[position]
  }

  function tributeCardsFor(position: PlayerPosition) {
    return game.pendingTributes
      .filter((item) => !item.complete && item.from === position && item.cardId !== null)
      .map((item) => game.players[position].hand.find((card) => card.id === item.cardId))
      .filter((card): card is NonNullable<typeof card> => card !== undefined)
  }

  useEffect(() => {
    if (replaying) {
      if (!replayPaused && replayStep < allTurns.length) {
        const replayTimeoutId = window.setTimeout(() => setReplayStep(replayStep + 1), 1800)
        return () => window.clearTimeout(replayTimeoutId)
      }
      return
    }
    if (game.status === 'tribute') {
      const aiShouldAcceptTribute = activeExchange !== null &&
        game.tributePhase === 'tribute' &&
        activeExchange.cardId !== null &&
        activeExchange.to !== 'south'
      if (activeExchange !== null &&
        (
          aiShouldAcceptTribute ||
          (activeExchange.from !== 'south' && (game.tributePhase === 'return' || activeExchange.cardId === null))
        )
      ) {
        const exchangeTimeoutId = window.setTimeout(() => dispatch({ type: 'resolveAiExchange' }), 900)
        return () => window.clearTimeout(exchangeTimeoutId)
      }
      return
    }
    if (game.status !== 'playing' || game.currentPlayer === null || game.currentPlayer === 'south') return
    const timeoutId = window.setTimeout(() => {
      dispatch({ type: game.pendingAiMove === null ? 'declareAiAction' : 'resolveAiPlay' })
    }, game.pendingAiMove === null ? 700 : 1300)
    return () => window.clearTimeout(timeoutId)
  }, [activeExchange, allTurns.length, game.currentPlayer, game.pendingAiMove, game.status, game.tributePhase, replayPaused, replayStep, replaying])

  function newGame() {
    setStraightFlushOpen(false)
    setCardMemoryOpen(false)
    setCollectedCardIdGroups([])
    setReplayStep(null)
    setReplayPaused(false)
    dispatch({ type: 'newGame' })
  }

  function collectStraightFlush(cards: readonly { id: string }[]) {
    const ids = cards.map((card) => card.id)
    setCollectedCardIdGroups((groups) => (
      groups.some((group) => group.length === ids.length && group.every((id) => ids.includes(id))) ||
        groups.some((group) => group.some((id) => ids.includes(id)))
        ? groups
        : [...groups, ids]
    ))
    setStraightFlushOpen(false)
  }

  let replayText = ''
  if (replayFrame !== null) {
    if (replayFrame.complete) {
      replayText = '复盘结束，可以重新播放或退出复盘。'
    } else if (replayPaused) {
      replayText = '复盘已暂停：可以慢慢看四家手牌和当前出牌。'
    } else if (replayFrame.activeTurn === null) {
      replayText = '复盘开始：四家手牌已公开。'
    } else {
      replayText = `复盘中：${PLAYER_NAMES[replayFrame.activeTurn.player]} ${replayFrame.activeTurn.type === 'pass' ? '过牌' : '出牌'}。`
    }
  }

  return (
    <main className="table">
      <header className="title">
        <h1>掼蛋 MVP</h1>
        <p>{replaying ? '盘后明牌复盘 · 按原顺序重放本局' : '观察训练模式 · AI 自动按序表态再落牌'}</p>
      </header>

      <PlayerArea
        name={PLAYER_NAMES.north}
        count={shownSeat('north').hand.length}
        cards={replaying ? shownSeat('north').hand : undefined}
        revealHand={replaying}
        playedCards={shownSeat('north').lastPlay}
        tributeCards={tributeCardsFor('north')}
        lastAction={shownSeat('north').lastAction}
        announcement={!replaying && game.pendingAiMove?.player === 'north' ? game.pendingAiMove.decision.type : null}
        finishedRank={replaying ? null : game.players.north.finishedRank}
        currentLevel={game.currentLevel}
        teamName={TEAM_NAMES[game.teams.north]}
        compact
      />
      <div className="middle-row">
        <PlayerArea
          name={PLAYER_NAMES.west}
          count={shownSeat('west').hand.length}
          cards={replaying ? shownSeat('west').hand : undefined}
          revealHand={replaying}
          playedCards={shownSeat('west').lastPlay}
          tributeCards={tributeCardsFor('west')}
          lastAction={shownSeat('west').lastAction}
          announcement={!replaying && game.pendingAiMove?.player === 'west' ? game.pendingAiMove.decision.type : null}
          finishedRank={replaying ? null : game.players.west.finishedRank}
          currentLevel={game.currentLevel}
          teamName={TEAM_NAMES[game.teams.west]}
          compact
        />
        <section className="centre">
          <div className="turn-summary">
            <p>{replaying ? '盘后复盘' : `当前轮到：${game.currentPlayer === null ? '本局结束' : PLAYER_NAMES[game.currentPlayer]}`}</p>
            {!replaying && (
              <button className="memory-toggle" type="button" onClick={() => setCardMemoryOpen((value) => !value)}>
                {cardMemoryOpen ? '收起记牌' : '查看记牌'}
              </button>
            )}
          </div>
          <div className="level-board">
            <strong>第 {game.roundNumber} 局 · 级牌 {game.currentLevel}</strong>
            <span>{TEAM_NAMES.teamA}：{game.levels.teamA}</span>
            <span>{TEAM_NAMES.teamB}：{game.levels.teamB}</span>
          </div>
          <p className={`status${importantStatus ? ' status-important' : ''}`} role="status">
            {replaying ? replayText : statusText}
          </p>
          <section className="circle-history" aria-label="最近一圈出牌">
            <h2>第 {visibleCircle} 圈出牌</h2>
            {visibleTurns.length === 0 ? (
              <p className="empty-table">尚无出牌记录</p>
            ) : (
              <div className="circle-actions">
                {visibleTurns.map((turn) => <CircleAction key={turn.sequence} turn={turn} currentLevel={game.currentLevel} />)}
              </div>
            )}
          </section>
          {!replaying && cardMemoryOpen && <CardMemoryPanel report={cardMemory} />}
        </section>
        <PlayerArea
          name={PLAYER_NAMES.east}
          count={shownSeat('east').hand.length}
          cards={replaying ? shownSeat('east').hand : undefined}
          revealHand={replaying}
          playedCards={shownSeat('east').lastPlay}
          tributeCards={tributeCardsFor('east')}
          lastAction={shownSeat('east').lastAction}
          announcement={!replaying && game.pendingAiMove?.player === 'east' ? game.pendingAiMove.decision.type : null}
          finishedRank={replaying ? null : game.players.east.finishedRank}
          currentLevel={game.currentLevel}
          teamName={TEAM_NAMES[game.teams.east]}
          compact
        />
      </div>

      <div className="controls">
        {humanTurn && (
          <>
            <button type="button" disabled={game.selectedCardIds.length === 0} onClick={() => dispatch({ type: 'playSelected' })}>出牌</button>
            <button type="button" disabled={game.tableCards.length === 0} onClick={() => dispatch({ type: 'pass' })}>过牌</button>
          </>
        )}
        {!replaying && game.status === 'tribute' && humanOwesExchange && (
          <button type="button" disabled={game.selectedCardIds.length !== 1} onClick={() => dispatch({ type: 'submitExchange' })}>
            {game.tributePhase === 'tribute' ? '提交进贡' : '提交还贡'}
          </button>
        )}
        {!replaying && canAcceptTribute && (
          <button type="button" onClick={() => dispatch({ type: 'acceptTribute' })}>
            {activeExchange?.to === 'south' ? '接受进贡' : `让 ${activeExchange === null ? '' : PLAYER_NAMES[activeExchange.to]} 接受进贡`}
          </button>
        )}
        {replaying ? (
          <>
            {!replayFrame?.complete && (
              <button type="button" onClick={() => setReplayPaused((value) => !value)}>
                {replayPaused ? '继续复盘' : '暂停复盘'}
              </button>
            )}
            {replayFrame?.complete && <button type="button" onClick={() => { setReplayStep(0); setReplayPaused(false) }}>重新播放</button>}
            <button type="button" onClick={() => { setReplayStep(null); setReplayPaused(false) }}>退出复盘</button>
          </>
        ) : (
          <>
            <button className="hint-button" type="button" onClick={() => setStraightFlushOpen((value) => !value)}>
              {straightFlushOpen ? '收起同花顺提示' : '查询同花顺'}
            </button>
            <button type="button" onClick={newGame}>重新开始</button>
          </>
        )}
      </div>
      {!replaying && straightFlushOpen && (
        <section className="straight-flush-hint" aria-label="同花顺提示">
          <strong>同花顺提示</strong>
          {straightFlushes.length === 0 ? (
            <p>当前手牌没有五张同花连续牌。</p>
          ) : (
            straightFlushes.map((match, index) => (
              <div className="hint-match" key={`${match.suit}-${index}`}>
                <span>发现组合：</span>
                {match.cards.map((card) => <Card key={card.id} card={card} currentLevel={game.currentLevel} />)}
                <button type="button" onClick={() => collectStraightFlush(match.cards)}>归集</button>
              </div>
            ))
          )}
          <p className="hint-note">同花顺按炸弹出牌：大于五炸，小于六炸及以上和王炸。红桃级牌可作为逢人配补牌。</p>
        </section>
      )}
      <PlayerArea
        name={PLAYER_NAMES.south}
        count={shownSeat('south').hand.length}
        cards={replaying ? shownSeat('south').hand : normalCards}
        collectedGroups={replaying ? [] : collectedGroups}
        onRestoreCollection={() => setCollectedCardIdGroups([])}
        playedCards={shownSeat('south').lastPlay}
        tributeCards={tributeCardsFor('south')}
        lastAction={shownSeat('south').lastAction}
        finishedRank={replaying ? null : game.players.south.finishedRank}
        currentLevel={game.currentLevel}
        teamName={TEAM_NAMES[game.teams.south]}
        selectedCardIds={replaying ? [] : game.selectedCardIds}
        onCardClick={replaying ? undefined : (card) => dispatch({ type: 'toggleCard', cardId: card.id })}
      />

      {game.status === 'finished' && !replaying && (
        <section className="result-dialog" aria-label="本局结果">
          <h2>本局结束</h2>
          <ol>
            {game.rankings.map((position) => <li key={position}>{PLAYER_NAMES[position]}</li>)}
          </ol>
          {game.advancement && <p>{game.advancement.reason}</p>}
          <button type="button" onClick={() => { setReplayStep(0); setReplayPaused(false) }}>盘后复盘</button>
          {game.matchWinner === null && <button type="button" onClick={() => dispatch({ type: 'nextRound' })}>下一局</button>}
          <button type="button" onClick={newGame}>重新开始比赛</button>
        </section>
      )}
    </main>
  )
}

export default App
