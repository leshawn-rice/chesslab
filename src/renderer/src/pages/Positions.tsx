import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { reachedGoal } from '@shared/insights'
import { setUp, type PracticePosition } from '@shared/practice'
import { api } from '../api'
import { botNear, useDrill } from '../drill'
import { useApp } from '../state'
import { Board } from '../components/Board'

const KINDS = { endgame: 'Endgames', middlegame: 'Middlegames' } as const
const GOALS = { win: 'Win it', draw: 'Hold the draw', play: 'Play it out' }
const STEPS = [['Easier', -250], ['My level', 0], ['Harder', 250]] as const

export function Positions() {
  const { bots, games } = useApp()
  const { startPosition, myRating } = useDrill()
  const [params, setParams] = useSearchParams()
  const kind = params.get('kind') === 'middlegame' ? 'middlegame' : 'endgame'
  const [all, setAll] = useState<PracticePosition[]>([])
  const [id, setId] = useState('')
  const [step, setStep] = useState(0)
  const [error, setError] = useState('')
  useEffect(() => { api('practice:content').then((c) => setAll(c.positions)).catch((e) => setError(e.message)) }, [])

  const list = all.filter((p) => p.kind === kind).sort((a, b) => a.level - b.level)
  const status = (p: PracticePosition) => {
    const played = games.filter((g) => g.drill?.id === p.id && g.result !== '*')
    if (p.goal === 'play') return played.length ? 'Played' : ''
    return played.some((g) => !g.assisted && reachedGoal(g)) ? 'Done' : played.length ? 'Try again' : ''
  }
  // Start at the first one not done yet.
  const pos = list.find((p) => p.id === id) ?? list.find((p) => !['Done', 'Played'].includes(status(p))) ?? list[0]
  const rival = botNear(bots, myRating + step)
  return (
    <div className="table">
      <div>{pos && <Board fen={setUp(pos).fen} orientation={pos.side} />}</div>
      <div className="side">
        <div><Link to="/practice" className="small">Practice</Link><h2>Play out a position</h2></div>
        <div className="seg">{(Object.keys(KINDS) as (keyof typeof KINDS)[]).map((k) => <button key={k} className={`btn sm ${k === kind ? 'on' : ''}`} aria-pressed={k === kind} onClick={() => setParams({ kind: k })}>{KINDS[k]}</button>)}</div>
        {error && <div className="note bad">{error}</div>}
        {pos && (
          <div className="card stack">
            <h3>{pos.title}</h3>
            <p>{pos.brief}</p>
            <p className="small muted">You play {pos.side === 'white' ? 'White' : 'Black'}. {kind === 'endgame' ? 'Stockfish defends as well as it can.' : `Your opponent is ${rival.bot.name}${rival.rating ? `, about ${rival.rating}` : ''}.`}</p>
            {kind === 'middlegame' && <div className="seg">{STEPS.map(([label, s]) => <button key={label} className={`btn sm ${s === step ? 'on' : ''}`} aria-pressed={s === step} onClick={() => setStep(s)}>{label}</button>)}</div>}
            <button className="btn primary" style={{ alignSelf: 'start' }} onClick={() => startPosition(pos, step).catch((e) => setError(e.message))}>{GOALS[pos.goal]}</button>
          </div>
        )}
        <div className="card" style={{ padding: 0 }}>
          {list.map((p) => (
            <button key={p.id} className="btn quiet option" aria-pressed={p === pos} style={p === pos ? { background: 'var(--accent-soft)' } : undefined} onClick={() => setId(p.id)}>
              <span className="grow">{p.title}<br /><span className="small faint">{GOALS[p.goal]}, from about {p.level}</span></span>
              {status(p) && <span className={`tag ${status(p) === 'Try again' ? 'warn' : 'good'}`}>{status(p)}</span>}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
