// Counts how games went, by opening, color, time control or anything else, so that every screen counts the same way.
import type { GameRecord } from './api'
import { points, type GameFindings } from './insights'
import { openingAt } from './opening-names'

/** A game and the person's color in it. `found` is there once Stockfish has looked at it. */
export interface PlayedGame { game: GameRecord; color: 'w' | 'b'; found?: GameFindings | null; /** Both ratings before the game, from the same place, when both are known. */ ratings?: { mine: number; theirs: number } | null }
export interface Results { games: number; wins: number; draws: number; losses: number; /** A win is 1 and a draw is half. */ points: number }
export interface OpeningResult extends Results {
  /** The opening family, such as "Sicilian Defense". */
  name: string
  color: 'w' | 'b'
  /** Average winning chances after ten moves, over `reviewed` games. Null when there are none. */
  chance: number | null
  reviewed: number
}
const USUAL = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq'

/** Games without a result are left out. */
export function resultsOf(games: PlayedGame[]): Results {
  const out: Results = { games: 0, wins: 0, draws: 0, losses: 0, points: 0 }
  for (const { game, color } of games) {
    if (game.result === '*') continue
    const p = points(game, color)
    out.games++; out.points += p
    out[p === 1 ? 'wins' : p === 0 ? 'losses' : 'draws']++
  }
  return out
}

export function groupBy<T>(list: T[], key: (x: T) => string | null): Map<string, T[]> {
  const out = new Map<string, T[]>()
  for (const x of list) { const k = key(x); if (k !== null) (out.get(k) ?? out.set(k, []).get(k)!).push(x) }
  return out
}

/** The name of a game's opening, or null when it has none or started from another position. */
export const openingOf = (g: Pick<GameRecord, 'startFen' | 'moves'>): string | null => (g.startFen.startsWith(USUAL) ? openingAt(g.moves)?.family ?? null : null)

/** Results by opening and color, the most played first. */
export function openingResults(games: PlayedGame[]): OpeningResult[] {
  const groups = groupBy(games.filter((g) => g.game.result !== '*'), (g) => { const name = openingOf(g.game); return name && name + g.color })
  return [...groups.values()].map((list) => {
    const chances = list.flatMap((g) => (typeof g.found?.afterOpening === 'number' ? [g.found.afterOpening] : []))
    return { name: openingOf(list[0].game)!, color: list[0].color, ...resultsOf(list), chance: chances.length ? chances.reduce((a, b) => a + b, 0) / chances.length : null, reviewed: chances.length }
  }).sort((a, b) => b.games - a.games)
}
