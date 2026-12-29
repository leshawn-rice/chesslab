import { useCallback, useEffect, useRef, useState } from 'react'
import { Chess } from 'chess.js'
import { drillQuestion, LONGEST, nextLength, SHORTEST, type DrillKind, type DrillQuestion } from '@shared/drills'
import type { Puzzle } from '@shared/api'
import { api } from '../api'
import { playSound } from '../audio'
import { Board } from '../components/Board'
import { Back, Bar } from '../components/ui'
import { useApp } from '../state'

const ROUNDS = 10
const TEXT: Record<DrillKind, { title: string; about: string }> = {
  threats: { title: 'Spot the threat', about: 'Before you move, ask what your opponent could do. Find the threatened checkmate, the piece that can be taken for nothing, or the piece that nothing protects.' },
  pins: { title: 'Pins and discovered attacks', about: 'Look along the lines of the bishops, rooks and queens. Find the piece that is pinned to its king, or the piece that could move away and open an attack from behind it.' },
  visualize: { title: 'See ahead', about: 'Read a few moves, picture them without moving the pieces, and answer a question about the new position. Two right answers in a row make the line longer.' }
}

/** Ten questions about a position, answered on the board or by picking an answer. */
export function Drill({ kind }: { kind: DrillKind }) {
  const { progress } = useApp()
  const [round, setRound] = useState(0)
  const [q, setQ] = useState<DrillQuestion | null>(null)
  /** The answer given to this question. */
  const [given, setGiven] = useState<{ ok: boolean; text: string } | null>(null)
  const [right, setRight] = useState(0)
  const [level, setLevel] = useState({ length: SHORTEST, run: 0 })
  const [reached, setReached] = useState(0)
  const [best, setBest] = useState(0)
  const [error, setError] = useState('')
  const puzzles = useRef<Puzzle[]>([])
  const { title, about } = TEXT[kind]
  const score = kind === 'visualize' ? reached : right

  useEffect(() => { api('practice:report').then((r) => { setBest(r.best[kind] ?? 0); if (kind === 'visualize') setLevel({ length: Math.min(LONGEST, Math.max(SHORTEST, (r.best[kind] ?? 0) - 1)), run: 0 }) }).catch((e) => setError(e.message)) }, [kind])

  const ask = useCallback((n: number, length: number) => {
    try { setQ(drillQuestion(kind, puzzles.current, progress.puzzleRating, length)); setGiven(null); setRound(n) } catch (e) { setError((e as Error).message) }
  }, [kind, progress.puzzleRating])
  const start = async () => {
    setError('')
    try {
      if (!puzzles.current.length) puzzles.current = await api('practice:drill')
      setRight(0); setReached(0)
      ask(1, level.length)
    } catch (e) { setError((e as Error).message) }
  }
  const answer = (ok: boolean, text: string) => {
    if (!q || given) return
    playSound(ok ? 'correct' : 'wrong')
    setGiven({ ok, text })
    if (ok) { setRight(right + 1); setReached(Math.max(reached, level.length)) }
    if (kind === 'visualize') setLevel(nextLength(level.length, level.run, ok))
    void api('practice:record', { kind: 'rush', ref: `drill:${kind}`, themes: [], ok }).catch((e) => setError((e as Error).message))
  }
  const next = () => {
    if (round < ROUNDS) return ask(round + 1, level.length)
    setRound(ROUNDS + 1)
    api('practice:score', { mode: kind, score }).then((r) => setBest(r.best)).catch((e) => setError(e.message))
  }

  const running = round > 0 && round <= ROUNDS && !!q
  const square = running && !given && q.answer.kind === 'square'
  const mate = running && !given && q.answer.kind === 'mate'
  const after = running && given ? q.after : null
  const unit = kind === 'visualize' ? 'moves ahead' : 'right'
  return (
    <div className="table">
      <div>
        <Board fen={after ? after.fen : q?.fen ?? new Chess().fen()} orientation={q?.view ?? 'white'} arrows={after?.arrows ?? []} highlight={after && q!.answer.kind === 'square' ? [q!.answer.square] : []}
          movable={mate ? (q.fen.split(' ')[1] as 'w' | 'b') : null}
          onMove={(uci) => { const c = new Chess(q!.fen); const m = c.move(uci); answer(c.isCheckmate(), m.san) }}
          onSquare={square ? (s) => answer(q.answer.kind === 'square' && s === q.answer.square, s) : undefined} />
      </div>
      <aside className="side panel">
        <div className="panel-head">
          <div><Back to="/practice" label="Practice" /><h1>{title}</h1></div>
          {running && <Bar value={round - 1 + (given ? 1 : 0)} max={ROUNDS} label={`Question ${round} of ${ROUNDS}`} />}
          <div className="accuracy">
            <div><span className="small muted">Right</span><div className="value num" data-testid="score">{right}</div></div>
            <div><span className="small muted">Your best</span><div className="value num" data-testid="best">{best}{best > 0 && <span className="small faint"> {unit}</span>}</div></div>
          </div>
        </div>
        <div className="panel-body">
          {error && <div className="note bad" role="alert">{error}</div>}
          {!running && round === 0 && <p className="muted">{about}</p>}
          {round > ROUNDS && <div className="note good" role="status"><b>{right} of {ROUNDS} right</b>{kind === 'visualize' && reached > 0 && `You followed up to ${reached} moves in your head.`}</div>}
          {running && <div className="stack" aria-live="polite">
            {q.line && <><p className="small muted">The board shows the position before these moves:</p><p className="num" data-testid="line" style={{ fontSize: 20, fontWeight: 600 }}>{q.line}</p></>}
            <p data-testid="prompt"><b>{q.prompt}</b></p>
            {q.answer.kind === 'choice' && q.answer.options.map((o, i) => <button key={o} className="btn option" disabled={!!given} onClick={() => answer(q.answer.kind === 'choice' && i === q.answer.right, o)}>{o}</button>)}
            {given && <div className={`note ${given.ok ? 'good' : 'bad'}`} role="status"><b>{given.ok ? 'Right' : `Not ${given.text}`}</b>{q.after.says}</div>}
          </div>}
        </div>
        <div className="panel-foot">
          {!running && <button className="btn primary lg block" onClick={() => void start()}>{round ? 'Go again' : 'Start'}</button>}
          {running && <button className="btn primary lg block" disabled={!given} onClick={next}>{round === ROUNDS ? 'See how you did' : 'Next'}</button>}
        </div>
      </aside>
    </div>
  )
}
