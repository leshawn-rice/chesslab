import type { GameRecord } from './api'
import { Chess } from 'chess.js'
import { endingWord, type Ending } from './ending'
import { openingAt } from './opening-names'

const USUAL_START = new Chess().fen()

export type Outcome = 'won' | 'lost' | 'draw' | 'open' | 'other'
export function outcomeOf(g: GameRecord): Outcome {
  if (g.result === '1/2-1/2') return 'draw'
  // Whose side the person had in an imported game is not always known.
  if (g.botId === 'imported' && (!g.side || g.result === '*')) return 'other'
  if (g.result === '*') return 'open'
  return (g.result === '1-0') === (g.playerColor === 'w') ? 'won' : 'lost'
}

export interface GameQuery { text: string; result: 'all' | Exclude<Outcome, 'other'>; kind: 'all' | 'bots' | 'coach' | 'practice' | 'imported' | 'chesscom' | 'lichess'; ending: 'all' | Ending; sort: 'newest' | 'oldest' | 'longest' | 'strongest' }
export const NO_FILTER: GameQuery = { text: '', result: 'all', kind: 'all', ending: 'all', sort: 'newest' }
export const isFiltered = (q: GameQuery) => !!q.text.trim() || q.result !== 'all' || q.kind !== 'all' || q.ending !== 'all'

const kindOf = (g: GameRecord): GameQuery['kind'] => (g.botId === 'imported' ? 'imported' : g.botId === 'coach' ? 'coach' : g.drill ? 'practice' : 'bots')
/** What the search looks through, in lower case. */
export const searchable = (g: GameRecord) => [g.botName, g.drill?.title ?? (g.startFen === USUAL_START ? openingAt(g.moves)?.name : null) ?? 'Other opening', g.ending, endingWord(g) ?? '', new Date(g.createdAt).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })].join(' ').toLowerCase()

/** Every word has to appear somewhere. `words` holds searchable(g) for each game. */
export function findGames(games: GameRecord[], words: Map<string, string>, q: GameQuery): GameRecord[] {
  const wanted = q.text.toLowerCase().split(/\s+/).filter(Boolean)
  const found = games.filter((g) => (q.result === 'all' || outcomeOf(g) === q.result) && (q.kind === 'all' || kindOf(g) === q.kind || g.imported?.site === q.kind) && (q.ending === 'all' || endingWord(g) === q.ending) && wanted.every((w) => words.get(g.id)?.includes(w)))
  const newest = (a: GameRecord, b: GameRecord) => b.createdAt.localeCompare(a.createdAt)
  if (q.sort === 'oldest') return found.sort((a, b) => newest(b, a))
  if (q.sort === 'longest') return found.sort((a, b) => b.moves.length - a.moves.length || newest(a, b))
  if (q.sort === 'strongest') return found.sort((a, b) => (b.botRating ?? -1) - (a.botRating ?? -1) || newest(a, b))
  return found.sort(newest)
}
