import { useEffect, useState } from 'react'
import { Award, Check, Circle } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { Achievement, Goals } from '@shared/goals'
import { api } from '../api'
import { useApp } from '../state'
import { Bar } from './ui'

const AHEAD = 3

function Item({ a }: { a: Achievement }) {
  const earned = a.done === a.target
  return (
    <li className={`award ${earned ? 'earned' : ''}`}>
      <span className="medal" aria-hidden><Award size={18} /></span>
      <div className="grow">
        <b>{a.name}</b>{earned && <span className="sr"> (earned)</span>}
        <p className="small muted">{a.how}</p>
        {!earned && a.target > 1 && <div className="row" style={{ gap: 10, marginTop: 6 }}><div className="grow"><Bar value={a.done} max={a.target} label={`${a.name} progress`} /></div><span className="small faint num">{a.done} of {a.target}</span></div>}
      </div>
    </li>
  )
}

/** Today's goals and what has been earned so far. It only ever shows on Home, and never interrupts. */
export function GoalCards() {
  const { courses, games, progress } = useApp()
  const [goals, setGoals] = useState<Goals | null>(null)
  const [all, setAll] = useState(false)
  useEffect(() => {
    const facts = courses.filter((c) => c.kind === 'interactive').map((c) => ({ done: c.lessons.filter((l) => progress.lessons[l.id]?.done).length, of: c.lessons.length }))
    // Home works without the goals, so a failure is only logged.
    api('goals:get', facts).then(setGoals).catch(console.error)
  }, [courses, games, progress])
  if (!goals) return null
  const earned = goals.achievements.filter((a) => a.done === a.target)
  const ahead = goals.achievements.filter((a) => a.done < a.target)
  const shown = all ? goals.achievements : [...ahead.slice(0, AHEAD), ...earned.slice(0, Math.max(0, AHEAD - ahead.length))]
  return (
    <div className="goals">
      <section className="card stack" aria-labelledby="goals-today">
        <div className="row"><h2 className="grow" id="goals-today">Today</h2>{goals.streak > 1 && <span className="tag gold">{goals.streak} days in a row</span>}</div>
        <ul className="goal-list">
          {goals.today.map((g) => {
            const done = g.done === g.target
            return (
              <li key={g.id} className={done ? 'done' : ''}>
                <Link to={g.to}>
                  {done ? <Check size={18} aria-hidden /> : <Circle size={18} aria-hidden />}
                  <span className="grow">{g.name}{done && <span className="sr"> (done)</span>}</span>
                  {!done && g.target > 1 && <span className="small faint num">{g.done} of {g.target}</span>}
                </Link>
              </li>
            )
          })}
        </ul>
        <div className="week push" role="img" aria-label={`Active on ${goals.week.filter((d) => d.active).length} of the last 7 days`}>
          {goals.week.map((d) => <span key={d.day} className={d.active ? 'on' : ''}><i />{d.day.slice(0, 2)}</span>)}
        </div>
      </section>
      <section className="card stack" aria-labelledby="achievements">
        <div className="row"><h2 className="grow" id="achievements">Achievements</h2><span className="small faint num">{earned.length} earned</span></div>
        <ul className="awards">{shown.map((a) => <Item key={a.id} a={a} />)}</ul>
        <button className="btn sm quiet start push" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show fewer' : 'Show all'}</button>
      </section>
    </div>
  )
}
