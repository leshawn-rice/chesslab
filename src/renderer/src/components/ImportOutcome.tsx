import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import type { GameRecord } from '@shared/api'
import type { ImportResult } from '@shared/imports'
import { importedNames } from '@shared/insights'
import { api } from '../api'
import { useApp } from '../state'
import { openingOf } from './OpeningLine'
import { Segmented } from './ui'
import { WhichPlayer } from './WhichPlayer'

const SHOWN = 20
const count = (n: number, what = 'game') => `${n.toLocaleString('en-US')} ${what}${n === 1 ? '' : 's'}`

function Row({ game: g }: { game: GameRecord }) {
  const { reloadGames } = useApp()
  const [error, setError] = useState('')
  const [white, black] = importedNames(g).map((n, i) => (n === '?' ? (i ? 'Black' : 'White') : n))
  return (
    <li className="lesson-row import-row">
      <span className="grow">
        <span className={g.side === 'w' ? 'me' : ''}>{white}</span> <span className="faint">vs.</span> <span className={g.side === 'b' ? 'me' : ''}>{black}</span>
        <br /><span className="small muted">{g.result === '1/2-1/2' ? '½-½' : g.result === '*' ? 'Unfinished' : g.result} · {new Date(g.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} · {openingOf(g.startFen, g.moves)?.name ?? 'Other opening'}</span>
        {error && <span className="small" role="alert"><br />{error}</span>}
      </span>
      <span className="small faint" aria-hidden>{g.side ? 'You played' : 'Your side?'}</span>
      <Segmented<'w' | 'b' | ''> label={`Your side in ${white} vs. ${black}`} value={g.side ?? ''} onChange={(s) => { if (s) api('games:side', g.id, s).then(reloadGames).catch((e) => setError((e as Error).message)) }} options={[['w', 'White'], ['b', 'Black']]} />
    </li>
  )
}

/** What an import brought in: the games, whose side was whose, and what to do with them next. */
export function ImportOutcome({ result: r, onMore, onUndo, onContinue }: { result: ImportResult; onMore: () => void; onUndo: () => void; onContinue?: () => void }) {
  const { games } = useApp()
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => title.current?.focus(), [])
  const added = r.ids.length, here = r.duplicateIds.length
  const ids = new Set(added ? r.ids : r.duplicateIds)
  const list = games.filter((g) => ids.has(g.id))
  const newest = list[0]
  const rest = r.problem || r.more
  return (
    <section className="card stack" style={{ gap: 14 }} aria-labelledby="import-title">
      <div>
        <h2 id="import-title" ref={title} tabIndex={-1}>{added ? `${count(added)} added` : here ? (here === 1 ? 'You already have this game' : `You already have all ${here} of these games`) : 'No new games'}</h2>
        {!added && !here && !r.failed.length && !r.variants && !r.problem && <p className="muted">There is nothing new in that time. Try looking further back.</p>}
        {added > 0 && here > 0 && <p className="small muted">{count(here)} {here === 1 ? 'was' : 'were'} here already.</p>}
        {r.variants > 0 && <p className="small muted">{count(r.variants)} left out, because ChessLab does not play Chess960 and other variants.</p>}
      </div>
      {rest && <div className={`note ${r.problem ? 'bad' : 'info'}`} role="status">{r.problem ?? 'There are more games to get.'}{onContinue && <div style={{ marginTop: 10 }}><button className="btn sm" onClick={onContinue}>Continue</button></div>}</div>}
      {r.failed.length > 0 && <details className="note"><summary>{count(r.failed.length)} could not be read</summary><ul>{r.failed.slice(0, 20).map((f, i) => <li key={i}>{f}</li>)}</ul></details>}
      <WhichPlayer inside />
      {list.length > 0 && <ul className="import-list">{list.slice(0, SHOWN).map((g) => <Row key={g.id} game={g} />)}</ul>}
      {list.length > SHOWN && <p className="small muted">And {count(list.length - SHOWN, 'more game')}. They are all in My games.</p>}
      <div className="row wrap">
        {newest && <Link className="btn primary" to={`/review/${newest.id}`}>{list.length === 1 ? 'Review with coach' : 'Review the newest with coach'}</Link>}
        {list.length > 0 && <Link className="btn" to="/games">See my games</Link>}
        <button className={`btn ${newest ? '' : 'primary'}`} onClick={onMore}>Import more</button>
        {added > 0 && <button className="btn quiet" onClick={onUndo}>Undo this import</button>}
      </div>
    </section>
  )
}
