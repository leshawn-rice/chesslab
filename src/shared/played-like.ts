// How strong the play in one game looks, from how often people of each rating give up this much in such situations.
// scripts/rate-play.mjs makes the curves from Lichess games, and scripts/fit-played-like.mjs measures how far off this is.
// Not used in the app yet: src/shared/game-rating.ts still has the formula that is.
import { openingAt } from './opening-names'
import { winChance, type Evaluation } from './review'

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const WORTH: Record<string, number> = { n: 3, b: 3, r: 5, q: 9 }
/** Kinds of moves by the winning chances they gave up: less than 0.5, less than 1.5 and so on, and 35 or more. */
const STEPS = [0.5, 1.5, 3, 6, 12, 20, 35]
const KINDS = STEPS.length + 1, CELLS = 60
/** The ratings the curves are for: 500, 700 and so on to 2500. */
const FROM = 500, WIDE = 200, BANDS = 11

/**
 * The moves of each side that say something, White's first. Each is a number for the situation and what the move gave up: the phase, who
 * stood better, whether the other side had just made a mistake, and whether it had just taken something. Follows the pieces without
 * checking the rules, because lists of games ask for this for every game.
 */
export function situations(startFen: string, moves: string[], evals: Evaluation[], from = 0): [number[], number[]] {
  const [placement, turn] = startFen.split(' '), usual = startFen === START
  const board = new Map<string, string>()
  placement.split('/').forEach((row, r) => { let f = 0; for (const x of row) { if (x > '0' && x < '9') f += Number(x); else board.set('abcdefgh'[f++] + (8 - r), x.toLowerCase()) } })
  let left = [...board.values()].reduce((sum, p) => sum + (WORTH[p] ?? 0), 0)
  const book = Math.max(from, usual ? openingAt(moves)?.ply ?? 0 : 0), sides: [number[], number[]] = [[], []]
  let taken = false
  for (let i = 0; i < moves.length && i + 1 < evals.length; i++) {
    const black = (i % 2 === 1) !== (turn === 'b'), mine = (k: number) => { const w = winChance(evals[k]); return black ? 100 - w : w }
    const was = mine(i)
    if (i >= book && was >= 5 && was <= 95) {
      const lost = moves[i] === evals[i].best ? 0 : was - mine(i + 1)
      const phase = left <= 26 ? 2 : usual && i < 24 ? 0 : 1, stand = was < 25 ? 0 : was < 42 ? 1 : was < 58 ? 2 : was < 75 ? 3 : 4
      const gift = i > 0 && was - mine(i - 1) >= 10 ? 1 : 0
      sides[black ? 1 : 0].push((((phase * 5 + stand) * 2 + gift) * 2 + (taken ? 1 : 0)) * KINDS + STEPS.filter((s) => lost >= s).length)
    }
    const a = moves[i].slice(0, 2), b = moves[i].slice(2, 4), piece = board.get(a) ?? 'p', there = board.get(b)
    taken = !!there || (piece === 'p' && a[0] !== b[0])
    left += (moves[i][4] ? WORTH[moves[i][4]] : 0) - (there ? WORTH[there] ?? 0 : 0)
    if (piece === 'p' && a[0] !== b[0] && !there) board.delete(b[0] + a[1])
    board.set(b, moves[i][4] ?? piece)
    board.delete(a)
    if (piece === 'k' && Math.abs(a.charCodeAt(0) - b.charCodeAt(0)) === 2) { board.delete((b[0] === 'g' ? 'h' : 'a') + a[1]); board.set((b[0] === 'g' ? 'f' : 'd') + a[1], 'r') }
  }
  return sides
}

/** Three numbers for each situation and kind of move: how its share changes with the rating. */
export type Curves = number[][]
/** The logarithm of each share, for each of the ratings. */
export const tablesOf = (curves: Curves): Float64Array[] => Array.from({ length: BANDS }, (_, b) => {
  const z = (b - 5) / 5, t = Float64Array.from(curves, ([p, q, s]) => p + q * z + s * z * z)
  for (let c = 0; c < CELLS; c++) {
    let sum = 0
    for (let k = 0; k < KINDS; k++) sum += Math.exp(t[c * KINDS + k])
    for (let k = 0; k < KINDS; k++) t[c * KINDS + k] -= Math.log(sum)
  }
  return t
})

/** What is known about a rating before the game: where it probably is, and how far from there it may be. */
export interface Known { middle: number; width: number }
/**
 * The rating that these moves look like, given what is known. The moves of one game depend on each other, so each counts only as `counts`
 * of an independent one.
 */
export function likely(moves: number[], known: Known, tables: Float64Array[], counts: number): number {
  const at = tables.map((t) => moves.reduce((s, m) => s + t[m], 0) * counts), top = Math.max(...at)
  let sum = 0, all = 0
  for (let v = 300; v <= 2700; v += 50) {
    const x = Math.max(0, Math.min(BANDS - 1, (v - FROM) / WIDE)), b = Math.min(BANDS - 2, Math.floor(x))
    const p = Math.exp(at[b] + (x - b) * (at[b + 1] - at[b]) - top - (v - known.middle) ** 2 / (2 * known.width ** 2))
    sum += p * v
    all += p
  }
  return sum / all
}
