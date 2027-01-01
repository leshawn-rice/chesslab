import { Chess, type Move } from 'chess.js'
import { WORTH } from './worth'


/** What a capture wins once both sides have taken everything they want on that square, counted in pawns. */
export function gainOf(fen: string, move: Move): number {
  if (!move.captured) return 0
  const g = new Chess(fen)
  g.move(move.san)
  const back = g.moves({ verbose: true }).filter((m) => m.to === move.to && m.captured).sort((a, b) => WORTH[a.piece] - WORTH[b.piece])[0]
  return WORTH[move.captured] - (back ? Math.max(0, gainOf(g.fen(), back)) : 0)
}
