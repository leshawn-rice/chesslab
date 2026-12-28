import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { COLLECTIONS, PUZZLE_OPENINGS, type Collection, type Library } from '@shared/puzzles'
import { api } from '../api'
import { Bar, PageHeader } from '../components/ui'

const count = (n: number) => `${n.toLocaleString('en-US')} ${n === 1 ? 'puzzle' : 'puzzles'}`

/** Ready-made collections, puzzles by opening, and the person's own collections. */
export function Collections() {
  const [library, setLibrary] = useState<Library | null>(null)
  const [mine, setMine] = useState<Collection[] | null>(null)
  const [asking, setAsking] = useState<string | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    api('puzzles:library').then(setLibrary).catch((e) => setError(e.message))
    api('collections:list').then(setMine).catch((e) => setError(e.message))
  }, [])
  const drop = async (id: string) => {
    try { setMine(await api('collections:change', { do: 'delete', id })); setAsking(null) } catch (e) { setError((e as Error).message) }
  }
  return (
    <div className="page">
      <PageHeader title="Puzzle collections" section="puzzles" back={{ to: '/puzzles', label: 'Puzzles' }} sub={library ? `${count(library.all)}, chosen for good ratings from players and a sure level. You get them near your own rating.` : 'Puzzles for one skill or one opening.'} />
      {error && <div className="note bad" role="alert">{error}</div>}
      {library && <div className="grid">
        {COLLECTIONS.map((c) => {
          const { all, seen } = library.collections[c.id]
          return (
            <div key={c.id} className="card stack" data-testid="collection">
              <h2 className="h3">{c.name}</h2>
              <p className="muted">{c.about}</p>
              <div className="stack" style={{ gap: 6, marginTop: 'auto' }}>
                <span className="small muted">{seen ? `${seen.toLocaleString('en-US')} of ${count(all)} tried` : count(all)}</span>
                {seen > 0 && <Bar value={seen} max={all} label={`${c.name}: tried`} />}
                <Link className="btn start" aria-label={`Start ${c.name}`} to={`/puzzles?${c.choice.long ? 'long=1' : `theme=${c.choice.theme}`}`}>Start</Link>
              </div>
            </div>
          )
        })}
      </div>}
      <section className="section">
        <div className="section-head"><h2>Your collections</h2><span className="small faint">Save any puzzle here once you have solved it</span></div>
        {mine && !mine.length && <p className="muted">You have none yet. After a puzzle, choose “Save to a collection”.</p>}
        {mine && mine.length > 0 && <div className="grid">{mine.map((c) => (
          <div key={c.id} className="card stack" data-testid="own-collection">
            <h3>{c.name}</h3>
            <span className="small muted">{count(c.puzzles.length)}</span>
            {asking === c.id
              ? <div className="stack" style={{ gap: 8 }}><p>Delete this collection? The puzzles themselves stay in ChessLab.</p><div className="row wrap"><button className="btn sm danger" onClick={() => void drop(c.id)}>Delete</button><button className="btn sm" onClick={() => setAsking(null)}>Keep it</button></div></div>
              : <div className="row wrap" style={{ marginTop: 'auto' }}>{c.puzzles.length > 0 && <Link className="btn" aria-label={`Start ${c.name}`} to={`/puzzles?collection=${c.id}`}>Start</Link>}<button className="btn quiet" aria-label={`Delete ${c.name}`} onClick={() => setAsking(c.id)}>Delete</button></div>}
          </div>
        ))}</div>}
      </section>
      {library && <section className="section">
        <div className="section-head"><h2>By opening</h2><span className="small faint">Tactics from the first twenty moves</span></div>
        <div className="row wrap" style={{ gap: 8 }}>
          {Object.entries(PUZZLE_OPENINGS).map(([id, [name]]) => <Link key={id} className="btn sm" to={`/puzzles?opening=${id}`}>{name} <span className="muted num">{library.openings[id].all}</span></Link>)}
        </div>
      </section>}
    </div>
  )
}
