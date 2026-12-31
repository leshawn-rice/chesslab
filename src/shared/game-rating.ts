// An estimate of how well each side played in one reviewed game. It never changes the ChessLab rating.
import type { GameRecord } from './api'
import human from './human-play.json'
import { myColor } from './insights'
import { openingAt } from './opening-names'
import { readPlacement } from './placement'
import { likely, situations, tablesOf } from './played-like'
import { neverRated, ratingHistory, SETTLED } from './rating'
import { winChance, type Evaluation } from './review'

/** Fewer moves than this, not counting the opening book and decided positions, say too little. */
export const FEWEST = 10
/** Winning chances outside these count as decided. */
const DECIDED = 5
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

export interface Play { moves: number; /** Average winning chances given up. */ loss: number; /** Share of moves that were the engine's first choice. */ best: number }
/** What the review says about each side's play, White first. `from` is the first move that was played in the game itself. */
export function playOf(startFen: string, moves: string[], evals: Evaluation[], from = 0): [Play, Play] {
  const book = Math.max(from, startFen === START ? openingAt(moves)?.ply ?? 0 : 0)
  const blackFirst = startFen.split(' ')[1] === 'b'
  const sides = [0, 1].map(() => ({ moves: 0, loss: 0, best: 0 }))
  for (let i = book; i < moves.length && i + 1 < evals.length; i++) {
    const black = (i % 2 === 1) !== blackFirst
    const was = winChance(evals[i])
    if (was < DECIDED || was > 100 - DECIDED) continue
    const right = moves[i] === evals[i].best
    const loss = right ? 0 : Math.max(0, (black ? -1 : 1) * (was - winChance(evals[i + 1])))
    const s = sides[black ? 1 : 0]
    s.moves++; s.loss += loss; if (right) s.best++
  }
  return sides.map((s) => { const n = Math.max(1, s.moves); return { moves: s.moves, loss: s.loss / n, best: s.best / n } }) as [Play, Play]
}

/** How far a player's form in one game may be from their rating. */
export const FORM = 300
/** Where players' ratings are, for someone nothing is known about. Wider than the 495 measured, so that weak and strong players are pulled less to the middle. */
export const PEOPLE = { middle: 1300, width: 700 }
/** The moves of one game depend on each other, so each counts only as this much of one. Higher numbers let a single game stand out more, but scripts/fit-played-like.mjs then finds it further from the players' ratings. */
export const COUNTS = 0.6
const tables = tablesOf(human.rapid.curves)

/** The rating that moves from `situations` look like on Lichess, starting from the rating the player is known to have. */
export function estimate(moves: number[], known: number | null): number | null {
  if (moves.length < FEWEST) return null
  const like = likely(moves, known === null ? PEOPLE : { middle: known, width: FORM }, tables, COUNTS)
  return Math.round(Math.max(100, Math.min(2500, like)) / 50) * 50
}

/** Both sides' estimates for a reviewed game, White first, or null where there is too little to go on. */
export function gameRatings(g: Pick<GameRecord, 'startFen' | 'moves' | 'drill'>, evals: Evaluation[], known: [number | null, number | null]): [number | null, number | null] {
  const [w, b] = situations(g.startFen, g.moves, evals, g.drill?.from)
  return [estimate(w, known[0]), estimate(b, known[1])]
}

/** The person's estimate for a reviewed game, or null when it has none or nobody knows which side was theirs. */
export function myGameRating(g: GameRecord, games: GameRecord[], placement?: string): number | null {
  const color = myColor(g)
  if (!g.evals || !color) return null
  return gameRatings(g, g.evals, knownRatings(g, games, placement))[color === 'w' ? 0 : 1]
}

/** Each side's rating at the time of a game, White first, where there is one. `games` may be in any order. */
export function knownRatings(g: GameRecord, games: GameRecord[], placement?: string): [number | null, number | null] {
  if (g.imported) return [g.imported.whiteRating, g.imported.blackRating]
  const placed = readPlacement(placement)
  const before = games.filter((x) => x.createdAt < g.createdAt).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  const history = ratingHistory(before, placed)
  const mine = history.length > 1 || placed?.rating !== undefined ? history.at(-1)! : null
  return g.playerColor === 'w' ? [mine, g.botRating] : [g.botRating, mine]
}

/** Both ratings before each game that says something about strength, by the game's id. Hints, takebacks and opponents that are never rated leave a game out. */
export function ratingsBefore(games: { game: GameRecord; color: 'w' | 'b' }[], everything: GameRecord[], placement?: string): Map<string, { mine: number; theirs: number }> {
  const out = new Map<string, { mine: number; theirs: number }>()
  for (const { game: { id, imported }, color } of games) {
    const [mine, theirs] = color === 'w' ? [imported?.whiteRating, imported?.blackRating] : [imported?.blackRating, imported?.whiteRating]
    if (mine && theirs) out.set(id, { mine, theirs })
  }
  const placed = readPlacement(placement), own = everything.filter((g) => !g.imported && g.botRating !== null && !g.assisted && !g.drill && !neverRated(g.botId) && g.result !== '*').sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  const shown = new Set(games.map((g) => g.game.id))
  own.forEach((g, i) => {
    const history = ratingHistory(own.slice(0, i), placed && placed.at <= g.createdAt ? placed : null)
    if (shown.has(g.id) && (history.length > SETTLED || (placed?.rating !== undefined && placed.at <= g.createdAt))) out.set(g.id, { mine: history.at(-1)!, theirs: g.botRating! })
  })
  return out
}
