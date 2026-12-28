// An estimate of how well each side played in one reviewed game. It never changes the ChessLab rating.
import type { GameRecord } from './api'
import { myColor } from './insights'
import { openingAt } from './opening-names'
import { readPlacement } from './placement'
import { ratingHistory } from './rating'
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

/** Terms of the fit. Four average moves are mixed in, so that a few lucky ones count for less. scripts/fit-game-rating.mjs works out the weights from games between bots of known strength. */
export const terms = ({ moves, loss, best }: Play) => [1, Math.log((loss * moves + 20) / (moves + 4) + 1), (best * moves + 1.5) / (moves + 4)]
export const WEIGHTS = [2431, -912, 1409]
/** How far off the play alone is: a part that stays, and a part that shrinks with more moves. */
export const SPREAD = { always: 333, perMove: 1133 }
/** How far a player's form in one game may be from their rating. */
export const FORM = 300

/** The rating that play looks like, pulled toward the rating the player is known to have, more so in short games. */
export function estimate(p: Play, known: number | null): number | null {
  if (p.moves < FEWEST) return null
  const seen = terms(p).reduce((sum, t, i) => sum + t * WEIGHTS[i], 0)
  const off = SPREAD.always ** 2 + SPREAD.perMove ** 2 / p.moves
  const trust = known === null ? 1 : FORM ** 2 / (FORM ** 2 + off)
  const mixed = known === null ? seen : known + trust * (seen - known)
  return Math.round(Math.max(100, Math.min(2500, mixed)) / 50) * 50
}

/** Both sides' estimates for a reviewed game, White first, or null where there is too little to go on. */
export function gameRatings(g: Pick<GameRecord, 'startFen' | 'moves' | 'drill'>, evals: Evaluation[], known: [number | null, number | null]): [number | null, number | null] {
  const [w, b] = playOf(g.startFen, g.moves, evals, g.drill?.from)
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
