import type { Card as CardModel } from '../game/cards'
import type { LevelRank } from '../game/level'
import { Card } from './Card'

interface PlayerAreaProps {
  name: string
  cards?: readonly CardModel[]
  collectedGroups?: readonly (readonly CardModel[])[]
  onRestoreCollection?: () => void
  count: number
  playedCards?: readonly CardModel[]
  tributeCards?: readonly CardModel[]
  lastAction?: 'played' | 'passed' | null
  announcement?: 'play' | 'pass' | null
  finishedRank?: number | null
  selectedCardIds?: readonly string[]
  onCardClick?: (card: CardModel) => void
  compact?: boolean
  revealHand?: boolean
  currentLevel?: LevelRank
  teamName?: string
}

export function PlayerArea({
  name,
  cards,
  collectedGroups = [],
  onRestoreCollection,
  count,
  playedCards = [],
  tributeCards = [],
  lastAction = null,
  announcement = null,
  finishedRank = null,
  selectedCardIds = [],
  onCardClick,
  compact = false,
  revealHand = false,
  currentLevel,
  teamName,
}: PlayerAreaProps) {
  return (
    <section className={`player-area ${compact ? 'compact' : 'human'}`}>
      <header>
        <strong>{name}</strong>
        {teamName && <small>{teamName}</small>}
        <span>{finishedRank === null ? `${count} 张` : `第 ${finishedRank} 名`}</span>
      </header>
      <div className={`latest-play ${compact ? '' : 'human-latest-play'}`}>
          {tributeCards.length > 0 ? (
            <>
              <span className="tribute-label">进贡</span>
              {tributeCards.map((card) => <Card key={card.id} card={card} currentLevel={currentLevel} />)}
            </>
          ) : announcement === 'play' ? (
            <span className="announcement">表态：要出牌</span>
          ) : announcement === 'pass' ? (
            <span className="announcement">表态：过牌</span>
          ) : lastAction === 'passed' ? (
            <span>过牌</span>
          ) : playedCards.length > 0 ? (
            playedCards.map((card) => <Card key={card.id} card={card} currentLevel={currentLevel} />)
          ) : (
            <span>等待出牌</span>
          )}
      </div>
      {(revealHand || !compact) && cards !== undefined ? (
        <div className={`hand arranged-hand ${revealHand && compact ? 'revealed-compact-hand' : ''}`}>
          {cards.map((card) => (
            <Card
              key={card.id}
              card={card}
              selected={selectedCardIds.includes(card.id)}
              onClick={onCardClick}
              currentLevel={currentLevel}
            />
          ))}
          {collectedGroups.length > 0 && (
            <section className="collected-group" aria-label="归集牌组">
              <div className="collected-header">
                <strong>同花顺</strong>
                <button type="button" onClick={onRestoreCollection}>恢复</button>
              </div>
              {collectedGroups.map((group, groupIndex) => (
                <div className="collected-cards" key={group.map((card) => card.id).join('|')}>
                  <span className="collected-index">{groupIndex + 1}</span>
                  {group.map((card) => (
                    <Card
                      key={card.id}
                      card={card}
                      selected={selectedCardIds.includes(card.id)}
                      onClick={onCardClick}
                      currentLevel={currentLevel}
                    />
                  ))}
                </div>
              ))}
            </section>
          )}
        </div>
      ) : null}
    </section>
  )
}
