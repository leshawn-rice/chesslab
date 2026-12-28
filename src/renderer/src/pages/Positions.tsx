import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { reachedGoal } from '@shared/insights'
import { setUp, type PracticePosition } from '@shared/practice'
import { api } from '../api'
import { botNear, useDrill } from '../drill'
import { useApp } from '../state'
import { Board } from '../components/Board'
import { useArrows } from '../components/useArrows'
import { Back, Segmented } from '../components/ui'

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
  const picks = useRef<HTMLDivElement>(null)
  const keys = useArrows(picks)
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
      <aside className="side panel">
        <div className="panel-head">
        <div><Back to="/practice" label="Practice" /><h1>Play out a position</h1></div>
        <Segmented fill label="Kind of position" value={kind} onChange={(k) => setParams({ kind: k })} options={[['endgame', KINDS.endgame], ['middlegame', KINDS.middlegame]]} />
        </div>
        {error && <div className="note bad" role="alert">{error}</div>}
        {pos && (
          <div className="panel-foot" style={{ borderTop: 0, borderBottom: '1px solid var(--border)' }}>
            <h2 className="h3">{pos.title}</h2>
            <p>{pos.brief}</p>
            <p className="small muted">You play {pos.side === 'white' ? 'White' : 'Black'}. {kind === 'endgame' ? 'Stockfish defends as well as it can.' : `Your opponent is ${rival.bot.name}${rival.rating ? `, about ${rival.rating}` : ''}.`}</p>
            {kind === 'middlegame' && <Segmented fill label="Difficulty" value={step} onChange={setStep} options={STEPS.map(([l, s]) => [s, l] as const)} />}
            <button className="btn primary block" onClick={() => startPosition(pos, step).catch((e) => setError(e.message))}>{GOALS[pos.goal]}</button>
          </div>
        )}
        <div ref={picks} {...keys} className="picks" role="group" aria-label="Positions">
          {list.map((p) => (
            <button key={p.id} className="lesson-row" aria-pressed={p === pos} onClick={() => setId(p.id)}>
              <span className="grow"><b>{p.title}</b><br /><span className="small muted">{GOALS[p.goal]}, from about {p.level}</span></span>
              {status(p) && <span className={`tag ${status(p) === 'Try again' ? 'warn' : 'good'}`}>{status(p)}</span>}
            </button>
          ))}
        </div>
      </aside>
    </div>
  )
}
