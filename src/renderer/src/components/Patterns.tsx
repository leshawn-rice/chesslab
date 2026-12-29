import { useState } from 'react'
import { Link } from 'react-router-dom'
import type { Insights } from '@shared/insights'
import { rateText } from './Rates'
import { GIFTS, type DetailReport, type Gift, type Split } from '@shared/weakness'

const SURE = { low: 'Low confidence', medium: 'Medium confidence', high: 'High confidence' }
const TREND = { better: ['Getting better', 'good'], worse: ['Getting worse', 'bad'], steady: ['No clear change', ''] } as const
const SHOWN = 4

function Splits({ title, rows }: { title: string; rows: Split[] }) {
  if (rows.filter((r) => r.games).length < 2) return null
  return <div><b className="small">{title}</b>{rows.filter((r) => r.games).map((r) => <div key={r.label} className="small muted">{r.label}: {r.examples} in {r.games} {r.games === 1 ? 'game' : 'games'}</div>)}</div>
}

/** One detailed weakness, with a way to practice it. */
export function Pattern({ d }: { d: DetailReport }) {
  return (
    <div className="stack pattern" style={{ gap: 8 }} data-testid="pattern">
      <div className="row wrap"><h3 className="grow">{d.label}</h3>{d.trend && <span className={`tag ${TREND[d.trend][1]}`}>{TREND[d.trend][0]}</span>}<span className="tag">{SURE[d.confidence]}</span></div>
      <p className="small muted">{d.examples} times in {d.games} games.{d.rate.of > 0 && ` ${d.chances ? 'Missed when it was there' : 'In your own moves'}: ${rateText(d.chances ? 'missed' : 'allowed', d.rate)}.`} {d.about}</p>
      <details><summary className="small">By color, time control and phase</summary>
        <div className="row wrap" style={{ gap: 28, alignItems: 'flex-start', marginTop: 8 }}><Splits title="Color" rows={d.color} /><Splits title="Time control" rows={d.pace} /><Splits title="Phase" rows={d.phase} /></div>
      </details>
      <Link className="btn sm start" to={`/practice/session?mode=weak&detail=${d.key}`}>{d.theme ? 'Practice this' : 'Try your own mistakes'}</Link>
    </div>
  )
}

/** Detailed weaknesses, and what the person made of their opponents' mistakes. */
export function Patterns({ insights: { details, gifts }, due }: { insights: Insights; due: number }) {
  const [all, setAll] = useState(false)
  const missed = gifts.all - gifts.taken
  return (
    <>
      {details.length > 0 && (
        <section className="card stack" style={{ gap: 18 }} aria-label="Patterns in your mistakes">
          <div><h2>Patterns in your mistakes</h2><p className="small muted">Only patterns with at least three examples, from up to 100 games. Many mistakes fit no pattern.</p></div>
          {details.slice(0, all ? undefined : SHOWN).map((d) => <Pattern key={d.key} d={d} />)}
          {details.length > SHOWN && <button className="btn sm quiet start" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${details.length}`}</button>}
        </section>
      )}
      {gifts.all > 0 && (
        <section className="card stack" aria-label="Your opponents' mistakes">
          <h2>Your opponents’ mistakes</h2>
          <p className="muted">They gave you {gifts.all} {gifts.all === 1 ? 'chance' : 'chances'} in your recent games, and you used {gifts.taken}.</p>
          {missed > 0 && <div className="accuracy" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
            {(Object.keys(GIFTS) as Gift[]).filter((k) => gifts.missed[k]).map((k) => <div key={k}><span className="small muted">{GIFTS[k].label}</span><div className="value num">{gifts.missed[k]}</div><span className="small faint" style={{ whiteSpace: 'normal' }}>{GIFTS[k].about}</span></div>)}
          </div>}
          {due > 0 && <Link className="btn start" to="/practice/session?mode=gifts">Try the ones you missed</Link>}
        </section>
      )}
    </>
  )
}
