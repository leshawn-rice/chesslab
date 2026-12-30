// A finished game against one of ChessLab's bots, as the app and the website send it. The website and the server use this file as well, so it
// needs nothing from the rest of the app but types.
import type { Ending } from './ending'
import type { Pace, Site } from './sites'

/** Raise this when a field is added or changed. */
export const GAME_FORMAT = 1
/** What the server takes: games in one request, and half-moves in one game. */
export const MOST_GAMES = 20, MOST_MOVES = 600

export interface SharedGame {
  v: number
  /** Where it was played: in this app or on the website. */
  source: 'app' | 'site'
  /** The version of ChessLab, which says how its bots play. */
  app: string
  bot: string
  /** The level that was picked, or the bot's own. */
  botRating: number | null
  /** The person's side. */
  color: 'w' | 'b'
  moves: string[]
  result: string
  ending: Ending | null
  clock: { minutes: number; increment: number } | null
  /** The person's rating in ChessLab before the game, to the nearest 100. */
  rating: number | null
  /** A rating on a chess site, to the nearest 100, if they linked one. */
  site: { name: Site; pace: Pace; rating: number } | null
}
