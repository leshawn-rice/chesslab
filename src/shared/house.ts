// How ChessLab's own bots, the characters, choose a move. The website uses this as well, so a character plays the same there.
import { Chess } from 'chess.js'
import { BOOK_FROM, type HouseBot } from './bots'
import { chooseMove, positionKey } from './engine'
import { bookMove } from './openings'

const START = new Chess().fen()

/** The next move, such as "g1f3", after `moves` in the same form. It comes from the openings first and then from the search, which can take seconds, so call it in a worker. */
export function houseMove(bot: Pick<HouseBot, 'name' | 'rating' | 'openings' | 'level'>, moves: string[], random: () => number = Math.random, startFen = START): string {
  const book = bot.rating >= BOOK_FROM && startFen === START ? bookMove(moves, bot.openings, random, bot.rating) : null
  if (book) return book
  const game = new Chess(startFen)
  const seen = moves.map((m) => { const key = positionKey(game.fen()); game.move(m); return key })
  const uci = chooseMove(game.fen(), bot.level, random, seen)
  if (!uci) throw new Error(`${bot.name} has no legal move.`)
  return uci
}
