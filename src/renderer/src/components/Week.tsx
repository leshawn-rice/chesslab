import { Check, Circle } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import type { WeekView } from '@shared/week'
import { api } from '../api'
import { useApp } from '../state'
import { Bar } from './ui'

type Item = WeekView['items'][number]
export const finished = (i: Item) => i.done >= i.target
export const timeLeft = (n: number) => (n < 1 ? '' : n >= 90 ? `About ${Math.round(n / 30) / 2} hours left` : `About ${Math.max(5, Math.round(n / 5) * 5)} minutes left`)

/** What to do this week. Each line opens the place to do it. */
export function WeekList({ items, why }: { items: Item[]; why?: boolean }) {
  return (
    <ul className="goal-list">
      {items.map((i) => {
        const done = finished(i)
        return (
          <li key={i.id} className={done ? 'done' : ''} data-testid="week-item">
            <Link to={i.to}>
              {done ? <Check size={18} aria-hidden /> : <Circle size={18} aria-hidden />}
              <span className="grow">{i.kind === 'lesson' && 'Lesson: '}{i.title}{done && <span className="sr"> (done)</span>}{why && <span className="small muted" style={{ display: 'block' }}>{i.note ?? i.why}</span>}</span>
              {i.target > 1 && <span className="small faint num">{i.done} of {i.target}</span>}
            </Link>
          </li>
        )
      })}
    </ul>
  )
}

/** What is left for today, or that it is a day off. */
export function TodayLine({ week: { today: t } }: { week: WeekView }) {
  return <p className="small muted" data-testid="today">{t.rest
    ? `Today is a day off.${t.next ? ` The next training day is ${t.next}.` : ''} Anything you do today still counts.`
    : t.left ? `About ${t.left} minutes ${t.left < t.minutes ? 'left ' : ''}for today.`
    : `Today’s part is done.${t.next ? ` The next training day is ${t.next}.` : ''}`}</p>
}

/** The plan in short, for Home. */
export function WeekCard() {
  const { games, progress } = useApp()
  const [week, setWeek] = useState<WeekView | null>(null)
  // Home works without the plan, so a failure is only logged.
  useEffect(() => { api('week:get').then(setWeek).catch(console.error) }, [games, progress])
  if (!week) return null
  const done = week.items.filter(finished).length, open = week.items.filter((i) => !finished(i))
  return (
    <section className="card stack" aria-labelledby="week" data-testid="week">
      <div className="row wrap"><h2 className="grow" id="week">Your week: {week.focus.title}</h2><span className="small faint">{open.length ? timeLeft(week.left) : 'All done'}</span></div>
      <Bar value={done} max={week.items.length || 1} label="This week’s plan" />
      {open.length > 0 && <TodayLine week={week} />}
      {open.length ? <WeekList items={open.slice(0, 3)} /> : <p className="muted">You finished this week’s plan. A new one starts on Monday.</p>}
      <Link className="small start" to="/week">See the plan and why</Link>
    </section>
  )
}
