import { useEffect, useRef, useState } from 'react'
import { Chess } from 'chess.js'
import { api } from '../api'
import { playSound } from '../audio'
import { Board } from '../components/Board'
import { Back, Segmented } from '../components/ui'
import { clockText } from './TimedPuzzles'

const SECONDS = 30
const START = new Chess().fen()
const modeOf = (side: 'white' | 'black') => `squares-${side}`
const pick = (not?: string): string => {
  const s = 'abcdefgh'[Math.floor(Math.random() * 8)] + (1 + Math.floor(Math.random() * 8))
  return s === not ? pick(not) : s
}

/** Finding squares by name on an empty board. */
export function Squares() {
  const [side, setSide] = useState<'white' | 'black'>('white')
  const [phase, setPhase] = useState<'ready' | 'running' | 'over'>('ready')
  const [target, setTarget] = useState('')
  const [score, setScore] = useState(0)
  const [misses, setMisses] = useState(0)
  const [wrong, setWrong] = useState<string | null>(null)
  const [left, setLeft] = useState(SECONDS * 1000)
  const [best, setBest] = useState<Record<string, number>>({})
  const [record, setRecord] = useState(false)
  const [error, setError] = useState('')
  const ends = useRef(0)
  useEffect(() => { api('practice:report').then((r) => setBest(r.best)).catch((e) => setError(e.message)) }, [])

  useEffect(() => {
    if (phase !== 'running') return
    const t = window.setInterval(() => {
      const ms = ends.current - Date.now()
      setLeft(ms)
      if (ms <= 0) setPhase('over')
    }, 200)
    return () => clearInterval(t)
  }, [phase])
  useEffect(() => {
    if (phase !== 'over') return
    const mode = modeOf(side)
    api('practice:score', { mode, score }).then((r) => { setBest((b) => ({ ...b, [mode]: r.best })); setRecord(r.record) }).catch((e) => setError(e.message))
  }, [phase])

  const start = () => {
    setScore(0); setMisses(0); setWrong(null); setRecord(false); setError('')
    setTarget(pick()); setLeft(SECONDS * 1000)
    ends.current = Date.now() + SECONDS * 1000
    setPhase('running')
  }
  const click = (square: string) => {
    if (phase !== 'running') return
    if (square === target) { setScore(score + 1); setWrong(null); setTarget(pick(target)); playSound('move') }
    else { setMisses(misses + 1); setWrong(square); playSound('wrong') }
  }
  return (
    <div className="table">
      <div><Board fen={START} orientation={side} empty onSquare={click} labels={phase !== 'running'}
        badge={phase === 'running' && wrong ? { square: wrong, kind: 'wrong' } : undefined} /></div>
      <aside className="side panel">
        <div className="panel-head">
          <div><Back to="/practice" label="Practice" /><div className="row"><h1 className="grow">Square names</h1>{phase === 'running' && <span className={`clock on ${left < 10000 ? 'low' : ''}`} role="timer">{clockText(left)}</span>}</div></div>
          <div className="accuracy">
            <div><span className="small muted">Found</span><div className="value num" data-testid="score">{score}</div></div>
            <div><span className="small muted">Your best</span><div className="value num" data-testid="best">{best[modeOf(side)] ?? 0}</div></div>
          </div>
        </div>
        <div className="panel-body">
          {error && <div className="note bad" role="alert">{error}</div>}
          {phase === 'running' && <>
            <div className="stack" style={{ alignItems: 'center', gap: 4, padding: '16px 0' }} aria-live="polite"><span className="muted">Click this square</span><b className="num" data-testid="target" style={{ fontSize: 72, lineHeight: 1.1 }}>{target}</b></div>
            {wrong && <div className="note bad" role="status">That is {wrong}. Letters go across and numbers go up from White's side.</div>}
          </>}
          {phase === 'over' && <div className={`note ${record ? 'good' : 'info'}`} role="status"><b>{record ? 'A new best!' : 'Time is up'}</b>You found {score} {score === 1 ? 'square' : 'squares'}{misses ? `, with ${misses} ${misses === 1 ? 'miss' : 'misses'}` : ''}.</div>}
          {phase !== 'running' && <>
            <Segmented label="Play as" fill value={side} options={[['white', 'White'], ['black', 'Black']]} onChange={(v) => { setSide(v); setPhase('ready'); setScore(0) }} />
            <p className="muted">Every square has a name: a letter for its column and a number for its row. Find as many as you can in {SECONDS} seconds. The labels on the board's edge are hidden while you play.</p>
          </>}
        </div>
        {phase !== 'running' && <div className="panel-foot"><button className="btn primary lg block" onClick={start}>{phase === 'over' ? 'Play again' : 'Start'}</button></div>}
      </aside>
    </div>
  )
}
