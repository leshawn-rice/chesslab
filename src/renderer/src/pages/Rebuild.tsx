import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { compareBoards, FEWEST_PIECES, lookFor, MOST_PIECES, nextPieces, pieceName, type Rebuilt } from '@shared/drills'
import { piecesOf, START_FEN, type Pieces } from '@shared/position'
import { api } from '../api'
import { playSound } from '../audio'
import { boardColors } from '@shared/board-colors'
import { Board } from '../components/Board'
import { useArrows } from '../components/useArrows'
import { usePieces } from '../components/pieces'
import { Back, Bar } from '../components/ui'
import { useApp } from '../state'

const ROUNDS = 5
const MODE = 'rebuild'
const ART = ['w', 'b'].flatMap((c) => [...'KQRBNP'].map((p) => c + p))

/** Looking at a position from a real game, and then putting it back on an empty board. */
export function Rebuild() {
  const { settings } = useApp()
  const art = usePieces()
  const [round, setRound] = useState(0)
  const [phase, setPhase] = useState<'look' | 'build' | 'checked'>('look')
  const [want, setWant] = useState<Pieces>({})
  const [got, setGot] = useState<Pieces>({})
  const [tool, setTool] = useState('wK')
  const [size, setSize] = useState(4)
  const [result, setResult] = useState<Rebuilt | null>(null)
  const [perfect, setPerfect] = useState({ boards: 0, most: 0 })
  const [best, setBest] = useState(0)
  const [left, setLeft] = useState(0)
  const [error, setError] = useState('')
  const palette = useRef<HTMLDivElement>(null)
  const keys = useArrows(palette)
  const boards = useRef<Record<number, string[]> | null>(null)
  const fail = (e: Error) => setError(e.message)
  useEffect(() => { api('practice:report').then((r) => { const b = r.best[MODE] ?? 0; setBest(b); if (b) setSize(Math.max(FEWEST_PIECES, b - 1)) }).catch(fail) }, [])

  const running = round > 0 && round <= ROUNDS
  useEffect(() => {
    if (!running || phase !== 'look') return
    const ends = Date.now() + lookFor(Object.keys(want).length) * 1000
    const tick = () => { const s = Math.ceil((ends - Date.now()) / 1000); setLeft(s); if (s <= 0) setPhase('build') }
    tick()
    const t = window.setInterval(tick, 200)
    return () => clearInterval(t)
  }, [running, phase, want])

  const show = (n: number, pieces: number) => {
    // Not every number of pieces has positions, so the nearest one will do.
    const all = boards.current!, near = Object.keys(all).map(Number).sort((a, b) => Math.abs(a - pieces) - Math.abs(b - pieces) || a - b)[0]
    const pool = all[near]
    setWant(piecesOf(pool[Math.floor(Math.random() * pool.length)]))
    setGot({}); setResult(null); setPhase('look'); setRound(n)
  }
  const start = async () => {
    setError('')
    try { boards.current = await api('practice:boards'); setPerfect({ boards: 0, most: 0 }); show(1, size) } catch (e) { fail(e as Error) }
  }
  const click = (square: string) => setGot((g) => { const { [square]: had, ...rest } = g; return had === tool ? rest : { ...rest, [square]: tool } })
  const total = Object.keys(want).length
  const check = () => {
    const r = compareBoards(want, got), ok = !r.missing.length && !r.extra.length
    playSound(ok ? 'correct' : 'wrong')
    setResult(r); setPhase('checked')
    if (ok) setPerfect({ boards: perfect.boards + 1, most: Math.max(perfect.most, total) })
    setSize(nextPieces(total, r))
    void api('practice:record', { kind: 'rush', ref: 'drill:rebuild', themes: [], ok }).catch(fail)
  }
  const next = () => {
    if (round < ROUNDS) return show(round + 1, size)
    setRound(ROUNDS + 1)
    if (perfect.most) api('practice:score', { mode: MODE, score: perfect.most }).then((r) => setBest(r.best)).catch(fail)
  }
  const pieces = !running ? {} : phase === 'build' ? got : want
  const marks = result && running && phase === 'checked' ? [...Object.keys(want).map((s) => (result.missing.includes(s) ? 'Y' : 'G') + s), ...result.extra.map((s) => `R${s}`)] : []
  const colors = boardColors(settings.board)
  return (
    <div className="table">
      <div><Board fen={START_FEN} empty={Object.fromEntries(Object.entries(pieces).map(([s, pieceType]) => [s, { pieceType }]))} marks={marks} onSquare={running && phase === 'build' ? click : undefined} /></div>
      <aside className="side panel">
        <div className="panel-head">
          <div><Back to="/practice" label="Practice" /><div className="row"><h1 className="grow">Rebuild a position</h1>{running && phase === 'look' && <span className={`clock on ${left <= 3 ? 'low' : ''}`} role="timer">{left}</span>}</div></div>
          {running && <Bar value={round - 1 + (phase === 'checked' ? 1 : 0)} max={ROUNDS} label={`Position ${round} of ${ROUNDS}`} />}
          <div className="accuracy">
            <div><span className="small muted">All right</span><div className="value num" data-testid="score">{perfect.boards}</div></div>
            <div><span className="small muted">Your best</span><div className="value num" data-testid="best">{best}{best > 0 && <span className="small faint"> pieces</span>}</div></div>
          </div>
        </div>
        <div className="panel-body">
          {error && <div className="note bad" role="alert">{error}</div>}
          {round > ROUNDS && <div className="note good" role="status"><b>{perfect.boards} of {ROUNDS} all right</b>{perfect.most > 0 && `The largest had ${perfect.most} pieces.`}</div>}
          {!running && <p className="muted">Look at a position from a real game until it disappears, and then put the pieces back. Remember groups, such as a king and the pawns in front of it, not one square at a time. A perfect board adds a piece, up to {MOST_PIECES}.</p>}
          {running && phase === 'look' && <p data-testid="prompt" aria-live="polite"><b>Remember these {total} pieces.</b></p>}
          {running && phase === 'build' && <>
            <p data-testid="prompt" aria-live="polite"><b>Put the {total} pieces back.</b> {Object.keys(got).length} placed.</p>
            <div ref={palette} {...keys} className="palette" role="group" aria-label="Pieces" style={{ '--square': colors.light } as CSSProperties}>
              {ART.map((p) => <button key={p} className={`btn ${tool === p ? 'on' : ''}`} aria-pressed={tool === p} aria-label={pieceName(p)} onClick={() => setTool(p)}><div>{art[p]()}</div></button>)}
            </div>
            <p className="small muted">Choose a piece, and then click its squares. Click it again to take it off.</p>
          </>}
          {running && result && phase === 'checked' && <div className={`note ${result.missing.length || result.extra.length ? 'bad' : 'good'}`} role="status">
            <b>{result.right} of {total} right</b>
            {result.missing.length > 0 && <p>In yellow: {result.missing.map((s) => `${pieceName(want[s])} on ${s}`).join(', ')}.</p>}
            {result.extra.length > 0 && <p>In red, where nothing stood: {result.extra.join(', ')}.</p>}
          </div>}
        </div>
        <div className="panel-foot">
          {!running && <button className="btn primary lg block" onClick={() => void start()}>{round ? 'Go again' : 'Start'}</button>}
          {running && phase === 'look' && <button className="btn primary lg block" onClick={() => setPhase('build')}>Hide it now</button>}
          {running && phase === 'build' && <button className="btn primary lg block" disabled={!Object.keys(got).length} onClick={check}>Check</button>}
          {running && phase === 'checked' && <button className="btn primary lg block" onClick={next}>{round === ROUNDS ? 'See how you did' : 'Next'}</button>}
        </div>
      </aside>
    </div>
  )
}
