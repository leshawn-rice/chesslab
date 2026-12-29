import { useEffect, useMemo, useState } from 'react'
import { Download, FileText, Trash2, Upload } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { GameRecord } from '@shared/api'
import { endingWord } from '@shared/ending'
import { findGames, isFiltered, NO_FILTER, searchable, type GameQuery } from '@shared/find-games'
import { myGameRating } from '@shared/game-rating'
import { SITE_NAMES } from '@shared/sites'
import { api } from '../api'
import { useApp } from '../state'
import { GameFilter } from '../components/GameFilter'
import { openingOf } from '../components/OpeningLine'
import { Badge, Empty, PageHeader } from '../components/ui'

export function outcome(g: GameRecord): [string, string] {
  if (g.botId === 'imported' && (g.result === '*' || !g.side)) return [g.result === '*' ? 'Imported' : g.result.replaceAll('1/2', '½'), '']
  if (g.result === '*') return ['In progress', '']
  if (g.result === '1/2-1/2') return ['Draw', '']
  return (g.result === '1-0') === (g.playerColor === 'w') ? ['Won', 'good'] : ['Lost', 'bad']
}

const PAGE = 50

export function Games() {
  const { bots, games, settings, reloadGames } = useApp()
  const [message, setMessage] = useState<{ kind: string; text: string } | null>(null)
  const [removing, setRemoving] = useState('')
  const [query, setQuery] = useState<GameQuery>(NO_FILTER)
  const [limit, setLimit] = useState(PAGE)
  const [unreadable, setUnreadable] = useState(0)
  useEffect(() => { void api('games:unreadable').then(setUnreadable).catch(() => {}) }, [games])
  const words = useMemo(() => new Map(games.map((g) => [g.id, searchable(g)])), [games])
  const found = useMemo(() => findGames(games, words, query), [games, words, query])
  const run = async (fn: () => Promise<void>) => { setMessage(null); try { await fn() } catch (e) { setMessage({ kind: 'bad', text: (e as Error).message }) } }
  return (
    <div className="page">
      <PageHeader title="My games" section="games" sub="Your finished games are saved here, ready to review.">
        <Link className="btn" to="/games/import"><Upload size={17} /> Import games</Link>
      </PageHeader>
      {message && <div className={`note ${message.kind}`} role="status">{message.text}</div>}
      {unreadable > 0 && <div className="note bad" role="status">{unreadable === 1 ? 'One game could not be read, because its record is damaged. It is not shown here, but it was not deleted.' : `${unreadable} games could not be read, because their records are damaged. They are not shown here, but they were not deleted.`}</div>}
      {games.length === 0 && <Empty title="No games yet"><p>Play a bot at your level, or import a game from Lichess or Chess.com.</p><Link className="btn primary" to="/play">Play your first game</Link></Empty>}
      {games.length > 0 && <GameFilter query={query} onChange={(q) => { setQuery(q); setLimit(PAGE) }} />}
      {isFiltered(query) && found.length > 0 && <p className="small muted" role="status">{found.length} of {games.length} games</p>}
      {games.length > 0 && found.length === 0 && <Empty title="No games match"><p>Try another word or a wider choice.</p><button className="btn" onClick={() => setQuery({ ...NO_FILTER, sort: query.sort })}>Clear the filters</button></Empty>}
      {found.length > 0 && <div className="card flush">
        {found.slice(0, limit).map((g) => {
          const [label, cls] = outcome(g)
          const like = myGameRating(g, games, settings.placement)
          const playing = g.result === '*' && g.botId !== 'imported'
          return (
            <div key={g.id} className="lesson-row" data-testid="game-row">
              {g.botId === 'imported' ? <span className="badge sm blue" aria-hidden><FileText size={18} /></span> : <Badge size="sm" bot={bots.find((b) => b.id === g.botId) ?? { kind: 'uci' }} />}
              <span className="grow" id={`game-${g.id}`}><b>{g.botName}</b> <span className="muted small">{g.botRating ?? ''}{g.imported && [SITE_NAMES[g.imported.site], g.imported.pace].filter(Boolean).join(', ')}</span><br />
                <span className="small muted">{new Date(g.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} · {Math.ceil(g.moves.length / 2)} {g.moves.length > 2 || !g.moves.length ? 'moves' : 'move'} · {g.drill?.title ?? openingOf(g.startFen, g.moves)?.name ?? 'Other opening'}{like !== null && <span title="An estimate from the review of this game"> · Played like about {like}</span>}</span></span>
              {removing !== g.id && endingWord(g) && <span className="small muted" data-testid="ending">{endingWord(g)}</span>}
              {removing !== g.id && <span className={`tag ${cls}`} style={{ minWidth: 82, justifyContent: 'center' }}>{label}</span>}
              {removing === g.id
                ? <><button className="btn sm danger" aria-describedby={`game-${g.id}`} onClick={() => run(async () => { await api('games:delete', g.id); await reloadGames() })}>Yes, delete</button>{g.result !== '*' && !g.assisted && !g.drill && g.botId !== 'coach' && g.botRating != null && <span className="small muted">Your rating will be worked out again without it.</span>}<button className="btn sm quiet" onClick={() => setRemoving('')}>Keep</button></>
                : <>
                    {playing ? <Link className="btn sm" to={`/game/${g.id}`} aria-describedby={`game-${g.id}`}>Resume</Link> : g.moves.length > 0 && <Link className="btn sm" to={`/review/${g.id}`} aria-describedby={`game-${g.id}`}>Review</Link>}
                    {g.moves.length > 0 && <button className="btn sm quiet icon" aria-label="Export" aria-describedby={`game-${g.id}`} title="Export as PGN" onClick={() => run(async () => { const f = await api('games:export', g.id); if (f) setMessage({ kind: 'good', text: `Saved ${f}.` }) })}><Download size={17} /></button>}
                    <button className="btn sm quiet icon" aria-label="Delete" aria-describedby={`game-${g.id}`} title="Delete" onClick={() => setRemoving(g.id)}><Trash2 size={17} /></button>
                  </>}
            </div>
          )
        })}
      </div>}
      {found.length > limit && <button className="btn start" onClick={() => setLimit(limit + PAGE)}>Show more</button>}
    </div>
  )
}
