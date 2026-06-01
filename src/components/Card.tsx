import type { Card as CardModel } from '../game/cards'
import type { LevelRank } from '../game/level'
import { isWildCard } from '../game/wildcard'

interface CardProps {
  card: CardModel
  selected?: boolean
  onClick?: (card: CardModel) => void
  currentLevel?: LevelRank
}

const suitSymbols = {
  spades: '\u2660',
  hearts: '\u2665',
  clubs: '\u2663',
  diamonds: '\u2666',
} as const

function labelForCard(card: CardModel): string {
  if (card.rank === 'SJ') return '小王'
  if (card.rank === 'BJ') return '大王'
  return card.rank
}

function isCourtRank(rank: CardModel['rank']): rank is 'J' | 'Q' | 'K' {
  return rank === 'J' || rank === 'Q' || rank === 'K'
}

function CardCorner({ label, suit }: { label: string; suit: string | null }) {
  return (
    <span className="card-index">
      <span className="card-rank">{label}</span>
      {suit !== null && <span className="card-corner-suit">{suit}</span>}
    </span>
  )
}

function JokerArtwork({ isBig }: { isBig: boolean }) {
  return (
    <span className="joker-art playing-card-art" aria-hidden="true">
      <span className="joker-star">{isBig ? '★' : '☆'}</span>
      <svg viewBox="0 0 48 54">
        <path className="joker-hat" d="M8 23c2-12 10-18 16-10 6-8 14-2 16 10-6-3-11-4-16-2-5-2-10-1-16 2Z" />
        <circle className="joker-face" cx="24" cy="30" r="9" />
        <circle className="joker-eye" cx="20" cy="28" r="1.3" />
        <circle className="joker-eye" cx="28" cy="28" r="1.3" />
        <path className="joker-smile" d="M19 33c3 3 7 3 10 0" />
        <path className="joker-collar" d="M14 47l5-6 5 6 5-6 5 6" />
        {isBig && <path className="joker-crown" d="M17 12l3-7 4 5 4-5 3 7" />}
      </svg>
      <span className="joker-word">{isBig ? 'BIG JOKER' : 'JOKER'}</span>
    </span>
  )
}

function CourtArtwork({ rank }: { rank: 'J' | 'Q' | 'K' }) {
  const title = rank === 'K' ? 'KING' : rank === 'Q' ? 'QUEEN' : 'JACK'
  return (
    <span className={`court-art court-${rank.toLowerCase()} playing-card-art`} aria-hidden="true">
      <svg viewBox="0 0 54 66">
        <rect className="court-frame" x="5" y="5" width="44" height="56" rx="5" />
        {rank === 'K' && <path className="court-crown" d="M15 20l4-10 8 7 8-7 4 10Z" />}
        {rank === 'Q' && <path className="court-crown" d="M16 20l5-9 6 7 6-7 5 9Z" />}
        {rank === 'J' && <path className="court-cap" d="M14 21c5-10 22-12 27 0-11-4-18-4-27 0Z" />}
        <circle className="court-face" cx="27" cy="29" r="8.5" />
        <path className="court-body" d="M12 57c2-12 8-18 15-18s13 6 15 18Z" />
        {rank === 'K' && <path className="court-detail" d="M27 41v14M21 48h12" />}
        {rank === 'Q' && <path className="court-detail" d="M21 43l6 9 6-9M20 56h14" />}
        {rank === 'J' && <path className="court-detail" d="M18 43l18 11M36 43L18 54" />}
      </svg>
      <span className="court-title">{title}</span>
    </span>
  )
}

export function Card({ card, selected = false, onClick, currentLevel }: CardProps) {
  const isRed = card.suit === 'hearts' || card.suit === 'diamonds' || card.rank === 'BJ'
  const colourClass = isRed ? 'red' : 'black'
  const isJoker = card.rank === 'SJ' || card.rank === 'BJ'
  const isCourt = isCourtRank(card.rank)
  const wild = isWildCard(card, currentLevel)
  const label = labelForCard(card)
  const suit = card.suit === null ? null : suitSymbols[card.suit]

  return (
    <button
      className={`card ${selected ? 'selected' : ''} ${colourClass} ${isJoker ? 'joker' : ''} ${isCourt ? 'court' : ''} ${wild ? 'wild' : ''}`}
      type="button"
      onClick={() => onClick?.(card)}
      aria-pressed={selected}
    >
      <CardCorner label={label} suit={suit} />
      {isJoker ? (
        <JokerArtwork isBig={card.rank === 'BJ'} />
      ) : isCourtRank(card.rank) ? (
        <>
          <CourtArtwork rank={card.rank} />
          {suit !== null && <span className="court-suit">{suit}</span>}
        </>
      ) : (
        <span className="card-center">
          <span className="center-rank">{label}</span>
          {suit !== null && <span className="card-suit">{suit}</span>}
        </span>
      )}
      <span className="card-index card-index-bottom" aria-hidden="true">
        <span className="card-rank">{label}</span>
        {suit !== null && <span className="card-corner-suit">{suit}</span>}
      </span>
      {wild && <span className="wild-tag">配</span>}
    </button>
  )
}
