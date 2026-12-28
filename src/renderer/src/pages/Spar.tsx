import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { sparRival, subjectOf, type SparReport, type SparView } from '@shared/spar'
import { api } from '../api'
import { useDrill } from '../drill'
import { useApp } from '../state'
import { Board } from '../components/Board'
import { useArrows } from '../components/useArrows'
import { Back, Badge, Bar, Empty } from '../components/ui'

/** Play against what goes wrong most: from a position of one's own, against a bot near one's level. */
export function Spar() {
  const [params] = useSearchParams()
  const game = params.get('game')
  return game ? <Result key={game} id={game} /> : <Setup />
}

function Setup() {
  const { bots } = useApp()
  const { start, myRating } = useDrill()
  const [params, setParams] = useSearchParams()
  const key = params.get('key') ?? undefined
  const [view, setView] = useState<SparView | null>(null)
  const [skip, setSkip] = useState<string[]>([])
  const [error, setError] = useState('')
  const [starting, setStarting] = useState(false)
  const picks = useRef<HTMLDivElement>(null)
  const keys = useArrows(picks)
  useEffect(() => {
    let here = true
    setError('')
    api('practice:spar', { key, skip }).then((v) => { if (here) setView(v) }).catch((e) => { if (here) setError(e.message) })
    return () => { here = false }
  }, [key, skip])

  if (!view) return <div className="page"><Back to="/practice" label="Practice" />{error ? <div className="note bad" role="alert">{error}</div> : <p className="faint">Loading…</p>}</div>
  const s = view.start
  const subject = subjectOf(view.key)!
  const rival = sparRival(bots, myRating + view.step, view.key)
  const go = () => {
    setStarting(true)
    start({ startFen: s.startFen, moves: s.moves, color: s.color, bot: rival.bot, rating: rival.rating, drill: { id: s.id, title: s.title, goal: 'play', area: s.area, brief: s.brief, plan: s.plan } })
      .catch((e) => { setError((e as Error).message); setStarting(false) })
  }
  return (
    <div className="table">
      <div><Board fen={s.fen} orientation={s.color === 'w' ? 'white' : 'black'} lastMove={s.moves.at(-1)} /></div>
      <aside className="side panel">
        <div className="panel-head"><div><Back to="/practice" label="Practice" /><h1>Sparring</h1></div></div>
        {error && <div className="note bad" role="alert">{error}</div>}
        <div className="panel-foot" style={{ borderTop: 0, borderBottom: '1px solid var(--border)' }}>
          <h2 className="h3">{subject.title}</h2>
          {view.first?.key === view.key && <p>{view.first.text}</p>}
          <p className="muted">{subject.about}</p>
          <p data-testid="spar-from">{s.brief}{!s.from && ' None of your analyzed games has a fitting position yet.'} You play {s.color === 'w' ? 'White' : 'Black'}.</p>
          <div className="row" data-testid="spar-rival">
            <Badge size="sm" bot={rival.bot} />
            <span className="grow small"><b>{rival.bot.name}</b>{rival.rating && <span className="muted"> about {rival.rating}</span>}<br /><span className="muted">{rival.bot.blurb}</span></span>
          </div>
          {rival.fits && <p className="small muted">In test games, {rival.bot.name} brought this up more often than the usual bot for this level.</p>}
          {view.step !== 0 && <p className="small muted">Your sparring results call for an opponent about {Math.abs(view.step)} points {view.step > 0 ? 'above' : 'below'} your rating.</p>}
          <button className="btn primary block" disabled={starting} onClick={go}>Start sparring</button>
          <button className="btn block" onClick={() => setSkip([...skip, s.id].slice(-200))}>Another position</button>
        </div>
        <div ref={picks} {...keys} className="picks" role="group" aria-label="What to work on">
          {view.subjects.map((x) => (
            <button key={x.key} className="lesson-row" aria-pressed={x.key === view.key} onClick={() => { setSkip([]); setParams({ key: x.key }) }}>
              <span className="grow"><b>{x.title}</b><br /><span className="small faint">{x.about}</span></span>
              {x.key === view.first?.key && <span className="tag gold">Work on this first</span>}
            </button>
          ))}
        </div>
      </aside>
    </div>
  )
}

function Result({ id }: { id: string }) {
  const { games, reloadGames } = useApp()
  const game = games.find((g) => g.id === id)
  const [report, setReport] = useState<SparReport | null>(null)
  const [progress, setProgress] = useState<[number, number]>([0, 1])
  const [error, setError] = useState('')
  const over = !!game && game.result !== '*'
  useEffect(() => {
    if (!over) return
    let here = true
    const off = window.chesslab.onReviewProgress((g, done, total) => { if (g === id && here) setProgress([done, total]) })
    api('engine:review', id).then(() => api('practice:sparred', id)).then((r) => {
      if (!here) return
      if (r) setReport(r)
      else setError('This was not a sparring game.')
      void reloadGames()
    }).catch((e) => { if (here) setError((e as Error).message) })
    return () => { here = false; off() }
  }, [id, over, reloadGames])

  if (!over) return <div className="page"><Empty title={game ? 'This game is not over yet' : 'That game does not exist'}><Link className="btn" to={game ? `/game/${id}` : '/practice/spar'}>{game ? 'Back to the game' : 'Sparring'}</Link></Empty></div>
  return (
    <div className="page">
      <div><Back to="/practice/spar" label="Sparring" /><h1>How you did</h1></div>
      {error && <div className="note bad" role="alert">{error}</div>}
      {!report && !error && <div className="card stack" role="status"><p className="muted">Stockfish is checking your game.</p><Bar value={progress[0]} max={progress[1]} label="Game check progress" /></div>}
      {report && (
        <section className="card stack" data-testid="spar-report">
          <h2>{report.title}</h2>
          <div className={`note ${report.good ? 'good' : 'info'}`} role="status">{report.text}</div>
          {report.again.length > 0 && <ul>{report.again.map((m) => <li key={m.number + m.san}><b className="num">{m.number} {m.san}</b> {m.what}</li>)}</ul>}
          {report.other && <p className="muted">Your costliest mistake of another kind was <b className="num">{report.other.number} {report.other.san}</b>. {report.other.what}</p>}
          <div className="row wrap">
            <Link className="btn primary" to={`/practice/spar?key=${encodeURIComponent(report.key)}`}>Spar again</Link>
            <Link className="btn" to={`/review/${id}`}>Review this game</Link>
          </div>
        </section>
      )}
    </div>
  )
}
