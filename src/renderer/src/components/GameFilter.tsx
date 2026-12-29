import { Search } from 'lucide-react'
import { ENDINGS } from '@shared/ending'
import type { GameQuery } from '@shared/find-games'

const RESULTS: Array<[GameQuery['result'], string]> = [['all', 'Any result'], ['won', 'Won'], ['lost', 'Lost'], ['draw', 'Draw'], ['open', 'In progress']]
const KINDS: Array<[GameQuery['kind'], string]> = [['all', 'All games'], ['bots', 'Against bots'], ['coach', 'With the coach'], ['practice', 'From a position'], ['imported', 'Imported'], ['chesscom', 'From Chess.com'], ['lichess', 'From Lichess']]
const SORTS: Array<[GameQuery['sort'], string]> = [['newest', 'Newest first'], ['oldest', 'Oldest first'], ['longest', 'Longest first'], ['strongest', 'Strongest opponent']]

export function GameFilter({ query, onChange }: { query: GameQuery; onChange: (q: GameQuery) => void }) {
  const pick = <K extends keyof GameQuery>(key: K, label: string, options: Array<[GameQuery[K], string]>) => (
    <select aria-label={label} value={query[key]} onChange={(e) => onChange({ ...query, [key]: e.target.value })}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
  )
  return (
    <div className="game-filter" role="search">
      <label className="search"><Search size={17} aria-hidden /><input type="search" aria-label="Search games" placeholder="Opponent, opening or date" value={query.text} onChange={(e) => onChange({ ...query, text: e.target.value })} /></label>
      {pick('result', 'Result', RESULTS)}
      {pick('ending', 'Ending', [['all', 'Any ending'], ...ENDINGS.map((e): [GameQuery['ending'], string] => [e, e])])}
      {pick('kind', 'Kind of game', KINDS)}
      {pick('sort', 'Sort', SORTS)}
    </div>
  )
}
