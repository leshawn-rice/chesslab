import { Chess } from 'chess.js'
import { readFileSync } from 'node:fs'

export interface LibraryPuzzle { id: string; fen: string; moves: string[]; rating: number; themes: string[]; opening: string }
/** The puzzles that come with the app, read without its own code. */
export const library = (): LibraryPuzzle[] => readFileSync('content/puzzles.csv', 'utf8').trim().split('\n').map((l) => {
  const [id, fen, moves, rating, themes, opening] = l.trimEnd().split(',')
  return { id, fen, moves: moves.split(' '), rating: Number(rating), themes: themes.split(' '), opening }
})

let starts: Map<string, LibraryPuzzle> | null = null
/** The puzzle that begins with this position on the board. Looked up in a list made once, because playing 18,000 first moves is slow. */
export const startingAt = (fen: string | null): LibraryPuzzle | undefined =>
  (starts ??= new Map(library().map((p) => { const g = new Chess(p.fen); g.move(p.moves[0]); return [g.fen(), p] }))).get(fen ?? '')
