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
const read = (key: string, rating: number): BookMove[] =>
  Object.entries((pages ?? load()).get(key) ?? {}).map(([uci, e]) => ({ uci, share: (e as number[])[band(rating)] || 0 })).filter((m) => m.share > 0).sort((a, b) => b.share - a.share)

/** What players of a rating choose after these moves from the usual start. Empty once the game has left the book. */
export function usualMoves(history: string[], rating: number): BookMove[] {
  const board = [...START]
  return history.every((m) => play(board, m)) ? read(board.join('') + (history.length % 2), rating) : []
}
export function usualMovesAt(fen: string, rating: number): BookMove[] {
  const [rows, turn] = fen.split(' ')
  const board = rows.split('/').reverse().join('').replace(/\d/g, (n) => ' '.repeat(+n))
  return read(board + (turn === 'w' ? 0 : 1), rating)
}
/** One of these moves, as often as people play it. */
export function pickUsual(moves: BookMove[], random: () => number = Math.random): string | null {
  let r = random() * moves.reduce((a, m) => a + m.share, 0)
  return (moves.find((m) => (r -= m.share) < 0) ?? moves[0])?.uci ?? null
}
