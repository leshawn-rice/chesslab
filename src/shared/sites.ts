// What ChessLab knows about the person's accounts on chess sites. Only public games and ratings are read, and only when they ask.
import type { GameRecord } from './api'

export type Site = 'chesscom' | 'lichess'
export const SITES: Site[] = ['chesscom', 'lichess']
export const SITE_NAMES: Record<Site | 'pgn', string> = { chesscom: 'Chess.com', lichess: 'Lichess', pgn: 'PGN' }
/** Paces, in the order they are listed. Chess.com's daily games are Lichess's correspondence games. */
export const PACES = ['Bullet', 'Blitz', 'Rapid', 'Classical', 'Daily'] as const
export type Pace = (typeof PACES)[number]
export interface SiteRating { pace: Pace; rating: number; best?: number; games?: number; /** The site is not sure of it yet. */ rough?: boolean }
/** Rating over time, oldest first. */
export interface SiteHistory { pace: Pace; points: Array<[date: string, rating: number]> }
export interface SiteAccount {
  site: Site
  username: string
  /** The times between which every game has been fetched, in milliseconds. */
  from: number | null
  through: number | null
  checkedAt: string | null
  ratings: SiteRating[]
  history: SiteHistory[]
}
export const PERIODS: Array<[days: number, label: string]> = [[30, 'Last month'], [90, 'Last 3 months'], [365, 'Last year']]
export const goodUsername = (name: string) => /^[A-Za-z0-9_-]{2,30}$/.test(name)

const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : undefined)
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {})

/** Ratings from Chess.com's player statistics. */
export function chesscomRatings(stats: unknown): SiteRating[] {
  return ([['Bullet', 'chess_bullet'], ['Blitz', 'chess_blitz'], ['Rapid', 'chess_rapid'], ['Daily', 'chess_daily']] as const).flatMap(([pace, key]) => {
    const s = obj(obj(stats)[key])
    const rating = num(obj(s.last).rating)
    const { win, loss, draw } = obj(s.record)
    const best = num(obj(s.best).rating)
    return rating === undefined ? [] : [{ pace, rating, games: (num(win) ?? 0) + (num(loss) ?? 0) + (num(draw) ?? 0), ...(best === undefined ? {} : { best }) }]
  })
}
const LICHESS_PACES = [['Bullet', 'bullet'], ['Blitz', 'blitz'], ['Rapid', 'rapid'], ['Classical', 'classical'], ['Daily', 'correspondence']] as const
/** Ratings from a Lichess profile, for the paces that were played. */
export function lichessRatings(user: unknown): SiteRating[] {
  return LICHESS_PACES.flatMap(([pace, key]) => {
    const p = obj(obj(obj(user).perfs)[key])
    const rating = num(p.rating)
    const games = num(p.games)
    return rating === undefined || !games ? [] : [{ pace, rating, games, ...(p.prov === true ? { rough: true } : {}) }]
  })
}
/** Lichess's rating history. Its months count from zero. */
export function lichessHistory(data: unknown): SiteHistory[] {
  if (!Array.isArray(data)) return []
  return LICHESS_PACES.flatMap(([pace, key]) => {
    const found = data.map(obj).find((d) => String(d.name).toLowerCase() === key)
    const points = (Array.isArray(found?.points) ? found.points : []).flatMap((p: unknown): Array<[string, number]> =>
      Array.isArray(p) && p.length >= 4 && p.every((n) => num(n) !== undefined) ? [[new Date(Date.UTC(p[0], p[1], p[2])).toISOString().slice(0, 10), p[3]]] : [])
    return points.length ? [{ pace, points: points.slice(-400) }] : []
  })
}

/** How a rating moved over the imported games, for a site that has no history to give. Expects games whose side is worked out. */
export function historyFromGames(games: GameRecord[], site: Site): SiteHistory[] {
  const by = new Map<Pace, Array<[string, number]>>()
  for (const g of [...games].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    const i = g.imported
    const mine = g.side === 'w' ? i?.whiteRating : g.side === 'b' ? i?.blackRating : null
    if (i?.site !== site || !i.pace || !mine || i.rated === false) continue
    by.set(i.pace, [...(by.get(i.pace) ?? []), [g.createdAt.slice(0, 10), mine]])
  }
  return PACES.flatMap((pace) => { const points = by.get(pace); return points && points.length > 1 ? [{ pace, points }] : [] })
}

/** The rating that says most about longer games, where thinking counts. */
export function mainRating(a: SiteAccount): SiteRating | null {
  const order: Pace[] = ['Rapid', 'Classical', 'Blitz', 'Daily', 'Bullet']
  return order.map((p) => a.ratings.find((r) => r.pace === p && !r.rough && (r.games ?? 0) >= 5)).find((r) => r) ?? null
}

/** The pace of a PGN time control such as "900+10", as the sites count it: the time for a 40-move game. */
export function paceOf(control: string | undefined, site: Site | 'pgn'): Pace | undefined {
  if (!control) return undefined
  // Lichess writes "14 days per move", and "-" in older files.
  if (/^1\/\d+$/.test(control) || /^\d+ days? per move$/i.test(control) || (control === '-' && site === 'lichess')) return 'Daily'
  const m = /^(\d+)(?:\+(\d+))?$/.exec(control)
  if (!m) return undefined
  const total = Number(m[1]) + 40 * Number(m[2] ?? 0)
  if (total < 180) return 'Bullet'
  if (site === 'lichess') return total < 480 ? 'Blitz' : total < 1500 ? 'Rapid' : 'Classical'
  return total < 600 ? 'Blitz' : 'Rapid'
}
