import { Chess } from 'chess.js'
import { gainOf } from './exchange'
import { bookPly } from './opening-names'

/** Score of a position where the game has just ended in checkmate. */
export const CHECKMATE = 10000

/** An engine's view of one position, in hundredths of a pawn from White's side. */
export interface Evaluation {
  cp: number
  /** Moves to mate; positive when White mates. */
  mate?: number
  best: string | null
  /** The same position comes up for the third time here, or can with the next move. Worked out from the game, never saved. */
  draw?: true
  /** How the engine expects play to go on, starting with `best`. Missing in reviews from before it was kept. */
  line?: string[]
  /** How far White's winning chances still moved in the last steps of the search, 0 to 100, when that was a lot. */
  shaky?: number
}
/** How carefully Stockfish looks at every position of a review, and the most time it may take for one. */
export const QUALITIES = {
  fast: { label: 'Fast', depth: 11, ms: 1500 },
  normal: { label: 'Normal', depth: 14, ms: 4000 },
  deep: { label: 'Deep', depth: 18, ms: 10000 }
} as const
export type Quality = keyof typeof QUALITIES
export const qualityOf = (v: string | undefined): Quality => (v && v in QUALITIES ? (v as Quality) : 'normal')
/** Whether a look at this quality would be more careful than one at the other. */
export const deeperThan = (a: Quality, b: Quality) => QUALITIES[a].depth > QUALITIES[b].depth
/** Moves of a line worth keeping: enough to see what a tactic wins. */
export const LINE = 7
/** Whether a review kept the engine's lines. */
export const hasLines = (evals: Evaluation[]) => evals.some((e) => e.line)
/** The engine's best lines so far, best first. */
export interface Analysis { depth: number; lines: Array<{ cp: number; mate?: number; moves: string[] }> }
export type Verdict = 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder'
/** What a move is called. The verdict only says how much it gave up, and the accuracy and the counts of costly moves go by that. */
export type Label = Verdict | 'book' | 'missed'
export const isWeak = (l: Label | undefined): boolean => l === 'inaccuracy' || l === 'mistake' || l === 'blunder' || l === 'missed'
/** Worth going back to, and trying again. */
export const isKey = (l: Label | undefined): boolean => l === 'mistake' || l === 'blunder' || l === 'missed'
const CALLED: Record<Label, string> = { best: 'the best move', good: 'a good move', book: 'a book move', inaccuracy: 'an inaccuracy', mistake: 'a mistake', blunder: 'a blunder', missed: 'a missed win' }
export const called = (l: Label) => CALLED[l]
export interface ReviewedMove {
  ply: number
  san: string
  uci: string
  fenBefore: string
  verdict: Verdict
  label: Label
  /** Winning chances given up, 0 to 100. */
  loss: number
  bestSan: string | null
  bestUci: string | null
  practice?: { theme: string; label: string }
  /** The scores had not settled, and enough so that a deeper look could judge the move differently. */
  unsure?: boolean
}

/** A score in hundredths of a pawn, with a forced mate as a very large one. */
export const value = (e: Evaluation) => (e.mate !== undefined ? Math.sign(e.mate) * (CHECKMATE - Math.abs(e.mate)) : e.cp)
/** Lichess's published conversion from engine score to winning chances. */
export const winChance = (e: Evaluation) => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * Math.max(-1000, Math.min(1000, value(e))))) - 1)
/** How a position stands for `me`, who only has to hold it. */
export const standing = (e: Evaluation, me: 'w' | 'b'): 'lost' | 'level' | 'winning' => { const v = value(e) * (me === 'w' ? 1 : -1); return v < -200 ? 'lost' : v > 200 ? 'winning' : 'level' }
/** Someone who can force checkmate in this many moves should find it. */
const SHORT_MATE = 3
/** From here on the coach says that a side is winning, that it is clearly better, and that the game is about equal. */
const WINNING = 450, CLEAR = 180, EVEN = 60
/**
 * Whether a move let a win go without doing any other harm: a forced checkmate in at most three moves, or a winning position that is about
 * equal afterward. A move that loses a piece, or leaves its side worse off, is a mistake or a blunder instead.
 */
export function missesWin(before: string, uci: string, was: Evaluation, now: Evaluation): boolean {
  const s = before.split(' ')[1] === 'w' ? 1 : -1, had = s * value(was), has = s * value(now), mate = was.mate !== undefined ? s * was.mate : 0
  if (uci === was.best && !now.draw || has <= -EVEN || (now.mate !== undefined && has > 0)) return false
  if (mate > 0 && mate <= SHORT_MATE ? has >= WINNING : had < WINNING || has >= CLEAR) return mate > 0 && mate <= SHORT_MATE
  const g = new Chess(before), m = g.move(uci)
  if (!now.best || now.draw || g.isGameOver()) return true
  const reply = new Chess(g.fen()).move(now.best)
  return gainOf(g.fen(), reply) - (m.captured ? PIECES[m.captured] : 0) < 2
}
/** A move this close to the best one counts as right. */
export const CLOSE_ENOUGH = 5
/** Whether this side can force checkmate in few moves. */
const matesSoon = (e: Evaluation, white: boolean) => e.mate !== undefined && (white ? e.mate : -e.mate) > 0 && Math.abs(e.mate) <= SHORT_MATE
/**
 * What another try at a move is worth. The move from the game is never right: letting a checkmate go can cost next to nothing in a position
 * that stays won. For the same reason, where there was a short checkmate only a move that still forces one is right.
 */
export function judgeRetry(move: Pick<ReviewedMove, 'uci' | 'bestUci' | 'label' | 'fenBefore'>, uci: string, before: Evaluation, after: { loss: number; mates: boolean }): 'right' | 'played' | 'wins' | 'wrong' {
  if (uci === move.uci) return 'played'
  if (uci === move.bestUci || after.mates) return 'right'
  if (move.label === 'missed' && matesSoon(before, move.fenBefore.split(' ')[1] === 'w')) return after.loss < CLOSE_ENOUGH ? 'wins' : 'wrong'
  return after.loss < CLOSE_ENOUGH ? 'right' : 'wrong'
}
const PIECES = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }
/** The name for a move. An opening move that costs a lot keeps its verdict, also when it is well known. */
export const labelOf = (verdict: Verdict, book: boolean, missed: boolean): Label => (missed ? 'missed' : book && !isWeak(verdict) ? 'book' : verdict)
/** Whether a move that led to `after` was about as good as the best one, for a lesson that hoped for another. Missing a forced mate or a clear win of material is not. */
export function closeToBest(before: Evaluation, after: Evaluation, turn: 'w' | 'b'): boolean {
  const s = turn === 'w' ? 1 : -1
  return s * (winChance(before) - winChance(after)) < 6 && s * (value(before) - value(after)) < 150
}
export const formatEval = (e: Evaluation) => (Math.abs(e.cp) === CHECKMATE ? 'Checkmate' : e.mate !== undefined ? `#${e.mate}` : (e.cp > 0 ? '+' : '') + (e.cp / 100).toFixed(1))

export function classify(loss: number, playedBest: boolean): Verdict {
  if (playedBest || loss < 2) return playedBest ? 'best' : 'good'
  return loss >= 30 ? 'blunder' : loss >= 20 ? 'mistake' : loss >= 10 ? 'inaccuracy' : 'good'
}

/**
 * Stockfish looks at each position on its own, so it does not know that a position came up before. When a game ends by repetition,
 * the side that was losing could already claim half a point one move earlier.
 */
export function withRepetition(startFen: string, moves: string[], evals: Evaluation[]): Evaluation[] {
  const n = moves.length
  if (n < 8 || evals.length !== n + 1 || evals[n].draw) return evals
  const g = new Chess(startFen)
  for (const m of moves) g.move(m)
  if (!g.isThreefoldRepetition()) return evals
  // Some sites let a game go on for a move or two after the third time.
  let first = n
  for (;;) { g.undo(); if (!g.isThreefoldRepetition()) break; first-- }
  const out = [...evals], white = g.turn() === 'w', c = winChance(evals[first - 1])
  for (let i = first; i <= n; i++) out[i] = { cp: 0, best: null, draw: true }
  if ((white ? c : 100 - c) < 50) out[first - 1] = { cp: 0, best: moves[first - 1], draw: true }
  return out
}

/** evals[i] is the position before move i; the last entry is the final position. */
export function reviewGame(startFen: string, moves: string[], known: Evaluation[]): ReviewedMove[] {
  const evals = withRepetition(startFen, moves, known)
  const game = new Chess(startFen), book = bookPly(startFen, moves)
  return moves.map((uci, ply) => {
    const fenBefore = game.fen()
    const white = game.turn() === 'w'
    const best = evals[ply].best
    // Stockfish's own first choice can be the move that lets a win end in a draw.
    const repeats = !!evals[ply + 1].draw && uci === best
    const bestSan = best && !repeats ? new Chess(fenBefore).move(best).san : null
    const move = game.move(uci)
    const swing = winChance(evals[ply]) - winChance(evals[ply + 1])
    const loss = Math.max(0, white ? swing : -swing)
    const verdict = game.isCheckmate() ? 'best' : classify(loss, uci === best && !(repeats && loss >= 10))
    const out: ReviewedMove = { ply, san: move.san, uci, fenBefore, verdict, label: labelOf(verdict, ply < book && !game.isCheckmate(), !game.isCheckmate() && missesWin(fenBefore, uci, evals[ply], evals[ply + 1])), loss, bestSan, bestUci: bestSan ? best : null }
    const shaky = Math.max(evals[ply].shaky ?? 0, evals[ply + 1].shaky ?? 0)
    if (shaky && !game.isCheckmate() && uci !== best && classify(Math.max(0, loss - shaky), false) !== classify(loss + shaky, false)) out.unsure = true
    if (isKey(out.label)) out.practice = practiceFor(fenBefore, game.fen(), evals[ply], evals[ply + 1], white)
    return out
  })
}

function practiceFor(before: string, after: string, was: Evaluation, now: Evaluation, white: boolean): ReviewedMove['practice'] {
  const mine = white ? 1 : -1
  if (was.mate !== undefined && was.mate * mine > 0) return was.mate * mine === 1 ? { theme: 'mateIn1', label: 'Mate in one' } : { theme: 'mateIn2', label: 'Mate in two' }
  if (now.mate !== undefined && now.mate * mine < 0) return now.mate * mine === -1 ? { theme: 'mateIn1', label: 'Mate in one' } : { theme: 'mateIn2', label: 'Mate in two' }
  if (now.draw) return undefined
  if (now.best && new Chess(after).move(now.best).captured) return { theme: 'keepSafe', label: 'Protect your pieces' }
  if (before.split(' ')[0].replace(/[^qrbnQRBN]/g, '').length <= 4) return { theme: 'endgame', label: 'Endgames' }
  return undefined
}

/** Lichess's published accuracy of one move, 0 to 100, from the winning chances it gave up. */
export const moveAccuracy = (loss: number) => Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss) - 3.1669))
export const accuracyOf = (moves: Pick<ReviewedMove, 'loss'>[]) => (moves.length ? Math.round(moves.reduce((a, m) => a + moveAccuracy(m.loss), 0) / moves.length) : null)

/** The move that decided a game: whose it was, and their winning chances before and after it. */
export interface Turning { ply: number; white: boolean; from: number; to: number }
/** The last big slip that put the other side ahead for good, or else the most expensive one. Small slips count only when no big one was made. */
export function turningPoint(moves: ReviewedMove[], evals: Evaluation[]): Turning | null {
  const chances = evals.map(winChance)
  const slips = moves.filter((m) => m.loss >= 10)
  const forGood = (m: ReviewedMove) => {
    const ahead = Math.sign(chances[m.ply + 1] - 50)
    return ahead !== 0 && Math.sign(chances[m.ply] - 50) !== ahead && chances.slice(m.ply + 1).every((c) => Math.sign(c - 50) === ahead)
  }
  const big = slips.filter((m) => m.loss >= 20)
  // A win that ends in a draw by repetition was decided there.
  const m = slips.find((x) => evals[x.ply + 1].draw) ?? big.filter(forGood).at(-1) ?? big.sort((a, b) => b.loss - a.loss)[0] ?? slips.filter(forGood).at(-1)
  if (!m) return null
  const white = m.fenBefore.split(' ')[1] === 'w'
  const own = (c: number) => (white ? c : 100 - c)
  return { ply: m.ply, white, from: own(chances[m.ply]), to: own(chances[m.ply + 1]) }
}
