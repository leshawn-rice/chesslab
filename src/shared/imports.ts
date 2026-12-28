// Games played elsewhere: whose they are, and which ones ChessLab already has.
import type { GameRecord, Settings } from './api'
import type { Site, SiteAccount } from './sites'
import { guessName, importedNames } from './insights'

export interface ImportResult {
  /** The new games, newest first. */
  ids: string[]
  /** The games that were here already. */
  duplicateIds: string[]
  /** Why each game that could not be read was left out. */
  failed: string[]
  /** Chess960 and other variants, which ChessLab does not play. */
  variants: number
  /** What stopped a download before the end, if anything did. */
  problem?: string
  /** There are more games to get than one download takes. */
  more?: boolean
}
export const emptyResult = (): ImportResult => ({ ids: [], duplicateIds: [], failed: [], variants: 0 })

export interface Names { general: string[]; sites: Partial<Record<Site, string>> }
/** What the person is called: the names they picked, and their accounts. */
export function namesOf(settings: Settings, accounts: SiteAccount[], games: GameRecord[]): Names {
  const picked = (settings.playerName ?? '').split('\n').filter(Boolean)
  const guess = picked.length || accounts.length ? null : guessName(games)
  return { general: guess ? [guess] : picked, sites: Object.fromEntries(accounts.map((a) => [a.site, a.username])) }
}
/** The side the person had: the one they chose for the game, or the one under their name. Null when neither says. */
export function sideOf(g: GameRecord, names: Names): 'w' | 'b' | null {
  if (g.botId !== 'imported') return g.playerColor
  if (g.imported?.chosen) return g.imported.chosen
  const players = importedNames(g).map((n) => n.toLowerCase())
  const site = g.imported && g.imported.site !== 'pgn' ? names.sites[g.imported.site] : undefined
  for (const name of [...(site ? [site] : []), ...names.general, ...Object.values(names.sites)]) {
    const i = players.indexOf(name.toLowerCase())
    if (i >= 0) return i === 0 ? 'w' : 'b'
  }
  return null
}
/** An imported game with the person's side worked out. Other games stay as they are. */
export function withSide(g: GameRecord, names: Names): GameRecord {
  if (g.botId !== 'imported') return g
  const side = sideOf(g, names)
  return { ...g, side, playerColor: side ?? 'w' }
}
/** The names in games that nobody has claimed yet, most common first. */
export function unclaimedNames(games: GameRecord[]): string[] {
  const count = new Map<string, number>()
  for (const g of games) if (g.botId === 'imported' && !g.side) for (const n of new Set(importedNames(g))) if (n !== '?') count.set(n, (count.get(n) ?? 0) + 1)
  return [...count].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([n]) => n)
}
/** Equal for two copies of one game. Very short games also need the same day, because those can repeat move for move. */
export const sameGame = (g: GameRecord) => [importedNames(g).join('|').toLowerCase(), g.startFen, g.moves.join(''), g.moves.length < 24 ? g.createdAt.slice(0, 10) : ''].join('|')
