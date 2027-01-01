// What the pieces are worth, counted in pawns.
import type { PieceSymbol } from 'chess.js'

/** For adding up. The king is never won or lost, so it counts nothing. */
export const WORTH: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }
/** For comparing what attacks with what is attacked. No piece is worth more than the king. */
export const WORTH_IN_ATTACK: Record<PieceSymbol, number> = { ...WORTH, k: 100 }
