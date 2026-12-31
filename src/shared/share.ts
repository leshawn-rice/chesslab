// What someone shares with ChessLab's developers, if they turn that on: finished games against the built-in bots, without anything that names
// the player. The fields are in game-format.ts.
import type { GameRecord } from './api'
import { SHARED_BOTS } from './bots'
import { endingWord } from './ending'
import { knownRatings } from './game-rating'
import { CLOCKS, GAME_FORMAT, MOST_MOVES, type SharedGame } from './game-format'
import { START_FEN } from './position'
import type { SiteAccount } from './sites'

/** Where games go, and what holds there. The page about sharing and https://freechesslab.com/privacy have to say the same. With null, the app shows nothing about sharing and sends nothing. */
export interface ShareServer { url: string; /** How long the server keeps a game at most, counted from its arrival: up to 85 days waiting and 270 days in a file. */ months: number }
export const SHARE_SERVER: ShareServer | null = { url: 'https://api.freechesslab.com/v1/games', months: 12 }
/** What the page promises about publishing. */
export const PUBLISHED = 'The games themselves stay private: they are not put online for others to download. Only the totals are published.'
/** Raise this when a promise on the page changes. */
const PROMISES = 1
/** What someone agrees to. When any of it changes, sharing stops until they agree again. */
export const shareTerms = (server: ShareServer) => [GAME_FORMAT, PROMISES, server.url, server.months].join(' ')
/** What has to be typed to turn it on. */
export const SHARE_WORD = 'SHARE'
/** Hours between the end of a game and sending it, so that there is time to look at it and take it out. */
export const SHARE_WAIT = 24
/** Shorter games say little about a bot. In half-moves. */
const FEWEST_MOVES = 20

const namedClock = ({ clock }: GameRecord) => !clock || CLOCKS.some((c) => c.minutes === clock.minutes && c.increment === clock.increment)
/** Only whole games against the built-in bots, played without help. The server takes the same ones, and skips others without a word. */
export const canShare = (g: GameRecord): boolean =>
  SHARED_BOTS.includes(g.botId) && g.result !== '*' && !g.assisted && !g.drill && !g.imported && !g.plan && g.startFen === START_FEN && g.moves.length >= FEWEST_MOVES && g.moves.length <= MOST_MOVES && endingWord(g) !== null && namedClock(g)

const round = (rating: number) => Math.round(rating / 100) * 100
/** Lichess first, because the bots are compared with people there, and then the pace that says most about games like these. */
function siteRating(accounts: SiteAccount[]): SharedGame['site'] {
  for (const name of ['lichess', 'chesscom'] as const) for (const pace of ['Rapid', 'Blitz', 'Classical', 'Bullet', 'Daily'] as const) {
    const r = accounts.find((a) => a.site === name)?.ratings.find((x) => x.pace === pace && !x.rough)
    if (r) return { name, pace, rating: round(r.rating) }
  }
  return null
}

/** Everything that is sent about a game. `games` are the person's games, for the rating they had. */
export function sharedGame(g: GameRecord, { app, games, accounts, placement }: { app: string; games: GameRecord[]; accounts: SiteAccount[]; placement?: string }): SharedGame {
  const mine = knownRatings(g, games, placement)[g.playerColor === 'w' ? 0 : 1]
  return {
    v: GAME_FORMAT, source: 'app', app, bot: g.botId, botRating: g.botRating, color: g.playerColor, moves: [...g.moves], result: g.result, ending: endingWord(g),
    clock: g.clock && { minutes: g.clock.minutes, increment: g.clock.increment }, rating: mine === null ? null : round(mine), site: siteRating(accounts)
  }
}

/** Shown before there is a game of the person's own. */
export const EXAMPLE: SharedGame = {
  v: GAME_FORMAT, source: 'app', app: '0.11.0', bot: 'milo', botRating: 800, color: 'w',
  moves: 'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 d2d3 f8c5 e1g1 d7d6 c2c3 c8g4 h2h3 g4h5 g2g4 h5g6 b2b4 c5b6 a2a4 a7a5'.split(' '),
  result: '1-0', ending: 'Resignation', clock: { minutes: 10, increment: 0 }, rating: 900, site: null
}

export interface ShareWaiting { id: string; bot: string; /** When the game was played. */ at: string; /** When it is sent at the earliest. */ sends: string; /** Exactly what is sent about it. */ text: string }
export interface ShareStatus {
  /** Null when this version cannot share anything. */
  server: { host: string; months: number } | null
  on: boolean
  /** Sharing was on, but what is sent has changed since. */
  asksAgain: boolean
  waiting: ShareWaiting[]
  /** Since it was turned on. */
  sent: number
  problem: string | null
  /** What would be sent about the latest game that qualifies, or a made-up one. */
  example: { text: string; own: boolean }
}
