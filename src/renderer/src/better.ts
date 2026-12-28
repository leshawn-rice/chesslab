import { Chess } from 'chess.js'
import { winChance, type Evaluation } from '@shared/review'
import { api } from './api'

/** A move this close to the best one counts as right. */
export const CLOSE_ENOUGH = 5

/** Winning chances given up by a move, from 0 to 100, by asking Stockfish about the position after it. */
export async function lossOf(fen: string, uci: string, before: Evaluation): Promise<number> {
  const g = new Chess(fen)
  const white = g.turn() === 'w'
  g.move(uci)
  if (g.isCheckmate()) return 0
  const swing = winChance(before) - (g.isGameOver() ? 50 : winChance(await api('engine:hint', g.fen())))
  return Math.max(0, white ? swing : -swing)
}
