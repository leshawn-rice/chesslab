import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { reachedGoal } from '@shared/insights'
import type { OwnPosition } from '@shared/exercise'
import { setUp, type PracticePosition } from '@shared/practice'
import { START_FEN } from '@shared/position'
import { api } from '../api'
import { botNear, useDrill } from '../drill'
import { useApp } from '../state'
import { Board } from '../components/Board'
import { useArrows } from '../components/useArrows'
import { Back, Segmented } from '../components/ui'

const KINDS = { endgame: 'Endgames', middlegame: 'Middlegames', mine: 'Mine' } as const
const GOALS = { win: 'Win it', draw: 'Hold the draw', play: 'Play it out' }
const STEPS = [['Easier', -250], ['My level', 0], ['Harder', 250]] as const

export function Positions() {
  const { bots, games } = useApp()
  const { startPosition, myRating } = useDrill()
  const [params, setParams] = useSearchParams()
  const kind = (['middlegame', 'mine'] as const).find((k) => k === params.get('kind')) ?? 'endgame'
  const [all, setAll] = useState<PracticePosition[]>([])
  const [own, setOwn] = useState<OwnPosition[] | null>(null)
  const [id, setId] = useState('')
  const [step, setStep] = useState(0)
  const [error, setError] = useState('')
  const picks = useRef<HTMLDivElement>(null)
  const keys = useArrows(picks)
  useEffect(() => { api('practice:content').then((c) => setAll(c.positions)).catch((e) => setError(e.message)); api('notebooks:exercises').then(setOwn).catch((e) => setError(e.message)) }, [])

  const list: Array<PracticePosition | OwnPosition> = kind === 'mine' ? own ?? [] : all.filter((p) => p.kind === kind).sort((a, b) => a.level - b.level)
  const status = (p: PracticePosition) => {
    const played = games.filter((g) => g.drill?.id === p.id && g.result !== '*')
    if (p.goal === 'play') return played.length || ('played' in p && p.played) ? 'Played' : ''
    return played.some((g) => !g.assisted && reachedGoal(g)) ? 'Done' : played.length ? 'Try again' : ''
  }
  // Start at the first one not done yet.
  const pos = list.find((p) => p.id === id) ?? list.find((p) => !['Done', 'Played'].includes(status(p))) ?? list[0]
  const mine = own?.find((p) => p === pos)
  const rival = botNear(bots, myRating + step)
  return (
    <div className="table">
      <div>{pos ? <Board fen={setUp(pos).fen} orientation={pos.side} /> : kind === 'mine' && own && <Board fen={START_FEN} orientation="white" />}</div>
      <aside className="side panel">
        <div className="panel-head">
          <div><Back to="/practice" label="Practice" /><h1>Play out a position</h1></div>
          <Segmented fill label="Kind of position" value={kind} onChange={(k) => setParams({ kind: k })} options={[['endgame', KINDS.endgame], ['middlegame', KINDS.middlegame], ['mine', KINDS.mine]]} />
        </div>
        {error && <div className="note bad" role="alert">{error}</div>}
        {pos && (
          <div className="panel-now">
            <h2 className="h3">{pos.title}</h2>
            <p>{pos.brief}</p>
            <p className="small muted">You play {pos.side === 'white' ? 'White' : 'Black'}. {mine?.follows ? 'The coach plays the other side and tells you what your notes say.' : pos.kind === 'endgame' ? 'Stockfish defends as well as it can.' : `Your opponent is ${rival.bot.name}${rival.rating ? `, about ${rival.rating}` : ''}.`}</p>
            {pos.kind === 'middlegame' && !mine?.follows && <Segmented fill label="Difficulty" value={step} onChange={setStep} options={STEPS.map(([l, s]) => [s, l] as const)} />}
            {mine?.follows ? <Link className="btn primary block" to={`/notebooks/${mine.notebookId}/${mine.chapter}/practice`}>Practice this chapter</Link> : <button className="btn primary block" onClick={() => startPosition(pos, step).catch((e) => setError(e.message))}>{GOALS[pos.goal]}</button>}
            {mine && <Link className="small start" to={`/notebooks/${mine.notebookId}/${mine.chapter}?tab=exercise`}>Change it in {mine.notebook}</Link>}
          </div>
        )}
        {kind === 'mine' && own?.length === 0 && <div className="panel-body"><h2 className="h3">No exercises of your own yet</h2><p className="muted">Set up any position and save it as an exercise. You can also make one from a chapter in a notebook.</p><Link className="btn primary start" to="/analysis/setup">Set up a position</Link></div>}
        <div ref={picks} {...keys} className="picks" role="group" aria-label="Positions">
          {list.map((p) => (
            <button key={p.id} className="lesson-row" aria-pressed={p === pos} onClick={() => setId(p.id)}>
              <span className="grow"><b>{p.title}</b><br /><span className="small muted">{'follows' in p && p.follows ? 'Follow the chapter' : GOALS[p.goal]}, {'chapter' in p ? `from ${p.notebook}` : `from about ${p.level}`}</span></span>
              {status(p) && <span className={`tag ${status(p) === 'Try again' ? 'warn' : 'good'}`}>{status(p)}</span>}
            </button>
          ))}
        </div>
      </aside>
    </div>
  )
}
