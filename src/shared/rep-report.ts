// Looks over one side of a repertoire: likely moves it has no answer to, where the person left it in games, and what is worth a check.
import { Chess } from 'chess.js'
import { usualMovesAt } from './book'
import { positionKey } from './engine'
import { openingOf, type PlayedGame } from './results'
import { points } from './insights'
import { readLine, type OpeningCourse } from './practice'
import { fenOf, isMine, movesFrom, START_KEY, type RepMove, type Side } from './repertoire'

/** A move the opponent may well play, and the repertoire stops there. */
export interface Gap {
  /** The moves before it, as uci and in words. */
  moves: string[]; line: string
  uci: string; san: string; fen: string
  /** How many in a hundred play it in this position, or null when the opening book does not have it. */
  share: number | null
  /** How often that comes up in a game with this repertoire, in a hundred. */
  comes: number
  /** The person's games in which it was played, and the points from them. */
  games: number; points: number
  /** An answer to look at first, and the opening of the trainer that it comes from. */
  answer: string; from: string | null
}
/** A position where the person played something other than their own repertoire. */
export interface Stray { moves: string[]; line: string; /** The repertoire's moves here. */ mine: string[]; played: { san: string; times: number }[]; times: number; points: number }
/** One of the person's moves, for Stockfish to look at. `moves` ends with it. */
export interface Check { moves: string[]; line: string; san: string; comes: number }
export interface RepReport {
  /** Moves of the person's own on this side. */
  own: number
  /** Finished games of this color from the usual start, and how many of them began like the repertoire. */
  games: number; followed: number
  gaps: Gap[]
  strays: Stray[]
  /** How many more there are of each. */
  moreGaps: number; moreStrays: number
  /** The likeliest first. `left` more are not looked at. */
  checks: Check[]; left: number
}
export const MOST_GAPS = 12, MOST_STRAYS = 8, MOST_CHECKS = 60
/** An opponent's move counts as likely when it comes up in one game of a hundred. */
const LIKELY = 1
/** The person may play their moves in another order. A game that is back in the repertoire this soon did not leave it. */
const BACK = 6
/** After this many half-moves, a line may end without being called incomplete. */
const LONG = 12

export const inWords = (sans: string[]) => sans.map((s, i) => (i % 2 ? s : `${i / 2 + 1}. ${s}`)).join(' ')

/** Answers the opening trainer teaches, by position. */
function taught(courses: OpeningCourse[], side: Side): Map<string, { uci: string; from: string }> {
  const out = new Map<string, { uci: string; from: string }>()
  for (const o of courses) if (o.side === side) for (const l of o.lines) for (const m of readLine(l.pgn)) {
    const key = positionKey(m.before)
    if ((key.split(' ')[1] === 'w') === (side === 'white') && !out.has(key)) out.set(key, { uci: m.uci, from: o.name })
  }
  return out
}

export function reportOn(all: RepMove[], side: Side, played: PlayedGame[], rating: number, courses: OpeningCourse[] = []): RepReport {
  const mine = all.filter((m) => m.side === side), from = movesFrom(mine)
  const reached = new Set(mine.map((m) => m.to))
  const answers = (key: string) => !!from.get(key)?.some(isMine)

  // How often each position comes up, in a hundred games, following the opening book and the person's own moves.
  const comes = new Map<string, number>([[START_KEY, 100]]), way = new Map<string, RepMove[]>([[START_KEY, []]])
  let level = new Map<string, number>([[START_KEY, 100]])
  while (level.size) {
    const next = new Map<string, number>()
    for (const [key, p] of level) {
      const list = from.get(key) ?? [], usual = usualMovesAt(fenOf(key), rating)
      for (const m of list) {
        // Where the book ends, the repertoire's moves are taken as equally likely. A move the book does not have is rare.
        const part = isMine(m) || !usual.length ? 1 / list.length : (usual.find((u) => u.uci === m.uci)?.share ?? 0.5) / 100
        const old = way.get(m.to)
        if (old && old.length !== way.get(key)!.length + 1) continue // An order of moves that wastes time.
        if (!old) way.set(m.to, [...way.get(key)!, m])
        next.set(m.to, (next.get(m.to) ?? 0) + p * part)
      }
    }
    for (const [k, p] of next) comes.set(k, (comes.get(k) ?? 0) + p)
    level = next
  }
  const start = (key: string) => { const path = way.get(key)!; return { moves: path.map((m) => m.uci), sans: path.map((m) => m.san) } }

  // What the opponents and the person really played.
  const color = side === 'white' ? 'w' : 'b'
  const games = played.filter((g) => g.color === color && g.game.result !== '*' && openingOf(g.game) !== null)
  const met = new Map<string, { games: number; points: number }>(), left = new Map<string, { times: number; points: number; by: Map<string, number> }>()
  let followed = 0
  for (const { game } of games) {
    const g = new Chess(), won = points(game, color)
    const keys = [positionKey(g.fen())], sans: string[] = []
    // Openings are over long before move 40.
    try { for (const uci of game.moves.slice(0, 80)) { sans.push(g.move(uci).san); keys.push(positionKey(g.fen())) } } catch { /* The game is read up to the move that is not legal. */ }
    let own = 0
    for (let i = 0; i < sans.length; i++) {
      const key = keys[i], my = key.split(' ')[1] === color, list = from.get(key), uci = game.moves[i], san = sans[i]
      if (!list && (my || !way.has(key))) break
      const known = from.has(keys[i + 1]) || list?.some((m) => m.uci === uci)
      if (my) own += known ? 1 : 0
      if (known) continue
      const back = my ? keys.findIndex((k, n) => n > i + 1 && n <= i + BACK && reached.has(k)) : -1
      if (back > 0) { own++; i = back - 1; continue }
      if (my) {
        const s = left.get(key) ?? { times: 0, points: 0, by: new Map() }
        s.times++; s.points += won; s.by.set(san, (s.by.get(san) ?? 0) + 1)
        left.set(key, s)
      } else {
        const at = `${key} ${uci}`, m = met.get(at) ?? { games: 0, points: 0 }
        m.games++; m.points += won
        met.set(at, m)
      }
      break
    }
    if (own) followed++
  }

  const lessons = taught(courses, side)
  const gaps: Gap[] = []
  for (const [key, path] of way) {
    if ((key.split(' ')[1] === 'w') === (side === 'white')) continue
    const usual = usualMovesAt(fenOf(key), rating)
    const seen = [...met].filter(([k]) => k.startsWith(`${key} `)).map(([k]) => k.slice(key.length + 1))
    // Its own moves too, because an entry may end with the opponent's move.
    for (const uci of new Set([...usual.map((u) => u.uci), ...seen, ...(from.get(key) ?? []).map((m) => m.uci)])) {
      const g = new Chess(fenOf(key, path.length)), san = g.move(uci).san, to = positionKey(g.fen())
      if (answers(to) || g.isGameOver()) continue
      const share = usual.find((u) => u.uci === uci)?.share ?? null, often = ((share ?? 0) / 100) * comes.get(key)!
      const own = met.get(`${key} ${uci}`) ?? { games: 0, points: 0 }
      const early = path.length < LONG || from.has(key)
      if (own.games < 2 && !(early && often >= LIKELY)) continue
      const lesson = lessons.get(to)
      const { moves, sans } = start(key)
      gaps.push({ moves, line: inWords(sans), uci, san, fen: g.fen(), share, comes: often, games: own.games, points: own.points, answer: lesson?.uci ?? usualMovesAt(g.fen(), rating)[0]?.uci ?? g.moves({ verbose: true })[0].lan, from: lesson?.from ?? null })
    }
  }
  const weight = (g: Gap) => g.comes + (games.length ? (100 * g.games) / games.length : 0)
  gaps.sort((a, b) => weight(b) - weight(a))

  const strays: Stray[] = [...left].map(([key, s]) => {
    const { moves, sans } = start(key)
    return { moves, line: inWords(sans), mine: from.get(key)!.map((m) => m.san), played: [...s.by].map(([san, times]) => ({ san, times })).sort((a, b) => b.times - a.times), times: s.times, points: s.points }
  }).sort((a, b) => b.times - a.times || a.moves.length - b.moves.length)

  const own = [...way.keys()].flatMap((key) => (from.get(key) ?? []).filter(isMine).map((m) => ({ key, m })))
  const checks = own.map(({ key, m }): Check => {
    const { moves, sans } = start(key)
    return { moves: [...moves, m.uci], line: inWords([...sans, m.san]), san: m.san, comes: comes.get(key)! }
  }).sort((a, b) => b.comes - a.comes)
  return { own: own.length, games: games.length, followed, gaps: gaps.slice(0, MOST_GAPS), strays: strays.slice(0, MOST_STRAYS), moreGaps: Math.max(0, gaps.length - MOST_GAPS), moreStrays: Math.max(0, strays.length - MOST_STRAYS), checks: checks.slice(0, MOST_CHECKS), left: Math.max(0, checks.length - MOST_CHECKS) }
}
