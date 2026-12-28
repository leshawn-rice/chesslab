import { useEffect, useMemo, useRef, useState } from 'react'
import { Chess } from 'chess.js'
import type { Puzzle } from '@shared/api'
import { api } from '../api'
import { playSound } from '../audio'
import { Board } from '../components/Board'
import { VerdictIcon } from '../components/VerdictIcon'
import { Turn } from '../components/Turn'
import { Back, Segmented } from '../components/ui'

const LIMITS = [[180, '3 min'], [300, '5 min'], [0, 'No clock']] as const
const LIVES = 3
const modeOf = (limit: number) => `puzzles-${limit}`
export const clockText = (ms: number) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }

/** The position to solve, and the solution written out. */
function read(p: Puzzle) {
  const g = new Chess(p.fen)
  g.move(p.moves[0])
  const fen = g.fen()
  const line = p.moves.slice(1).map((m) => g.move(m).san)
  return { fen, line, side: fen.split(' ')[1] as 'w' | 'b' }
}

export function TimedPuzzles() {
  const [limit, setLimit] = useState<number>(180)
  const [best, setBest] = useState<Record<string, number>>({})
  const [puzzles, setPuzzles] = useState<Puzzle[]>([])
  const [phase, setPhase] = useState<'ready' | 'running' | 'over'>('ready')
  const [results, setResults] = useState<boolean[]>([])
  const [left, setLeft] = useState(0)
  const [record, setRecord] = useState(false)
  const [picked, setPicked] = useState(0)
  const [error, setError] = useState('')
  const live = useRef(false)
  const ends = useRef(0)
  const score = results.filter(Boolean).length
  const misses = results.length - score
  useEffect(() => {
    api('practice:report').then((r) => setBest(r.best)).catch((e) => setError(e.message))
    return () => { live.current = false }
  }, [])

  const start = async () => {
    setError('')
    try {
      setPuzzles(await api('practice:rush'))
      setResults([]); setRecord(false); setPicked(0)
      ends.current = Date.now() + limit * 1000
      setLeft(limit * 1000)
      live.current = true
      setPhase('running')
    } catch (e) { setError((e as Error).message) }
  }
  const finish = (final: boolean[]) => {
    if (!live.current) return
    live.current = false
    setPhase('over')
    const mode = modeOf(limit)
    api('practice:score', { mode, score: final.filter(Boolean).length }).then((r) => { setBest((b) => ({ ...b, [mode]: r.best })); setRecord(r.record) }).catch((e) => setError(e.message))
  }
  const answer = (ok: boolean) => {
    if (!live.current) return
    const p = puzzles[results.length]
    const next = [...results, ok]
    setResults(next)
    api('practice:record', { kind: 'rush', ref: p.id, themes: p.themes, ok, rating: p.rating }).catch((e) => setError(e.message))
    if (next.filter((r) => !r).length >= LIVES || next.length >= puzzles.length) finish(next)
  }
  useEffect(() => {
    if (phase !== 'running' || !limit) return
    const t = window.setInterval(() => {
      const ms = ends.current - Date.now()
      setLeft(ms)
      if (ms <= 0) finish(results)
    }, 200)
    return () => clearInterval(t)
  }, [phase, limit, results])

  const missed = puzzles.filter((_, i) => results[i] === false)
  const shown = phase === 'over' ? missed[picked] : undefined
  const solution = useMemo(() => (shown ? read(shown) : null), [shown])
  const current = phase === 'running' ? puzzles[results.length] : undefined
  return (
    <div className="table">
      <div>{current ? <Solve key={current.id} puzzle={current} onAnswer={answer} />
        : solution && shown ? <Board fen={solution.fen} orientation={solution.side === 'w' ? 'white' : 'black'} arrows={[{ from: shown.moves[1].slice(0, 2), to: shown.moves[1].slice(2, 4) }]} />
        : <Board fen={new Chess().fen()} />}</div>
      <aside className="side panel">
        <div className="panel-head">
          <div><Back to="/practice" label="Practice" /><div className="row"><h1 className="grow">Timed puzzles</h1>{phase === 'running' && limit > 0 && <span className={`clock on ${left < 20000 ? 'low' : ''}`} role="timer">{clockText(left)}</span>}</div></div>
          <div className="accuracy">
            <div><span className="small muted">Solved</span><div className="value num" data-testid="score">{score}</div></div>
            <div><span className="small muted">Your best</span><div className="value num" data-testid="best">{best[modeOf(limit)] ?? 0}</div></div>
          </div>
        </div>
        <div className="panel-body">
          {error && <div className="note bad" role="alert">{error}</div>}
          {phase === 'over' && <div className={`note ${record ? 'good' : 'info'}`} role="status"><b>{record ? 'A new best!' : misses >= LIVES ? 'Three misses' : results.length < puzzles.length ? 'Time is up' : 'Every puzzle done'}</b>You solved {score} {score === 1 ? 'puzzle' : 'puzzles'}.</div>}
          {phase === 'running' && current && <>
            <Turn side={read(current).side}>Find the best move for {read(current).side === 'w' ? 'White' : 'Black'}.</Turn>
            <p className="row muted" style={{ gap: 6 }} aria-live="polite"><span className="lives" aria-hidden>{Array.from({ length: LIVES }, (_, i) => (i < misses ? <VerdictIcon key={i} kind="wrong" size={20} /> : <i key={i} />))}</span>{misses ? `${misses} of ${LIVES} misses.` : 'No misses yet.'}</p>
            <span className="tag num" style={{ alignSelf: 'start' }}>Rated {current.rating}</span>
          </>}
          {phase !== 'running' && <Segmented label="Time" fill value={limit} options={LIMITS} onChange={(v) => { setLimit(v); if (phase === 'over') { setPhase('ready'); setResults([]) } }} />}
          {phase === 'ready' && <p className="muted">Solve as many as you can. They start easy and get harder. A wrong move moves you on to the next puzzle, and three misses end the round. Your puzzle rating does not change.</p>}
          {phase === 'over' && shown && solution && <>
            <h3>What you missed</h3>
            <div className="row wrap" style={{ gap: 6 }}>{missed.map((p, i) => <button key={p.id} className={`btn sm ${i === picked ? 'on' : ''}`} aria-pressed={i === picked} onClick={() => setPicked(i)}>Miss {i + 1}</button>)}</div>
            <p>{solution.side === 'w' ? 'White' : 'Black'} plays <b>{solution.line.join(' ')}</b>.</p>
          </>}
        </div>
        <div className="panel-foot">{phase === 'running' ? <button className="btn block" onClick={() => finish(results)}>End round</button> : <button className="btn primary lg block" onClick={() => void start()}>{phase === 'over' ? 'Play again' : 'Start'}</button>}</div>
      </aside>
    </div>
  )
}

/** One puzzle with one try. */
function Solve({ puzzle, onAnswer }: { puzzle: Puzzle; onAnswer: (ok: boolean) => void }) {
  const [ply, setPly] = useState(0)
  const [tried, setTried] = useState<{ uci: string; ok: boolean } | null>(null)
  const timer = useRef(0)
  // The answer is given after a pause, by which time the clock may have moved the page on.
  const done = useRef(onAnswer)
  done.current = onAnswer
  const later = (fn: () => void, ms: number) => { clearTimeout(timer.current); timer.current = window.setTimeout(fn, ms) }
  useEffect(() => { later(() => setPly(1), 350); return () => clearTimeout(timer.current) }, [])
  const game = new Chess(puzzle.fen)
  puzzle.moves.slice(0, ply).forEach((m) => game.move(m))
  const mine = puzzle.fen.split(' ')[1] === 'w' ? 'b' : 'w'
  const real = game.fen()
  if (tried) game.move(tried.uci)
  const onMove = (uci: string) => {
    const g = new Chess(real)
    g.move(uci)
    const ok = uci === puzzle.moves[ply] || g.isCheckmate()
    if (ok && !g.isCheckmate() && ply + 1 < puzzle.moves.length) { setPly(ply + 1); return later(() => setPly(ply + 2), 300) }
    setTried({ uci, ok })
    playSound(ok ? 'correct' : 'wrong', 0.1)
    later(() => done.current(ok), ok ? 300 : 700)
  }
  return <Board fen={game.fen()} orientation={mine === 'w' ? 'white' : 'black'} movable={ply > 0 && !tried && game.turn() === mine ? mine : null} onMove={onMove} lastMove={tried?.uci ?? puzzle.moves[ply - 1]}
    badge={tried ? { square: tried.uci.slice(2, 4), kind: tried.ok ? 'right' : 'wrong' } : undefined} />
}
