// The double: an opponent that opens the way a player does, learned from that player's own games.
// It learns from a list of games and the player's color in each, so the games of somebody else would work too.
import { Chess } from 'chess.js'
import type { GameRecord } from './api'
import { STRONGEST_DOUBLE, type Bot } from './bots'
import { play, START } from './opening-names'
import { readPlacement } from './placement'
import { START_FEN } from './position'
import { ratingHistory } from './rating'
import { SITE_NAMES, type Site } from './sites'
import type { GameFindings, Slip } from './insights'
import { openingResults, type OpeningResult, type PlayedGame } from './results'

/** With fewer games it would leave them after a move or two. measure-double.ts in scripts shows what more games add. */
export const FEWEST_FOR_DOUBLE = 10
/** Habits reach this many half-moves into a game. */
export const REACH = 30
/** In a position that came up often, only the latest times count, so that changes in the player's openings show. */
const LATEST = 20

/** What a player did in each position, by the pieces on the board and whose turn it is. */
export type Habits = Map<string, Map<string, number>>
export interface Habit { uci: string; games: number }

/** "3 of 4 times", in a sentence such as "You played this 3 of 4 times you were here." */
export function timesOf({ games, of }: { games: number; of: number }): string {
  if (of === 1) return 'the one time'
  if (of >= LATEST) return games === of ? `all of the last ${of} times` : `${games} of the last ${of} times`
  return games === of ? (of === 2 ? 'both times' : `all ${of} times`) : `${games} of ${of} times`
}

/** Takes the games newest first. Positions are compared, so the order of moves that led there does not matter. */
export function learn(games: PlayedGame[]): Habits {
  const out: Habits = new Map(), times = new Map<string, number>()
  for (const { game, color } of games) {
    if (game.startFen !== START_FEN) continue
    const board = [...START]
    for (const [i, uci] of game.moves.slice(0, REACH).entries()) {
      if ((i % 2 ? 'b' : 'w') === color) {
        const key = board.join('') + (i % 2), n = times.get(key) ?? 0
        if (n < LATEST) {
          times.set(key, n + 1)
          const moves = out.get(key) ?? out.set(key, new Map()).get(key)!
          moves.set(uci, (moves.get(uci) ?? 0) + 1)
        }
      }
      if (!play(board, uci)) break
    }
  }
  return out
}

/** What the player did after these moves, most often first. */
export function habitsAt(habits: Habits, moves: string[]): Habit[] {
  const board = [...START]
  if (!moves.every((m) => play(board, m))) return []
  return [...(habits.get(board.join('') + (moves.length % 2)) ?? [])].map(([uci, games]) => ({ uci, games })).sort((a, b) => b.games - a.games)
}

/** A move from the player's own games, as often as they play it, or null where they have never been. */
export function doubleMove(habits: Habits, moves: string[], random: () => number = Math.random): { uci: string; games: number; of: number } | null {
  const found = habitsAt(habits, moves)
  if (!found.length) return null
  // The same pieces can stand there with other rights to castle or to capture in passing.
  const g = new Chess()
  for (const m of moves) g.move(m)
  const legal = new Set(g.moves({ verbose: true }).map((m) => m.lan)), can = found.filter((h) => legal.has(h.uci))
  const of = can.reduce((n, h) => n + h.games, 0)
  let r = random() * of
  const pick = can.find((h) => (r -= h.games) < 0)
  return pick ? { ...pick, of } : null
}

/** A mistake the player keeps making in the opening, so the double makes it too. */
export interface Repeat { color: 'w' | 'b'; /** The moves up to the mistake. */ moves: string[]; slip: Pick<Slip, 'san' | 'uci' | 'what' | 'loss' | 'fen' | 'bestSan'>; games: number; of: number }
/** Winning chances lost, in points, from which a move is worth punishing. */
const WORTH = 10
/** Less often than this, the double would rarely get there. */
const OFTEN = 1 / 3
const MOST_REPEATS = 8

export function repeatsOf(habits: Habits, games: (PlayedGame & { found?: GameFindings | null })[]): Repeat[] {
  const seen = new Set<string>(), out: Repeat[] = []
  for (const { game, color, found } of games) {
    if (game.startFen !== START_FEN) continue
    for (const s of found?.slips ?? []) {
      if (s.ply >= REACH || s.loss < WORTH) continue
      const key = `${s.fen.split(' ').slice(0, 2).join(' ')} ${s.uci}`
      if (seen.has(key)) continue
      seen.add(key)
      const moves = game.moves.slice(0, s.ply), all = habitsAt(habits, moves), of = all.reduce((n, h) => n + h.games, 0), times = all.find((h) => h.uci === s.uci)?.games ?? 0
      if (times && times / of >= OFTEN) out.push({ color, moves, slip: { san: s.san, uci: s.uci, what: s.what, loss: s.loss, fen: s.fen, bestSan: s.bestSan }, games: times, of })
    }
  }
  return out.sort((a, b) => b.games - a.games || b.slip.loss - a.slip.loss).slice(0, MOST_REPEATS)
}

/** Lichess ratings run higher than ChessLab's: about the same up to 1000, 150 more at 1450 and 300 more from 1750. */
export const fromLichess = (r: number) => Math.round(r <= 1000 ? r : r <= 1450 ? r - (150 * (r - 1000)) / 450 : r - Math.min(300, 150 + (r - 1450) / 2))
/** The other way around. */
export const toLichess = (r: number) => Math.round(r <= 1000 ? r : r <= 1300 ? 1000 + (r - 1000) * 1.5 : r <= 1450 ? 1450 + (r - 1300) * 2 : r + 300)
/** Rated games in ChessLab before its rating says more than one from a chess site. */
const SETTLED = 5
/** From the newest game that has a rating. */
function siteLevel(games: PlayedGame[]): { rating: number; site: Site | 'pgn' } | null {
  for (const { game: { imported }, color } of games) {
    const rating = color === 'w' ? imported?.whiteRating : imported?.blackRating
    if (imported && rating) return { rating: imported.site === 'lichess' ? fromLichess(rating) : rating, site: imported.site }
  }
  return null
}
/** How strong the person is, and where that comes from. Takes the games newest first. */
export function levelOf(games: PlayedGame[], everything: GameRecord[], placement?: string): { rating: number; from: string; /** Set when there is little behind it. */ guess?: true } {
  const placed = readPlacement(placement), history = ratingHistory([...everything].reverse(), placed), own = history.at(-1)!
  if (history.length > SETTLED || placed?.rating !== undefined) return { rating: own, from: 'your ChessLab rating' }
  const there = siteLevel(games)
  if (there) return { rating: there.rating, from: there.site === 'pgn' ? 'the rating in your latest imported game' : `your latest ${SITE_NAMES[there.site]} rating` }
  return { rating: own, from: 'your ChessLab rating, which has few games behind it', guess: true }
}

/** Somebody else to copy. Only the openings of their games are kept, newest first, apart from the person's own games. */
export interface Rival { id: string; name: string; site: Site | 'pgn'; /** When the games were read. */ at: string; games: { color: 'w' | 'b'; moves: string[]; result: GameRecord['result']; at: string; rating: number | null }[] }
export const rivalGames = (r: Rival): PlayedGame[] => r.games.map(({ color, moves, result, rating }) => ({
  color, game: { startFen: START_FEN, moves, result, imported: { site: r.site, whiteRating: rating, blackRating: rating } } as GameRecord
}))
export const rivalBot = (r: Rival): Bot => ({ id: r.id, kind: 'double', name: r.name, badge: 'Y', range: { min: 400, max: STRONGEST_DOUBLE, step: 100 }, blurb: `Opens the way ${r.name} does${r.site === 'pgn' ? '' : ` on ${SITE_NAMES[r.site]}`}, and then plays at their level. Never rated.` })

export interface DoubleView {
  games: number
  /** Games still needed before it can play. */
  missing: number
  rating: number
  from: string
  /** What it plays, by its own color. */
  openings: OpeningResult[]
  repeats: Repeat[]
  /** Games that Stockfish has not looked at, where mistakes may still be hidden. */
  unreviewed: number
  /** Where and when the games of somebody else were read. */
  site?: Rival['site']
  at?: string
}
const inRange = (rating: number) => Math.round(Math.min(STRONGEST_DOUBLE, Math.max(400, rating)) / 100) * 100
const UNKNOWN = 1500
export function viewRival(r: Rival): DoubleView {
  const games = rivalGames(r), there = siteLevel(games)
  return { games: games.length, missing: 0, rating: inRange(there?.rating ?? UNKNOWN), from: there ? (there.site === 'pgn' ? 'the rating in their latest game' : `their latest ${SITE_NAMES[there.site]} rating`) + (there.rating > STRONGEST_DOUBLE ? ', though a copy cannot be as strong as that' : '') : 'a guess, because these games have no ratings in them', openings: openingResults(games), repeats: [], unreviewed: games.length, site: r.site, at: r.at }
}
export function viewDouble(habits: Habits, games: (PlayedGame & { found?: GameFindings | null })[], everything: GameRecord[], placement?: string): DoubleView {
  const usual = games.filter((g) => g.game.startFen === START_FEN), { rating, from } = levelOf(games, everything, placement)
  return { games: usual.length, missing: Math.max(0, FEWEST_FOR_DOUBLE - usual.length), rating: inRange(rating), from, openings: openingResults(usual), repeats: repeatsOf(habits, usual), unreviewed: usual.filter((g) => !g.found).length }
}
