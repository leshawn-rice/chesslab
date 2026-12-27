export const START_RATING = 600

/** Standard Elo update; score is 1, 0.5 or 0. */
export const updateRating = (mine: number, theirs: number, score: number, k = 40) =>
  Math.max(100, Math.round(mine + k * (score - 1 / (1 + 10 ** ((theirs - mine) / 400)))))

export interface RatedGame { result: string; playerColor: 'w' | 'b'; botRating: number | null; assisted: boolean; moves: string[] }

/** Rating after each game that counts: finished, against a rated bot, without hints or takebacks. */
export function ratingHistory(games: RatedGame[]): number[] {
  const out = [START_RATING]
  for (const g of games) {
    if (g.result === '*' || g.assisted || g.botRating == null || g.moves.length < 2) continue
    const score = g.result === '1/2-1/2' ? 0.5 : (g.result === '1-0') === (g.playerColor === 'w') ? 1 : 0
    out.push(updateRating(out[out.length - 1], g.botRating, score))
  }
  return out
}
