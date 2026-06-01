import type { Card, Rank } from './cards'
import type { LevelRank } from './level'

export interface WildcardSubstitution {
  cardId: string
  substituteRank: Rank
}

export function isWildCard(card: Card, currentLevel?: LevelRank): boolean {
  return currentLevel !== undefined && card.suit === 'hearts' && card.rank === currentLevel
}
