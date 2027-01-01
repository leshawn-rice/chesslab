import book from './opening-names.json'

export interface OpeningName {
  /** Code from the Encyclopedia of Chess Openings, such as B50. */
  eco: string
  /** The most specific name, such as "Sicilian Defense: Najdorf Variation". */
  name: string
  /** The part before the colon, such as "Sicilian Defense". Use it to group games. */
  family: string
  /** The variation without the family, or null on the main line. */
  variation: string | null
  /** How many moves (one side at a time) had been played when this name was reached. */
  ply: number
}

/** The board as text, from a1 to h8. */
export const START = 'RNBQKBNRPPPPPPPP' + ' '.repeat(32) + 'pppppppprnbqkbnr'
const FIRST = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const at = (square: string) => square.charCodeAt(0) - 97 + (square.charCodeAt(1) - 49) * 8

/** Plays one move such as e2e4 on the board. False if there is no piece to move. */
export function play(board: string[], uci: string): boolean {
  const from = at(uci), to = at(uci.slice(2)), piece = board[from]
  if (!piece || piece === ' ') return false
  const pawn = piece === 'P' || piece === 'p'
  // A pawn that changes file without capturing anything takes en passant.
  if (pawn && (to - from) % 8 && board[to] === ' ') board[to + (piece === 'P' ? -8 : 8)] = ' '
  if ((piece === 'K' || piece === 'k') && Math.abs(to - from) === 2) {
    const right = to > from
    const rook = right ? to + 1 : to - 2
    board[right ? to - 1 : to + 1] = board[rook]
    board[rook] = ' '
  }
  board[to] = uci[4] ? (piece === 'P' ? uci[4].toUpperCase() : uci[4]) : piece
  board[from] = ' '
  return true
}

type Entry = Omit<OpeningName, 'ply'>
let names: Map<string, Entry> | null = null
let longest = 0
/** Every position on the way to a named one, too, with the families of the openings it can still lead to. */
const theory = new Map<string, Set<string>>()
/** Every named position, worked out the first time a name is needed. */
function load(): Map<string, Entry> {
  names = new Map()
  for (const [eco, name, line] of book as string[][]) {
    const board = [...START], moves = line.split(' '), colon = name.indexOf(': '), family = colon < 0 ? name : name.slice(0, colon)
    moves.forEach((m, i) => { play(board, m); const at = board.join('') + ((i + 1) % 2); (theory.get(at) ?? theory.set(at, new Set()).get(at)!).add(family) })
    longest = Math.max(longest, moves.length)
    names.set(board.join('') + (moves.length % 2), { eco, name, family, variation: colon < 0 ? null : name.slice(colon + 2) })
  }
  return names
}

/**
 * How many moves of a game from the normal starting position follow known openings: every position up to there is on the way to one that has
 * a name. Another order of moves counts, too.
 */
export function bookPly(startFen: string, moves: string[]): number {
  if (startFen !== FIRST) return 0
  if (!names) load()
  const board = [...START]
  let n = 0
  while (n < moves.length && play(board, moves[n]) && theory.has(board.join('') + ((n + 1) % 2))) n++
  return n
}

/**
 * The opening a game from the normal starting position has reached, or null before the first named move.
 * It looks at positions, so another order of moves gives the same name, and it keeps the last name once the game leaves known lines.
 * Moves are in the form e2e4. Fast enough to call on every move.
 */
export const openingAt = (moves: string[]): OpeningName | null => openingsIn(moves).at(-1) ?? null
/** The family of the opening a game from the normal starting position is in, as long as known lines of it can still follow. */
export function familyNow(moves: string[]): string | null {
  const family = openingAt(moves)?.family, board = [...START]
  return family && moves.every((m) => play(board, m)) && theory.get(board.join('') + (moves.length % 2))?.has(family) ? family : null
}
/** Every named position on the way, in order. */
export function openingsIn(moves: string[]): OpeningName[] {
  const known = names ?? load()
  const board = [...START]
  const found: OpeningName[] = []
  for (let i = 0; i < moves.length && i < longest + 4; i++) {
    if (!play(board, moves[i])) return found
    const entry = known.get(board.join('') + ((i + 1) % 2))
    if (entry) found.push({ ...entry, ply: i + 1 })
  }
  return found
}
