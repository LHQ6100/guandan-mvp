export interface GameConfig {
  allowStraightFlushBomb: boolean
  straightFlushBombRank: 'betweenFiveAndSixCardBomb'
  allowTripleRunWithPairs: boolean
  tributeCanGiveWild: boolean
}

export const DEFAULT_GAME_CONFIG: GameConfig = {
  allowStraightFlushBomb: true,
  straightFlushBombRank: 'betweenFiveAndSixCardBomb',
  allowTripleRunWithPairs: true,
  tributeCanGiveWild: false,
}
