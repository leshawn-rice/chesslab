import { useEffect, useRef, useState } from 'react'
import { Chess } from 'chess.js'
import { bishopHops, bishopTask, knightHops, knightTask, shortest, type RouteTask } from '@shared/drills'
import { api } from '../api'
import { playSound } from '../audio'
import { Board } from '../components/Board'
import { Back } from '../components/ui'
import { clockText } from './TimedPuzzles'

const SECONDS = 60
const START = new Chess().fen()

const PIECE = {
  knight: { title: 'Knight routes', name: 'knight', art: 'wN', task: knightTask, hops: () => knightHops, about: 'Click the squares the knight should land on, one after another, and reach the marked square in as few moves as possible.' },
  bishop: { title: 'Bishop routes', name: 'bishop', art: 'wB', task: bishopTask, hops: (t: RouteTask) => bishopHops(t.pawns), about: 'Click the squares the bishop should stop on, one after another, and reach the marked square in as few moves as possible. Your own pawns are in the way, and they do not move.' }
}

/** Taking a knight or a bishop to a square in as few moves as possible, against the clock. */
export function Routes({ mode }: { mode: keyof typeof PIECE }) {
  const { title, name, art, task: make, hops, about } = PIECE[mode]
  const [phase, setPhase] = useState<'ready' | 'running' | 'over'>('ready')
  const [task, setTask] = useState(() => make())
  const [path, setPath] = useState<string[]>([])
  const [missed, setMissed] = useState<string | null>(null)
  const [score, setScore] = useState(0)
  const [best, setBest] = useState(0)
  const [record, setRecord] = useState(false)
  const [left, setLeft] = useState(SECONDS * 1000)
  const [error, setError] = useState('')
  const ends = useRef(0)
  useEffect(() => { api('practice:report').then((r) => setBest(r.best[mode] ?? 0)).catch((e) => setError(e.message)) }, [])
  useEffect(() => {
    if (phase !== 'running') return
    const t = window.setInterval(() => { const ms = ends.current - Date.now(); setLeft(ms); if (ms <= 0) setPhase('over') }, 200)
    return () => clearInterval(t)
  }, [phase])
  useEffect(() => {
    if (phase !== 'over') return
    api('practice:score', { mode, score }).then((r) => { setBest(r.best); setRecord(r.record) }).catch((e) => setError(e.message))
  }, [phase])

  const at = path.at(-1) ?? task.from
  const reach = hops(task)
  const start = () => { setTask(make()); setPath([]); setMissed(null); setScore(0); setRecord(false); setError(''); setLeft(SECONDS * 1000); ends.current = Date.now() + SECONDS * 1000; setPhase('running') }
  const click = (square: string) => {
    if (phase !== 'running' || !reach(at).includes(square)) return
    const now = [...path, square]
    if (square === task.to) { playSound('correct'); setScore(score + 1); setMissed(null); setTask(make()); setPath([]); return }
    // Too far away to arrive in time: the same task starts again, with a hint.
    if (now.length + shortest(square, task.to, reach).length > task.moves) { playSound('wrong'); setMissed(`From ${square} it takes too long. One way is ${shortest(task.from, task.to, reach).join(', ')}.`); setPath([]); return }
    playSound('move')
    setPath(now)
  }
  return (
    <div className="table">
      <div><Board fen={START} empty={Object.fromEntries([...task.pawns.map((s) => [s, 'wP']), [at, art]].map(([s, pieceType]) => [s, { pieceType }]))} highlight={phase === 'running' ? [task.to] : []} onSquare={click} /></div>
      <aside className="side panel">
        <div className="panel-head">
          <div><Back to="/practice" label="Practice" /><div className="row"><h1 className="grow">{title}</h1>{phase === 'running' && <span className={`clock on ${left < 10000 ? 'low' : ''}`} role="timer">{clockText(left)}</span>}</div></div>
          <div className="accuracy">
            <div><span className="small muted">Reached</span><div className="value num" data-testid="score">{score}</div></div>
            <div><span className="small muted">Your best</span><div className="value num" data-testid="best">{best}</div></div>
          </div>
        </div>
        <div className="panel-body">
          {error && <div className="note bad" role="alert">{error}</div>}
          {phase === 'running' && <>
            <p aria-live="polite" data-testid="task" data-from={task.from} data-to={task.to} data-pawns={task.pawns.join(' ')}>Take the {name} from <b>{task.from}</b> to <b>{task.to}</b> in <b>{task.moves} moves</b>. {path.length > 0 && `${task.moves - path.length} left.`}</p>
            {missed && <div className="note bad" role="status">{missed}</div>}
          </>}
          {phase === 'over' && <div className={`note ${record ? 'good' : 'info'}`} role="status"><b>{record ? 'A new best!' : 'Time is up'}</b>You reached {score} {score === 1 ? 'square' : 'squares'}.</div>}
          {phase !== 'running' && <p className="muted">{about} You have {SECONDS} seconds.</p>}
        </div>
        {phase !== 'running' && <div className="panel-foot"><button className="btn primary lg block" onClick={start}>{phase === 'over' ? 'Play again' : 'Start'}</button></div>}
      </aside>
    </div>
  )
}
