// "Think it through": pick candidate moves, find the best answers, say who stands better, then choose. What each move allows comes from
// Stockfish and the rules, in the words the coach uses.
import { Chess, type Color, type Move } from 'chess.js'
import { capital, ideasOf, list, nameFor, other, standing, whyBad, type Company } from './facts'
import { CHECKMATE, classify, winChance, type Analysis, type Evaluation, type Verdict } from './review'

/** A position to think about. The person is the side to move. */
export interface Problem {
  ref: string
  fen: string
  /** The move before it, and the position that was played from. */
  before: { fen: string; uci: string } | null
  /** The person's own game, or null for a puzzle. */
  game: { id: string; opponent: string; date: string; played: string; ply: number } | null
}

export type Stand = 'better' | 'equal' | 'worse'
/** `moves` is how many candidates to find, and `deep` how many moves to look ahead after each. */
export interface Level { moves: number; deep: 1 | 2; stand: boolean; name: string; about: string }
export const LEVELS: Level[] = [
  { moves: 2, deep: 1, stand: false, name: 'Two moves, one answer', about: 'Find two moves you might play, and the best answer to each. Then choose.' },
  { moves: 2, deep: 1, stand: true, name: 'Judge the position', about: 'As before, and say who stands better after each answer.' },
  { moves: 3, deep: 1, stand: true, name: 'Three moves', about: 'Find three moves, the best answer to each, and who stands better.' },
  { moves: 3, deep: 2, stand: true, name: 'One move further', about: 'Three moves again, but also find your own next move after each answer.' }
]
export const TOP = LEVELS.length
/** Two good ones in a row go up a level, two bad ones in a row go down. */
export function nextLevel(level: number, run: number, ok: boolean): { level: number; run: number } {
  const now = ok ? Math.max(0, run) + 1 : Math.min(0, run) - 1
  if (now >= 2 && level < TOP) return { level: level + 1, run: 0 }
  if (now <= -2 && level > 1) return { level: level - 1, run: 0 }
  return { level, run: now }
}

/** What the person has said so far. Each line starts with a candidate and goes on with the answer to it. */
export interface Thought { lines: string[][]; stands: (Stand | null)[]; choice: number | null }
export const NOTHING: Thought = { lines: [], stands: [], choice: null }
export type Step = { kind: 'candidate'; left: number } | { kind: 'answer' | 'next' | 'stand'; line: number } | { kind: 'choose' } | { kind: 'done' }

/** The position after some moves. */
export function after(fen: string, moves: string[]): Chess {
  const g = new Chess(fen)
  for (const m of moves) g.move(m)
  return g
}
const uciOf = (m: Move) => m.from + m.to + (m.promotion ?? '')

export function stepOf(fen: string, t: Thought, level: Level): Step {
  const left = Math.min(level.moves, new Chess(fen).moves().length) - t.lines.length
  if (left > 0) return { kind: 'candidate', left }
  for (const [i, line] of t.lines.entries()) {
    // A move that ends the game needs no more thought.
    if (after(fen, line).isGameOver()) continue
    if (line.length <= level.deep) return { kind: line.length === 1 ? 'answer' : 'next', line: i }
    if (level.stand && !t.stands[i]) return { kind: 'stand', line: i }
  }
  return t.choice === null ? { kind: 'choose' } : { kind: 'done' }
}
/** Takes back the last thing that was said. */
export function back(t: Thought): Thought {
  const lines = t.lines.map((l) => [...l]), stands = [...t.stands]
  if (t.choice !== null) return { ...t, choice: null }
  for (let i = lines.length - 1; i >= 0; i--) {
    if (stands[i]) { stands[i] = null; return { lines, stands, choice: null } }
    if (lines[i].length > 1) { lines[i].pop(); return { lines, stands, choice: null } }
  }
  return { ...NOTHING, lines: lines.slice(0, -1) }
}

/** An answer inside a line: what the person expected, whether it is about as strong as the best one, and the best one. */
export interface Guess { san: string; ok: boolean; best: string; why: string }
export interface WeighedLine {
  uci: string
  san: string
  verdict: Verdict
  /** About as good as the best move. */
  ok: boolean
  /** What the move does and what it allows. */
  says: string
  /** The strongest answer, for an arrow. */
  reply: string | null
  answer: Guess | null
  next: Guess | null
  stand: { said: Stand; ok: boolean; says: string } | null
}
export interface Weighed { lines: WeighedLine[]; /** The best move, when it is worth telling. */ best: { uci: string; san: string; says: string }; /** Other moves that are about as good, which the person did not name. */ also: string[] }

/** Winning chances that hardly matter: moves this close to the best are right too. */
export const CLOSE = 5
const YOU = (color: Color): Company => ({ color, playing: false })
const chance = (e: Evaluation, color: Color) => (color === 'w' ? winChance(e) : 100 - winChance(e))
/** In pawns out of a hundred for this side. A forced mate counts as far ahead. */
const score = (e: Evaluation, color: Color) => (e.mate !== undefined ? Math.sign(e.mate) * CHECKMATE : e.cp) * (color === 'w' ? 1 : -1)

/** Near the edge, both words are right. */
export function standsLike(e: Evaluation, color: Color, said: Stand): boolean {
  const s = score(e, color)
  return said === 'equal' ? Math.abs(s) < 100 : said === 'better' ? s > 30 : s < -30
}

export interface Engine { look: (fen: string) => Promise<Evaluation>; several: (fen: string) => Promise<Analysis['lines']> }

/** Whether a move in a line is about as strong as the best one there, and what the best one does. */
async function guess(line: string[], at: number, fen: string, color: Color, look: Engine['look']): Promise<Guess | null> {
  if (line.length <= at) return null
  const g = after(fen, line.slice(0, at)), here = g.fen(), mover = g.turn(), v = YOU(color)
  const came = g.history({ verbose: true }).at(-1) ?? null
  const was = await look(here), move = g.move(line[at]), now = await look(g.fen())
  const best = was.best ? new Chess(here).move(was.best) : move
  const ok = uciOf(move) === uciOf(best) || chance(was, mover) - chance(now, mover) < CLOSE
  const ideas = ideasOf(here, best.san, v, came).slice(0, 2)
  return { san: move.san, ok, best: best.san, why: ideas.length ? `It ${list(ideas)}.` : '' }
}

export async function weigh(p: Pick<Problem, 'fen' | 'before'>, t: Pick<Thought, 'lines' | 'stands'>, { look, several }: Engine): Promise<Weighed> {
  const { fen } = p
  const color = new Chess(fen).turn(), v = YOU(color)
  const came = p.before ? new Chess(p.before.fen).move(p.before.uci) : null
  const was = await look(fen)
  const seen = await Promise.all(t.lines.map(async (l) => { const g = new Chess(fen), move = g.move(l[0]); return { move, fenAfter: g.fen(), over: g.isGameOver(), mated: g.isCheckmate(), now: await look(g.fen()) } }))
  // Looking one move further can show that a move is better than it seemed.
  const top = seen.reduce<{ uci: string | null; value: number }>((a, s) => (chance(s.now, color) > a.value + CLOSE ? { uci: uciOf(s.move), value: chance(s.now, color) } : a), { uci: was.best, value: chance(was, color) })
  const bestMove = new Chess(fen).move(top.uci ?? t.lines[0][0])
  const lines = await Promise.all(seen.map(async ({ move, fenAfter, over, mated, now }, i): Promise<WeighedLine> => {
    const line = t.lines[i], isBest = uciOf(move) === uciOf(bestMove)
    const loss = Math.max(0, top.value - chance(now, color))
    const verdict = mated ? 'best' : classify(loss, isBest)
    const reply = now.best && !over ? new Chess(fenAfter).move(now.best) : null
    const good = verdict === 'best' || verdict === 'good'
    const ideas = good ? ideasOf(fen, move.san, v, came).slice(0, 2) : []
    const says = mated ? ['It is checkmate.'] : over ? ['It ends the game in a draw.'] : [
      ...(ideas.length ? [`It ${list(ideas)}.`] : []),
      // The better move is told once, below all of them.
      ...whyBad({ fenBefore: fen, fenAfter, san: move.san, color, verdict, bestSan: null, reply: reply?.san ?? null, came, was, now }, v)
    ]
    if (reply && !says.some((s) => s.includes(reply.san))) says.push(`The strongest answer is ${reply.san}.`)
    if (!over) says.push(`Then ${standing(now, v)}.`)
    const said = t.stands[i], end = after(fen, line)
    const last = said ? await look(end.fen()) : null
    return {
      uci: uciOf(move), san: move.san, verdict, ok: mated || isBest || loss < CLOSE, says: says.join(' '), reply: reply && uciOf(reply),
      answer: await guess(line, 1, fen, color, look), next: await guess(line, 2, fen, color, look),
      stand: said && last ? { said, ok: standsLike(last, color, said), says: `${capital(standing(last, v))}.` } : null
    }
  }))
  const others = await several(fen)
  const named = new Set([uciOf(bestMove), ...lines.map((l) => l.uci)])
  const near = others.filter((o) => others[0] && chance({ ...others[0], best: null }, color) - chance({ ...o, best: null }, color) < CLOSE && top.value - chance({ ...o, best: null }, color) < CLOSE)
  const ideas = ideasOf(fen, bestMove.san, v, came).slice(0, 2)
  const reply = await look(bestMove.after)
  const answer = reply.best ? new Chess(bestMove.after).move(reply.best) : null
  return {
    lines,
    best: { uci: uciOf(bestMove), san: bestMove.san, says: [ideas.length ? `It ${list(ideas)}.` : '', bestMove.san.endsWith('#') ? '' : `${answer ? `After ${nameFor(other(color), v).has} best answer, ${answer.san}, ` : 'Then '}${standing(reply, v)}.`].filter(Boolean).join(' ') },
    also: near.map((o) => o.moves[0]).filter((m) => !named.has(m)).map((m) => new Chess(fen).move(m).san)
  }
}

/** A position counts as solved when the choice was right and the person saw the best answer to it. */
export const solved = (w: Weighed, choice: number) => { const l = w.lines[choice]; return !!l?.ok && (l.answer?.ok ?? true) }

/** Whether a position leaves something to think about: a few legal moves, and a game that is not decided yet. */
export const worthThinking = (fen: string, now?: Evaluation) => {
  const g = new Chess(fen)
  return g.moves().length >= 3 && (!now || (now.mate === undefined && chance(now, g.turn()) > 10 && chance(now, g.turn()) < 92))
}
