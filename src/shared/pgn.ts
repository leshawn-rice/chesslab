import { Chess } from 'chess.js'
import type { GameRecord } from './api'

export function toPgn(g: GameRecord): string {
  const game = new Chess(g.startFen)
  const [white, black] = g.botId === 'imported' ? g.botName.split(' vs. ') : g.playerColor === 'w' ? ['You', g.botName] : [g.botName, 'You']
  const headers = { Event: 'ChessLab game', Site: 'ChessLab', Date: g.createdAt.slice(0, 10).replace(/-/g, '.'), Round: '-', White: white, Black: black, Result: g.result }
  for (const [k, v] of Object.entries(headers)) game.setHeader(k, v)
  for (const m of g.moves) game.move(m)
  return game.pgn()
}

/** One text per game. A new game starts at a header line that follows anything but another header. */
export function splitPgn(text: string): string[] {
  const games: string[] = []
  let inMoves = true
  for (const line of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const header = /^\[\w+\s+"/.test(line)
    if (inMoves && header) games.push('')
    if (header) inMoves = false
    else if (line.trim()) inMoves = true
    if (!games.length && line.trim()) games.push('')
    if (games.length) games[games.length - 1] += line + '\n'
  }
  return games
}

export function fromPgn(pgn: string, { id, stamp }: { id: string; stamp: string }): GameRecord {
  const game = new Chess()
  let h: Record<string, string | null> = {}
  try {
    game.loadPgn(pgn)
    h = game.getHeaders()
  } catch {
    const who = /\[White\s+"([^"]*)"/.exec(pgn)?.[1]
    throw new Error(`ChessLab could not read ${who ? `the game with ${who} as White` : 'that file'}. It may use a chess variant or have an illegal move.`)
  }
  const history = game.history({ verbose: true })
  if (!history.length) throw new Error('That file has a game with no moves in it.')
  return {
    id, createdAt: stamp, updatedAt: stamp, botId: 'imported', botName: `${h.White ?? '?'} vs. ${h.Black ?? '?'}`, botRating: null, playerColor: 'w',
    startFen: history[0].before, moves: history.map((m) => m.lan), result: (['1-0', '0-1', '1/2-1/2'] as const).find((x) => x === h.Result) ?? '*',
    ending: 'Imported game', clock: null, timeLeft: null, assisted: true, evals: null
  }
}
