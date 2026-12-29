// Puts mistakes into detailed groups, and says how sure that is and whether it is changing. Shared by Practice and the coach.
// A mistake gets a detail only when the engine's line shows it. Most positional mistakes get none.
import { Chess, type Move, type PieceSymbol } from 'chess.js'
import type { GameRecord } from './api'
import type { GameFindings, Phase } from './insights'
import { MOTIFS, motifsOf, type Motif } from './motifs'
import { rateChange, rateOver, type Rate, type Tally } from './rates'
import type { Evaluation } from './review'
import { paceOf } from './sites'

const VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }
const FILES = 'abcdefgh'
/**
 * Points of material a line wins for the side that starts it, counted where it is quiet, or 100 for checkmate. With `whole`, a capture
 * at the very end counts too. The line comes from an engine, so its moves are taken as legal: finding every legal move again made
 * studying a game several times slower.
 */
export function lineWins(fen: string, line: string[], whole = false): number {
  const [placement, me] = fen.split(' ')
  // Rank 8 first, as in the FEN.
  const board = placement.split('/').flatMap((row) => [...row].flatMap((x) => (x > '0' && x < '9' ? Array<string>(Number(x)).fill('') : [x])))
  const at = (square: string) => (8 - Number(square[1])) * 8 + FILES.indexOf(square[0])
  let turn = me, sum = 0, settled = 0, passed = '-', played = 0
  for (const uci of line) {
    if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) break
    const from = at(uci), to = at(uci.slice(2)), piece = board[from]
    if (!piece || (piece < 'a' ? 'w' : 'b') !== turn) break
    const type = piece.toLowerCase(), aside = uci[0] !== uci[2]
    const enPassant = type === 'p' && aside && !board[to]
    const taken = enPassant ? 'p' : board[to].toLowerCase()
    const promoted = uci[4] as PieceSymbol | undefined
    const got = (taken ? VALUE[taken as PieceSymbol] : 0) + (promoted ? VALUE[promoted] - 1 : 0)
    sum += turn === me ? got : -got
    if (enPassant) board[at(uci[2] + uci[1])] = ''
    if (type === 'k' && Math.abs(from - to) === 2) {
      const corner = to > from ? to + 1 : to - 2
      board[(from + to) / 2] = board[corner]
      board[corner] = ''
    }
    board[to] = promoted ? (turn === 'w' ? promoted.toUpperCase() : promoted) : piece
    board[from] = ''
    passed = type === 'p' && Math.abs(from - to) === 16 ? uci[0] + (turn === 'w' ? 3 : 6) : '-'
    // After the other side has answered, what was won is still there.
    if (turn !== me) settled = sum
    turn = turn === 'w' ? 'b' : 'w'
    played++
  }
  // Nothing follows checkmate, so only the last position can be one.
  if (played) {
    const rows = Array.from({ length: 8 }, (_, r) => board.slice(r * 8, r * 8 + 8).map((x) => x || '1').join('').replace(/1+/g, (n) => String(n.length)))
    try { if (new Chess(`${rows.join('/')} ${turn} - ${passed} 0 1`).isCheckmate()) return turn === me ? -100 : 100 } catch { /* Not a position a game can reach. */ }
  }
  return whole ? sum : settled
}

/** Deflected and overloaded defenders were named wrongly more often than not when checked by hand, so they are not shown for now. */
export const UNSURE: Motif = 'deflection'

/** Ideas in a line that really wins something. Without the engine's line only the first move is known, which names little. */
export function winningMotifs(fen: string, e: Evaluation, last?: { to: string; captured: boolean }): Motif[] {
  const line = e.line ?? (e.best ? [e.best] : [])
  // Checked first, because naming the ideas takes far longer and most lines win nothing.
  return !line.length || (line.length > 1 && lineWins(fen, line) < 2) ? [] : motifsOf(fen, line, last).filter((x) => x !== UNSURE)
}

/**
 * Plain facts about a quiet move that a better one did not share. Only those that come with more mistakes than other moves do,
 * in 280 games between people. Even trades, weak pawns and pawn moves in front of the king were
 * tried too, and did not, or not clearly.
 */
export const HABITS = {
  retreat: { label: 'Pieces moved to where they do less', about: 'Pick the piece that does the least, and find it a square where it does more.' },
  queen: { label: 'Queen out too early', about: 'Bring out knights and bishops before the queen.' }
} as const
export type Habit = keyof typeof HABITS

const reach = (c: Chess, square: string, color: 'w' | 'b') => {
  const parts = c.fen().split(' ')
  parts[1] = color; parts[3] = '-'
  try { return new Chess(parts.join(' ')).moves({ square: square as Move['to'], verbose: true }).length } catch { return null }
}
export function habitsOf(fen: string, uci: string, best: string | null): Habit[] {
  const facts = (move: string): Partial<Record<Habit, boolean>> => {
    const before = new Chess(fen), after = new Chess(fen)
    const m = after.move(move)
    const color = m.color, home = color === 'w' ? '1' : '8'
    const undeveloped = before.board().flat().filter((p) => p && p.color === color && 'nb'.includes(p.type) && p.square[1] === home).length
    const was = m.piece === 'p' || m.piece === 'k' || m.captured ? null : reach(before, m.from, color)
    const now = was === null ? null : reach(after, m.to, color)
    return {
      retreat: was !== null && now !== null && now < was,
      queen: m.piece === 'q' && !m.captured && Number(fen.split(' ')[5]) <= 10 && undeveloped >= 3
    }
  }
  const mine = facts(uci), better = best ? facts(best) : {}
  return (Object.keys(HABITS) as Habit[]).filter((h) => mine[h] && !better[h])
}

/** missed: it was there for the person. allowed: their move gave it to the opponent. habit: a quiet mistake with that in it. */
export type DetailKey = `missed:${Motif}` | `allowed:${Motif}` | `habit:${Habit}`

/** What the opponent's last move offered, when it was a mistake too. */
export type Gift = 'capture' | 'tactic' | 'mate' | 'defense'
export const GIFTS: Record<Gift, { label: string; about: string }> = {
  capture: { label: 'Missed captures', about: 'After every move of theirs, look for a piece that nothing protects.' },
  tactic: { label: 'Missed tactics', about: 'When a move looks strange, look for what it stopped protecting.' },
  mate: { label: 'Missed checkmates', about: 'When their king has few squares, look at every check.' },
  defense: { label: 'Missed ways back', about: 'In a bad position, look for their mistakes before you give up on it.' }
}
/** `chance` is the person's winning chances before the opponent's mistake. */
export function giftIn(fen: string, e: Evaluation, chance: number, last?: { to: string; captured: boolean }): Gift | null {
  if (!e.best) return null
  if (e.mate !== undefined && (e.mate > 0) === (new Chess(fen).turn() === 'w')) return 'mate'
  const line = e.line ?? [e.best]
  // A single move says too little about what it wins, unless the piece was simply left there.
  if (motifsOf(fen, [e.best], last).includes('hanging') && (line.length === 1 || lineWins(fen, line) >= 2)) return 'capture'
  if (lineWins(fen, line) >= 2) return 'tactic'
  return chance < 30 ? 'defense' : null
}

export interface Split { label: string; examples: number; games: number }
export interface DetailReport {
  key: DetailKey
  label: string
  about: string
  /** Puzzles that train it, if there are any. */
  theme: string | null
  /** How often it went wrong. A tactic that was missed on several moves in a row counts once. */
  examples: number
  /** Different games it happened in. */
  games: number
  /** For things that were missed: how often they were there, and how often the person found them. */
  chances: { found: number; all: number } | null
  /** How often it went wrong: out of the chances for things that were missed, and otherwise out of the person's own moves. */
  rate: Rate
  confidence: 'low' | 'medium' | 'high'
  /** How the newer half of the games compares to the older half. Null when there is too little to compare. */
  trend: 'better' | 'worse' | 'steady' | null
  color: Split[]
  pace: Split[]
  phase: Split[]
}
/** Fewer examples than this could be chance, so they are not called a weakness. */
export const FEWEST_EXAMPLES = 3
const ENOUGH_FOR_TREND = 6

export const paceOfGame = (g: Pick<GameRecord, 'clock' | 'imported'>): string => g.imported?.pace ?? (g.clock ? paceOf(`${Math.round(g.clock.minutes * 60)}+${g.clock.increment}`, 'pgn') ?? 'No clock' : 'No clock')

type Chances = { found: Pick<GameFindings, 'chances' | 'slips' | 'lossByPhase'> }[]
/**
 * The times a tactic was there for the person in one game. While it stays on the board from one of their moves to the next it is one
 * chance, and `missed` is the first move that let go of it.
 */
function chancesOf(g: Chances[number], motif: Motif): { missed: number | null }[] {
  const out: { missed: number | null }[] = []
  let last = -9
  for (const c of g.found.chances.filter((x) => x.motif === motif).sort((a, b) => a.ply - b.ply)) {
    if (c.ply - last > 2) out.push({ missed: null })
    if (!c.found) out.at(-1)!.missed ??= c.ply
    last = c.ply
  }
  return out
}
export function chancesIn(games: Chances, motifs: readonly Motif[]): { found: number; all: number } {
  const all = games.flatMap((g) => motifs.flatMap((m) => chancesOf(g, m)))
  return { found: all.filter((c) => c.missed === null).length, all: all.length }
}
export const movesOf = (g: Chances[number]): number => Object.values(g.found.lossByPhase).reduce((a, p) => a + p.moves, 0)
/** How often these went wrong in each game. All of them have to be of one kind: `missed`, or not. */
export function talliesIn(games: Chances, details: readonly DetailKey[]): Tally[] {
  if (details[0]?.startsWith('missed:')) return games.map((g) => { const c = chancesIn([g], details.map((d) => d.slice(7) as Motif)); return { count: c.all - c.found, of: c.all } })
  return games.map((g) => { const of = movesOf(g); return { count: Math.min(of, g.found.slips.filter((s) => s.details.some((d) => details.includes(d))).length), of } })
}

/** Compares how often it went wrong in the older and in the newer half of the games. */
export function trendOf(older: Tally[], newer: Tally[]): DetailReport['trend'] {
  const all = (list: Tally[], what: keyof Tally) => list.reduce((n, t) => n + t[what], 0)
  return all(older, 'count') + all(newer, 'count') < ENOUGH_FOR_TREND || !all(older, 'of') || !all(newer, 'of') ? null : rateChange(older, newer, 0.1)
}

const PHASES: Record<Phase, string> = { opening: 'Opening', middlegame: 'Middlegame', endgame: 'Endgame' }
export function describeDetail(key: DetailKey): { label: string; about: string; theme: string | null } {
  const [kind, name] = key.split(':') as ['missed' | 'allowed' | 'habit', string]
  if (kind === 'habit') return { ...HABITS[name as Habit], theme: null }
  const { label, theme } = MOTIFS[name as Motif]
  const lower = label[0].toLowerCase() + label.slice(1)
  return kind === 'missed'
    ? { label: name === 'hanging' ? 'Pieces you could have taken' : `Missed ${lower}`, about: 'These were there for you to play.', theme }
    // Puzzles about hanging pieces are about taking the opponent's. Here the person has to look after their own.
    : { label: name === 'hanging' ? 'Pieces you left hanging' : `Walked into ${lower}`, about: 'Your move gave these to your opponent.', theme: name === 'hanging' ? 'keepSafe' : theme }
}

/** Detailed weaknesses with at least three examples in at least two games, most costly first. `studied` may be in any order. */
export function detailsOf(studied: { game: GameRecord; color: 'w' | 'b'; found: GameFindings }[]): DetailReport[] {
  const games = [...studied].sort((a, b) => a.game.createdAt.localeCompare(b.game.createdAt))
  const keys = new Set(games.flatMap((g) => g.found.slips.flatMap((s) => s.details)))
  const half = Math.floor(games.length / 2)
  // With an odd number of games the middle one is left out, so that both halves are the same size.
  const older = games.slice(0, half), newer = games.slice(games.length - half)
  const reports = [...keys].map((key) => {
    const motif = key.startsWith('missed:') ? (key.slice(7) as Motif) : null
    /** Each time it went wrong. The same count is behind the rate. */
    const of = (list: typeof games): { phase?: Phase }[] => list.flatMap((g) => {
      const slips = g.found.slips.filter((s) => s.details.includes(key))
      return motif ? chancesOf(g, motif).flatMap((c) => (c.missed === null ? [] : [{ phase: slips.find((s) => s.ply === c.missed)?.phase }])) : slips
    })
    const all = of(games)
    const by = (label: (g: (typeof games)[number]) => string) => [...new Set(games.map(label))].map((l) => { const list = games.filter((g) => label(g) === l); return { label: l, examples: of(list).length, games: list.length } }).sort((a, b) => b.examples / b.games - a.examples / a.games)
    const report: DetailReport = {
      key, ...describeDetail(key), examples: all.length, games: games.filter((g) => of([g]).length).length,
      chances: motif ? chancesIn(games, [motif]) : null, rate: rateOver(talliesIn(games, [key])),
      confidence: all.length >= 10 ? 'high' : all.length >= 5 ? 'medium' : 'low',
      trend: trendOf(talliesIn(older, [key]), talliesIn(newer, [key])),
      color: by((g) => (g.color === 'w' ? 'White' : 'Black')), pace: by((g) => paceOfGame(g.game)),
      phase: (Object.keys(PHASES) as Phase[]).map((p) => ({ label: PHASES[p], examples: all.filter((s) => s.phase === p).length, games: games.filter((g) => g.found.lossByPhase[p].moves > 0).length }))
    }
    return { report, cost: games.reduce((n, g) => n + g.found.slips.reduce((m, s) => m + (s.details.includes(key) ? s.loss : 0), 0), 0) }
  })
  return reports.filter(({ report: r }) => r.examples >= FEWEST_EXAMPLES && r.games >= 2).sort((a, b) => b.cost - a.cost).map((r) => r.report)
}

export interface GiftReport { all: number; taken: number; missed: Record<Gift, number> }
/** How the person answered the opponents' mistakes. */
export function giftsOf(studied: { found: GameFindings }[]): GiftReport {
  const missed = { capture: 0, tactic: 0, mate: 0, defense: 0 }
  let all = 0, taken = 0
  for (const { found } of studied) for (const g of found.gifts) { all++; if (g.taken) taken++; else missed[g.kind]++ }
  return { all, taken, missed }
}
