import { Chess } from 'chess.js'
import type { GameRecord } from './api'
import { paceOf, SITE_NAMES } from './sites'
import { lineThrough, movesTo, readTree } from './tree'

export function toPgn(g: GameRecord): string {
  const game = new Chess(g.startFen)
  const [white, black] = g.botId === 'imported' ? g.botName.split(' vs. ') : g.playerColor === 'w' ? ['You', g.botName] : [g.botName, 'You']
  const headers = { Event: g.imported ? 'Imported game' : 'ChessLab game', Site: g.imported?.url ?? (g.imported && g.imported.site !== 'pgn' ? SITE_NAMES[g.imported.site] : 'ChessLab'), Date: g.createdAt.slice(0, 10).replace(/-/g, '.'), Round: '-', White: white, Black: black, Result: g.result,
    ...(g.imported?.whiteRating ? { WhiteElo: String(g.imported.whiteRating) } : {}), ...(g.imported?.blackRating ? { BlackElo: String(g.imported.blackRating) } : {}) }
  for (const [k, v] of Object.entries(headers)) game.setHeader(k, v.replace(/[\\"]/g, '\\$&'))
  for (const m of g.moves) game.move(m)
  return game.pgn()
}

/** One text per game. A new game starts at a header line that follows anything but another header. */
export function splitPgn(text: string): string[] {
  const games: string[] = []
  let inMoves = true, open = false
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/), isHeader = (l: string | undefined) => /^\[\w+\s+"/.test(l ?? '')
  for (const [i, line] of lines.entries()) {
    // A lone header inside a comment is part of it. Several are a new game after a comment that was never closed.
    const header = isHeader(line) && (!open || isHeader(lines[i + 1]))
    if (header) open = false
    else for (const c of line.replace(/^%.*/, '')) { if (c === '{') open = true; else if (c === '}') open = false; else if (c === ';' && !open) break }
    if (inMoves && header) games.push('')
    if (header) inMoves = false
    else if (line.trim()) inMoves = true
    if (!games.length && line.trim()) games.push('')
    if (games.length) games[games.length - 1] += line + '\n'
  }
  return games
}

export class VariantError extends Error {}

const FIGURES = '♔♕♖♗♘♙♚♛♜♝♞♟'
/** Moves as some books and programs print them, written the usual way. */
export const plainMoves = (pgn: string) => pgn.replace(/[♔-♟]\uFE0E?/g, (c) => 'KQRBNP'[FIGURES.indexOf(c[0]) % 6].replace('P', '')).replace(/\be\.\s?p\./g, '').replace(/½\s*[-–]\s*½/g, '1/2-1/2').replace(/\b([O0])[–—]([O0])(?:[–—]([O0]))?/g, (_, a, b, c) => [a, b, c].filter(Boolean).join('-'))

/** Text from a file, which older programs may not have saved as UTF-8. */
export function readText(bytes: Uint8Array): string {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes) } catch { return new TextDecoder('windows-1252').decode(bytes) }
}

/** When a game was played. A date without a time means the middle of that day, so that it stays the same day everywhere nearby. */
function playedAt(h: Headers): string | null {
  const day = (d: string | undefined) => { const m = /^(\d{4})\.(\d\d)\.(\d\d)$/.exec(d ?? ''); return m && !Number.isNaN(Date.parse(m.slice(1).join('-'))) ? m.slice(1) : null }
  const time = /^\d\d:\d\d:\d\d$/.exec(h.UTCTime ?? '')?.[0]
  const utc = day(h.UTCDate)
  if (utc && time) { const t = Date.parse(`${utc.join('-')}T${time}Z`); if (!Number.isNaN(t)) return new Date(t).toISOString() }
  const [y, m, d] = (day(h.Date) ?? utc ?? []).map(Number)
  return y ? new Date(y, m - 1, d, 12).toISOString() : null
}
type Headers = Record<string, string | null | undefined> & Partial<Record<'White' | 'Black' | 'Result' | 'Date' | 'UTCDate' | 'UTCTime' | 'Site' | 'Link' | 'Variant' | 'TimeControl' | 'Termination' | 'WhiteElo' | 'BlackElo' | 'Event', string>>

/** How a game ended, in the words ChessLab uses for its own games. */
function endingOf(end: Chess, result: string, h: Headers): string {
  if (end.isCheckmate()) return 'Checkmate'
  const said = (h.Termination ?? '').toLowerCase()
  const won = result === '1-0' || result === '0-1'
  const lichess = /lichess\.org/i.test(h.Site ?? '')
  if (won) {
    const loser = (result === '1-0' ? h.Black : h.White) ?? 'The other side'
    if (/time/.test(said)) return 'Out of time'
    if (/abandon/.test(said)) return `${loser} left the game`
    if (/rules/.test(said)) return 'Decided by the site'
    return /resign/.test(said) || (said === 'normal' && lichess) ? `${loser} resigned` : result === '1-0' ? 'White won' : 'Black won'
  }
  if (result !== '1/2-1/2') return 'Not finished'
  if (end.isStalemate() || /stalemate/.test(said)) return 'Stalemate'
  if (/time/.test(said)) return 'Out of time, but the other side could not win'
  if (end.isInsufficientMaterial() || /insufficient/.test(said)) return 'Not enough pieces to mate'
  if (/repetition/.test(said) || end.isThreefoldRepetition()) return 'Threefold repetition'
  if (/50/.test(said) || end.isDrawByFiftyMoves()) return 'Fifty moves without progress'
  // Without a word about it, how it was drawn would be a guess.
  return /agree/.test(said) || (said === 'normal' && lichess) ? 'Draw agreed' : 'Draw'
}

export function fromPgn(pgn: string, { id, stamp }: { id: string; stamp: string }): GameRecord {
  let game = new Chess()
  const h: Headers = Object.fromEntries([...pgn.matchAll(/^[ \t]*\[(\w+)[ \t]+"((?:[^"\\\r\n]|\\.)*)"[ \t]*\]/gm)].map((m) => [m[1], m[2].replace(/\\(.)/g, '$1')]))
  if (h.Variant && !/^(standard|from position|chess)$/i.test(h.Variant)) throw new VariantError(`${h.Variant} games cannot be imported.`)
  const plain = plainMoves(pgn)
  try { try { game.loadPgn(pgn) } catch (e) { if (plain === pgn) throw e; game.loadPgn(plain) } } catch {
    // A second, more forgiving reader, which copes with odd comments and broken variations.
    try {
      const tree = readTree(plain)
      game = new Chess(tree.nodes[0].fen)
      for (const m of movesTo(tree, lineThrough(tree, 0).at(-1)!)) game.move(m)
    } catch {
      throw new Error(`ChessLab could not read ${h.White ? `the game ${h.White} vs. ${h.Black ?? '?'}` : 'that game'}. It may use a chess variant or have an illegal move.`)
    }
  }
  const history = game.history({ verbose: true })
  if (!history.length) throw new Error(h.White ? `The game ${h.White} vs. ${h.Black ?? '?'} has no moves in it.` : 'There is a game with no moves in it.')
  const result = (['1-0', '0-1', '1/2-1/2'] as const).find((x) => x === h.Result?.replace(/½\s*[-–]\s*½/, '1/2-1/2')) ?? (game.isCheckmate() ? (game.turn() === 'w' ? '0-1' : '1-0') : '*')
  const from = `${h.Site ?? ''} ${h.Link ?? ''}`.toLowerCase()
  const site = from.includes('chess.com') ? 'chesscom' : from.includes('lichess.org') ? 'lichess' : 'pgn'
  const url = [h.Link, h.Site].find((u) => /^https:\/\/(www\.chess\.com|lichess\.org)\/\S+$/.test(u ?? ''))
  const control = /^(\d+)(?:\+(\d+))?$/.exec(h.TimeControl ?? '')
  const rating = (r: string | undefined) => (/^\d{2,4}\??$/.test(r ?? '') ? parseInt(r!) : null)
  const pace = paceOf(h.TimeControl, site)
  // Names are joined by " vs. " in the title, so that has to be the only one.
  const [white, black] = [h.White, h.Black].map((n) => (n ?? '').trim().slice(0, 80).replace(/\s+vs\.\s+/g, ' vs ').trim() || '?')
  return {
    id, createdAt: playedAt(h) ?? stamp, updatedAt: stamp, botId: 'imported', botName: `${white} vs. ${black}`, botRating: null, playerColor: 'w',
    startFen: history[0].before, moves: history.map((m) => m.lan), result, ending: endingOf(game, result, h),
    clock: control && Number(control[1]) > 0 ? { minutes: Number(control[1]) / 60, increment: Number(control[2] ?? 0) } : null, timeLeft: null, assisted: true, evals: null,
    imported: { site, whiteRating: rating(h.WhiteElo), blackRating: rating(h.BlackElo), ...(url ? { url } : {}), ...(pace ? { pace } : {}), ...(/casual|unrated/i.test(h.Event ?? '') ? { rated: false } : {}) }
  }
}
