// Copies of other players. Their games are read apart from the person's own, so they never count as games the person played.
import { randomUUID } from 'node:crypto'
import type { GameRecord } from '@shared/api'
import { FEWEST_FOR_DOUBLE, REACH, type Rival } from '@shared/double'
import { importedNames } from '@shared/insights'
import { sideOf } from '@shared/imports'
import { START_FEN } from '@shared/position'
import type { Site } from '@shared/sites'
import { importGames, type ChessSites } from './chess-sites'
import { Store } from './store'

/** Newest first. More than this says little about how someone opens now. */
const MOST = 2000
/** One download takes the oldest games of its time first, so a busy player needs a few to get to the newest. */
const ROUNDS = 5
type Progress = (done: number, total: number | null) => void

/** The players in some games, most games first. */
export function playersIn(games: GameRecord[]): { name: string; games: number }[] {
  const count = new Map<string, number>()
  for (const g of games) if (g.startFen === START_FEN) for (const n of new Set(importedNames(g))) if (n !== '?') count.set(n, (count.get(n) ?? 0) + 1)
  return [...count].map(([name, n]) => ({ name, games: n })).sort((a, b) => b.games - a.games).slice(0, 12)
}

export function makeRival(name: string, site: Rival['site'], games: GameRecord[], before: Rival[], now: Date): Rival {
  const mine = games.flatMap((g) => { const color = sideOf(g, { general: [name], sites: {} }); return color && g.startFen === START_FEN && g.moves.length > 1 ? [{ g, color }] : [] }).slice(0, MOST)
  if (mine.length < FEWEST_FOR_DOUBLE) throw new Error(`${mine.length ? `There ${mine.length === 1 ? 'is only 1 game' : `are only ${mine.length} games`}` : 'There are no games'} by ${name} in that. A copy needs at least ${FEWEST_FOR_DOUBLE}.${site === 'pgn' ? '' : ' Try looking further back.'}`)
  // As the site or the file writes it.
  const called = importedNames(mine[0].g)[mine[0].color === 'w' ? 0 : 1]
  return {
    id: before.find((r) => r.site === site && r.name.toLowerCase() === called.toLowerCase())?.id ?? `rival:${randomUUID()}`, name: called, site, at: now.toISOString(),
    games: mine.map(({ g, color }) => ({ color, moves: g.moves.slice(0, REACH), result: g.result, at: g.createdAt, rating: (color === 'w' ? g.imported?.whiteRating : g.imported?.blackRating) ?? null }))
  }
}

/** Fetches somebody's public games. Sends their username and nothing else. */
export async function fetchRival(sites: ChessSites, store: Store, site: Site, username: string, days: number, onProgress: Progress, signal: AbortSignal, now = new Date()): Promise<{ rival: Rival; problem?: string }> {
  const apart = new Store(':memory:')
  try {
    let done = 0, problem: string | undefined
    for (let i = 0; i < ROUNDS; i++) {
      const r = await sites.fetch(site, username, days, (n) => onProgress(done + n, null), signal, apart)
      done += r.ids.length
      problem = r.problem
      if (!r.more || !r.ids.length || problem) break
    }
    return { rival: makeRival(username, site, apart.games(), store.rivals(), now), ...(problem ? { problem: signal.aborted ? 'You stopped the download, so this copy knows only the games that came through.' : problem } : {}) }
  } finally { apart.close() }
}

/** Reads games from PGN texts without saving them anywhere. */
export async function readApart(pgns: string[], onProgress: Progress): Promise<GameRecord[]> {
  const apart = new Store(':memory:')
  try { await importGames(apart, pgns, onProgress); return apart.games() } finally { apart.close() }
}
