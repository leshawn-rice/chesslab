import { useEffect, useState } from 'react'
import { Plus } from 'lucide-react'
import { Link } from 'react-router-dom'
import { BUDGETS, GOALS, MORE, WEEKDAYS, type WeekChange, type WeekGoal, type WeekView } from '@shared/week'
import { api } from '../api'
import { useApp } from '../state'
import { finished, timeLeft, TodayLine, WeekList } from '../components/Week'
import { Parts, Why } from '../components/Rates'
import { Bar, PageHeader, Segmented } from '../components/ui'

const day = (at: string | Date) => new Date(at).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })

/** The training plan for this week. */
export function WeekPage() {
  const { settings } = useApp()
  const [week, setWeek] = useState<WeekView | null>(null)
  const [error, setError] = useState('')
  useEffect(() => { api('week:get').then(setWeek).catch((e) => setError(e.message)) }, [])
  const change = async (c: WeekChange) => { setError(''); try { setWeek(await api('week:change', c)) } catch (e) { setError((e as Error).message) } }
  if (!week) return <div className="page narrow">{error ? <div className="note bad" role="alert">{error}</div> : <p className="faint">Loading…</p>}</div>
  const done = week.items.filter(finished).length, all = done === week.items.length
  const days = 7 - week.rest.length
  const end = new Date(new Date(week.until).getTime() - 3600000)
  return (
    <div className="page narrow">
      <PageHeader title="Your week" back={{ to: '/', label: 'Home' }} sub={`Until ${day(end)}. Everything you do in ChessLab counts, wherever you start it.`} />
      {error && <div className="note bad" role="alert">{error}</div>}
      <section className="card stack" aria-label="What this week is about" data-testid="week-focus">
        <span className="eyebrow">{week.focus.again ? 'Working on it for another week' : 'Working on'}</span>
        <h2>{week.focus.title}</h2>
        <p>{week.focus.why}</p>
        <Why facts={week.focus.facts} />
        {week.changed && <p className="small muted">New results changed this plan on {day(week.changed)}.</p>}
        {week.last && <p className="small muted">Last week you finished {week.last.done} of {week.last.of}.</p>}
        <div className="row wrap">
          {week.goal === 'auto' && week.focus.key !== 'start' && <Link className="small start" to="/stats">See your statistics</Link>}
          {week.focus.key === 'start' && !settings.placement?.includes('"rating"') && <Link className="small start" to="/placement">Find my level first</Link>}
        </div>
      </section>
      <section className="card stack" aria-labelledby="week-list">
        <div className="row wrap"><h2 className="grow" id="week-list">What to do</h2><span className="small faint">{done} of {week.items.length} done{!all && `. ${timeLeft(week.left)}`}</span></div>
        <Bar value={done} max={week.items.length || 1} label="This week’s plan" />
        {!all && <TodayLine week={week} />}
        <WeekList items={week.items} why />
        {all && <><p className="muted">That is everything for this week. A new plan starts on Monday, from your latest results.</p><button className="btn start" onClick={() => void change({ more: true })}><Plus size={16} /> Add {MORE} more minutes</button></>}
      </section>
      <section className="card stack" aria-labelledby="week-set">
        <div><h2 id="week-set">Change the plan</h2><p className="small muted">What you have done this week still counts.</p></div>
        <label className="field">Work on<select value={week.goal} onChange={(e) => void change({ goal: e.target.value as WeekGoal })}>{Object.entries(GOALS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}</select></label>
        <div className="row wrap"><span>Time for each week</span><Segmented label="Time for each week" value={week.minutes} options={BUDGETS} onChange={(n) => void change({ minutes: n })} /></div>
        <fieldset className="stack plain" style={{ gap: 8 }}>
          <legend>Training days</legend>
          <div className="row wrap">{WEEKDAYS.map((name, i) => { const on = !week.rest.includes(i); return (
            <button key={name} className={`btn sm ${on ? 'on' : ''}`} aria-pressed={on} aria-label={name} disabled={on && days === 1} onClick={() => void change({ rest: on ? [...week.rest, i] : week.rest.filter((r) => r !== i) })}>{name.slice(0, 3)}</button>
          ) })}</div>
          <p className="small muted">{days === 7 ? 'Every day' : `${days} ${days === 1 ? 'day' : 'days'} a week`}, about {Math.max(5, Math.round(week.minutes / days / 5) * 5)} minutes each. More days make shorter sessions. Days off do not break your streak, and what you do on them still counts.</p>
        </fieldset>
      </section>
      {week.cycles.length > 1 && (
        <section className="card stack" aria-labelledby="week-past" data-testid="cycles">
          <div><h2 id="week-past">What you worked on</h2><p className="small muted">How often each thing went wrong in up to 50 games before you started on it, and up to 50 since. You started on each one when it was going badly, so expect some improvement even without practice.</p></div>
          {week.cycles.map((c) => (
            <div key={c.from} className="small" data-testid="cycle"><b>{c.title}</b> <span className="muted">from {new Date(c.from).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}, {c.weeks} {c.weeks === 1 ? 'week' : 'weeks'}. Finished {c.done} of {c.of}.</span><br />
              {c.games ? <Parts c={c.games} /> : <span className="muted">There is nothing to compare for this one.</span>}
              {c.differs.length > 0 && <span className="muted" style={{ display: 'block' }}>Something else changed too: {c.differs.join(' ')}</span>}
            </div>
          ))}
        </section>
      )}
    </div>
  )
}
