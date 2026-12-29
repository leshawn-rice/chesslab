import { Chess } from 'chess.js'
import { readFileSync } from 'node:fs'

export interface LibraryPuzzle { id: string; fen: string; moves: string[]; rating: number; themes: string[]; opening: string }
/** The puzzles that come with the app, read without its own code. */
export const library = (): LibraryPuzzle[] => readFileSync('content/puzzles.csv', 'utf8').trim().split('\n').map((l) => {
  const [id, fen, moves, rating, themes, opening] = l.trimEnd().split(',')
  return { id, fen, moves: moves.split(' '), rating: Number(rating), themes: themes.split(' '), opening }
})

let all: LibraryPuzzle[] | null = null
/** The side to move, the number of the move, and the rows of the board. */
const parts = (fen: string) => { const [rows, turn, , , , n] = fen.split(' '); return { rows: rows.split('/'), turn, n: Number(n) } }
/** The puzzle that begins with this position on the board. Playing all 18,000 first moves takes GitHub's computers longer than a test
 *  waits, so only the few that can fit are played: the right move number, and nothing different outside the rows of the first move. */
export const startingAt = (fen: string | null): LibraryPuzzle | undefined => {
  all ??= library()
  if (!fen) return undefined
  const now = parts(fen), before = now.turn === 'w' ? now.n - 1 : now.n
  return all.find((p) => {
    if (Number(p.fen.slice(p.fen.lastIndexOf(' ') + 1)) !== before) return false
    const was = parts(p.fen), [from, to] = [p.moves[0][1], p.moves[0][3]].map((r) => 8 - Number(r))
    if (was.turn === now.turn || was.rows.some((row, i) => i !== from && i !== to && row !== now.rows[i])) return false
    const g = new Chess(p.fen)
    g.move(p.moves[0])
    return g.fen() === fen
  })
}
