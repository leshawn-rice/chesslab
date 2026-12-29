import type { Evaluation } from './review'

/** Moves the player has to make before offering a draw again. */
export const OFFER_AGAIN = 10

/** Whether a bot takes a draw. It does when it is losing, or when nothing is happening late in the game.
 *  An early draw in an equal position is refused, or strong bots would hand out rating points. */
export function takesDraw(e: Pick<Evaluation, 'cp' | 'mate'>, bot: 'w' | 'b', move: number): boolean {
  // No bot agrees to a draw in the first few moves, not even after a bad one.
  if (move < 5) return false
  const mine = bot === 'w' ? 1 : -1
  if (e.mate !== undefined) return e.mate * mine < 0
  const score = e.cp * mine
  return score <= -100 || (move >= 40 && score <= 20)
}
