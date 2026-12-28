/** What a move leads to, seen from the side that plays it. */
export interface TableMove {
  san: string; uci: string
  /** 2 win, 1 win that the 50-move rule turns into a draw, 0 draw, -1 and -2 the same for a loss. */
  wdl: number
  mate: boolean
  /** A capture or a pawn move. */
  zeroing: boolean
  /** Half-moves until the next capture or pawn move with best play, negative when losing. */
  dtz: number
}
/** The exact result of a position for the side to move, and every legal move, best first. */
export interface TableResult { wdl: number; moves: TableMove[] }
/** How the download of the tables for 5 pieces is going, in bytes. */
export interface TableStatus { complete: boolean; running: boolean; done: number; total: number; problem: string | null }

export const pieceCount = (fen: string) => fen.split(' ')[0].replace(/[^a-z]/gi, '').length
/** Where castling is still possible, no table applies. */
export const inTables = (fen: string, most = 5) => pieceCount(fen) <= most && !/[KQkq]/.test(fen.split(' ')[2])
/** The game's exact result in words, from the result for the side to move. */
export function exactResult(wdl: number, turn: 'w' | 'b'): string {
  const winner = (wdl > 0) === (turn === 'w') ? 'White' : 'Black'
  return wdl === 0 ? 'Draw' : Math.abs(wdl) === 1 ? `Draw by the 50-move rule, though ${winner} could win without it` : `${winner} wins`
}
/** What a move did to the result: "same", or what it gave away. Results that the 50-move rule turns into a draw count as draws. */
export function slip(before: number, after: number): 'same' | 'win to draw' | 'win to loss' | 'draw to loss' {
  const kind = (n: number) => (n === 2 ? 1 : n === -2 ? -1 : 0)
  const [a, b] = [kind(before), kind(after)]
  return b >= a ? 'same' : a === 1 ? (b === 0 ? 'win to draw' : 'win to loss') : 'draw to loss'
}
