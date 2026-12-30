// The moves people play in the opening, counted in games from Lichess by scripts/build-opening-book.mjs.
import book from './opening-book.json'
import { play, START } from './opening-names'

/** How many in a hundred play each move, for ratings below 1500, from 1500, and from 1800. After them come the moves that follow. */
type Entry = [low: number, middle: number, high: number, after?: Page]
interface Page { [uci: string]: Entry }
export interface BookMove { uci: string; share: number }

const BANDS = [1500, 1800]
const band = (rating: number) => BANDS.filter((b) => rating >= b).length
let pages: Map<string, Page> | null = null
/** Every position in the book, worked out the first time it is needed. */
function load(): Map<string, Page> {
  const found = new Map<string, Page>()
  const walk = (page: Page, board: string[], turn: number) => {
    found.set(board.join('') + turn, page)
    for (const [uci, [, , , after]] of Object.entries(page)) if (after) { const next = [...board]; play(next, uci); walk(after, next, 1 - turn) }
  }
  walk(book as unknown as Page, [...START], 0)
  return (pages = found)
}
const read = (board: string[], turn: number, rating: number, allowed: (uci: string) => boolean): BookMove[] =>
  Object.entries((pages ?? load()).get(board.join('') + turn) ?? {}).map(([uci, e]) => ({ uci, share: (e as number[])[band(rating)] || 0 })).filter((m) => m.share > 0 && allowed(m.uci)).sort((a, b) => b.share - a.share)

/** The corner that a castling king goes toward, and null for any other move. */
const corner = (board: string[], uci: string) => (/^e[18][gc][18]$/.test(uci) && /k/i.test(board[4 + 8 * (Number(uci[1]) - 1)]) ? (uci[2] === 'g' ? 'h' : 'a') + uci[1] : null)
/** Whether a move takes in passing: a pawn changes its file and nothing stands where it goes. */
function passes(board: string[], uci: string): boolean {
  const at = (s: string) => board[s.charCodeAt(0) - 97 + 8 * (Number(s[1]) - 1)]
  return uci[0] !== uci[2] && /p/i.test(at(uci)) && at(uci.slice(2)) === ' '
}

/** What players of a rating choose after these moves from the usual start. Empty once the game has left the book.
 *  Positions are compared by their pieces alone, so moves that the game so far has ruled out are left out here. */
export function usualMoves(history: string[], rating: number): BookMove[] {
  const board = [...START]
  if (!history.every((m) => play(board, m))) return []
  const last = history.at(-1) ?? '', touched = (square: string) => history.some((m) => m.startsWith(square) || m.slice(2, 4) === square)
  return read(board, history.length % 2, rating, (uci) => {
    const rook = corner(board, uci)
    if (rook) return !touched(uci.slice(0, 2)) && !touched(rook)
    return !passes(board, uci) || last === uci[2] + (uci[3] === '6' ? '7' : '2') + uci[2] + uci[1]
  })
}
export function usualMovesAt(fen: string, rating: number): BookMove[] {
  const [rows, turn, castling = '-', ep = '-'] = fen.split(' ')
  const board = [...rows.split('/').reverse().join('').replace(/\d/g, (n) => ' '.repeat(+n))]
  return read(board, turn === 'w' ? 0 : 1, rating, (uci) => {
    const rook = corner(board, uci)
    if (rook) { const side = rook[0] === 'h' ? 'k' : 'q'; return castling.includes(turn === 'w' ? side.toUpperCase() : side) }
    return !passes(board, uci) || ep === uci.slice(2, 4)
  })
}
/** One of these moves, as often as people play it. */
export function pickUsual(moves: BookMove[], random: () => number = Math.random): string | null {
  let r = random() * moves.reduce((a, m) => a + m.share, 0)
  return (moves.find((m) => (r -= m.share) < 0) ?? moves[0])?.uci ?? null
}
