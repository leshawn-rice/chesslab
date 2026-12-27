import { Chess } from 'chess.js'
import type { GameRecord } from './api'

export function toPgn(g: GameRecord): string {
  const game = new Chess(g.startFen)
  const [white, black] = g.playerColor === 'w' ? ['You', g.botName] : [g.botName, 'You']
  const headers = { Event: 'ChessLab game', Site: 'ChessLab', Date: g.createdAt.slice(0, 10).replace(/-/g, '.'), Round: '-', White: white, Black: black, Result: g.result }
  for (const [k, v] of Object.entries(headers)) game.setHeader(k, v)
  for (const m of g.moves) game.move(m)
  return game.pgn()
}
