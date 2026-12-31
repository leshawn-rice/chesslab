import { Chess, type Move, type PieceSymbol } from 'chess.js'

const WORTH: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }

/** What a capture wins once both sides have taken everything they want on that square, counted in pawns. */
export function gainOf(fen: string, move: Move): number {
  if (!move.captured) return 0
  const g = new Chess(fen)
  g.move(move.san)
  const back = g.moves({ verbose: true }).filter((m) => m.to === move.to && m.captured).sort((a, b) => WORTH[a.piece] - WORTH[b.piece])[0]
  return WORTH[move.captured] - (back ? Math.max(0, gainOf(g.fen(), back)) : 0)
}
