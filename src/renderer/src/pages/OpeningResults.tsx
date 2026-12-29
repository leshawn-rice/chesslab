import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import type { OpeningResult } from '@shared/results'
import { openingAt } from '@shared/opening-names'
import { readLine, type OpeningCourse } from '@shared/practice'
import { api } from '../api'
import { Empty, PageHeader } from '../components/ui'

const FEW = 5
/** How the person's games went, by opening and color. */
export function OpeningResultsPage() {
  const [data, setData] = useState<{ results: OpeningResult[]; courses: OpeningCourse[] } | null>(null)
  const [error, setError] = useState('')
  useEffect(() => { Promise.all([api('openings:results'), api('practice:content')]).then(([results, c]) => setData({ results, courses: c.openings })).catch((e) => setError(e.message)) }, [])
  const course = useMemo(() => new Map(data?.courses.flatMap((o) => o.lines.map((l) => [`${openingAt(readLine(l.pgn).map((m) => m.uci))?.family} ${o.side[0]}`, o] as const)).reverse()), [data])
  if (!data) return <div className="page">{error ? <div className="note bad" role="alert">{error}</div> : <p className="faint">Loading…</p>}</div>
  return (
    <div className="page">
      <PageHeader title="Results by opening" sub="Every finished game you played from the usual start, against bots and people." back={{ to: '/practice/openings', label: 'Opening trainer' }} />
      {!data.results.length && <Empty title="No games yet"><p>Finish a game or bring in your games from Chess.com or Lichess.</p><Link className="btn primary" to="/play">Play a game</Link></Empty>}
      {(['w', 'b'] as const).map((color) => {
        const list = data.results.filter((r) => r.color === color)
        if (!list.length) return null
        const games = list.reduce((a, r) => a + r.games, 0), points = list.reduce((a, r) => a + r.points, 0)
        return (
          <section key={color} className="section">
            <h2>With {color === 'w' ? 'White' : 'Black'}</h2>
            <p className="muted">{Math.round((points / games) * 100)}% of the points in {games} {games === 1 ? 'game' : 'games'}.</p>
            <div className="stack">
              {list.map((r) => {
                const o = course.get(`${r.name} ${color}`)
                return (
                  <div key={r.name} className="card stack" data-testid="opening-result">
                    <div className="row"><h3 className="grow" id={`${color}-${r.name}`.replaceAll(' ', '-')}>{r.name}</h3>{r.games < FEW ? <span className="small faint">too few games to judge</span> : <b className="num">{Math.round((r.points / r.games) * 100)}%</b>}</div>
                    <div className="wdl" role="img" aria-label={`${r.wins} won, ${r.draws} drawn, ${r.losses} lost`}>{([['win', r.wins], ['draw', r.draws], ['loss', r.losses]] as const).map(([k, n]) => n > 0 && <span key={k} className={k} style={{ flexGrow: n }} />)}</div>
                    <div className="row wrap small muted"><span className="grow">{r.wins} won, {r.draws} drawn, {r.losses} lost{r.chance !== null && `. After ten moves you had ${Math.round(r.chance)}% winning chances on average, in ${r.reviewed} reviewed ${r.reviewed === 1 ? 'game' : 'games'}`}.</span>{o && <Link aria-describedby={`${color}-${r.name}`.replaceAll(' ', '-')} to={`/practice/openings/${encodeURIComponent(o.id)}`}>Practice it</Link>}</div>
                  </div>
                )
              })}
            </div>
          </section>
        )
      })}
    </div>
  )
}
