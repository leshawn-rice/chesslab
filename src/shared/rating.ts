export const START_RATING = 600
const PLACEMENT_GAMES = 3

/** Chance of a win by Elo, 0 to 1. */
export const expectedScore = (mine: number, theirs: number) => 1 / (1 + 10 ** ((theirs - mine) / 400))

/** Standard Elo update; score is 1, 0.5 or 0. */
export const updateRating = (mine: number, theirs: number, score: number, k = 40) =>
  Math.max(100, Math.round(mine + k * (score - expectedScore(mine, theirs))))

/** Opponents for learning. Games against them never count. */
export const neverRated = (botId: string | undefined) => botId === 'coach' || botId === 'double' || !!botId?.startsWith('rival:')

export interface RatedGame { result: string; playerColor: 'w' | 'b'; botRating: number | null; createdAt: string; assisted: boolean; moves: string[]; drill?: unknown; botId?: string }

/** Rating after each game that counts: finished, against a rated bot, without hints or takebacks. Practice positions and games with the coach or the double never count.
 *  A placement sets the rating from its date on, and the first games after it move the rating faster. */
export function ratingHistory(games: RatedGame[], placement?: { at: string; rating?: number } | null): number[] {
  const out = [START_RATING]
  let waiting = placement?.rating
  let quick = 0
  const place = () => {
    if (waiting === undefined) return
    if (out.length === 1) out[0] = waiting
    else out.push(waiting)
    waiting = undefined
    quick = PLACEMENT_GAMES
  }
  for (const g of games) {
    if (placement && g.createdAt >= placement.at) place()
    if (g.result === '*' || g.assisted || g.drill || neverRated(g.botId) || g.botRating == null || g.moves.length < 2) continue
    const score = g.result === '1/2-1/2' ? 0.5 : (g.result === '1-0') === (g.playerColor === 'w') ? 1 : 0
    out.push(updateRating(out[out.length - 1], g.botRating, score, quick-- > 0 ? 100 : 40))
  }
  place()
  return out
}

/** Rated games in ChessLab before its rating says more than one from a chess site. */
export const SETTLED = 5
