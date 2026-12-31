import { Chess } from 'chess.js'
import { CLOSE_ENOUGH, winChance, type Evaluation } from '@shared/review'
import { api } from './api'

export { CLOSE_ENOUGH }

/** Winning chances given up by a move, from 0 to 100, by asking Stockfish about the position after it. */
export const lossOf = async (fen: string, uci: string, before: Evaluation): Promise<number> => (await outcomeOf(fen, uci, before)).loss
/** The same, and whether the move forces checkmate. */
export async function outcomeOf(fen: string, uci: string, before: Evaluation): Promise<{ loss: number; mates: boolean }> {
  const g = new Chess(fen)
  const white = g.turn() === 'w'
  g.move(uci)
  if (g.isCheckmate()) return { loss: 0, mates: true }
  const after = g.isGameOver() ? null : await api('engine:hint', g.fen())
  const swing = winChance(before) - (after ? winChance(after) : 50)
  return { loss: Math.max(0, white ? swing : -swing), mates: after?.mate !== undefined && (white ? after.mate > 0 : after.mate < 0) }
}
