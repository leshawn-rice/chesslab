import { useEffect, useState } from 'react'
import { ATTACK_LEVELS, attackQuestion, pieceName, type AttackQuestion } from '@shared/drills'
import { START_FEN } from '@shared/position'
import { api } from '../api'
import { playSound } from '../audio'
import { Board } from '../components/Board'
import { Back, Bar } from '../components/ui'

const ROUNDS = 10
const MODE = 'attacks'

/** Clicking every square that a piece attacks, first with the pieces on the board and then only by name. */
export function Attacks() {
  const [round, setRound] = useState(0)
  const [q, setQ] = useState<AttackQuestion | null>(null)
  const [picked, setPicked] = useState<string[]>([])
  const [checked, setChecked] = useState(false)
  const [right, setRight] = useState(0)
  const [level, setLevel] = useState({ at: 0, run: 0 })
  const [best, setBest] = useState(0)
  const [error, setError] = useState('')
  const fail = (e: Error) => setError(e.message)
  useEffect(() => { api('practice:report').then((r) => setBest(r.best[MODE] ?? 0)).catch(fail) }, [])

  const running = round > 0 && round <= ROUNDS && !!q
  const ask = (n: number, at: number) => { setQ(attackQuestion(at)); setPicked([]); setChecked(false); setRound(n) }
  const start = () => { setError(''); setRight(0); ask(1, level.at) }
  const missed = q?.squares.filter((s) => !picked.includes(s)) ?? [], wrong = picked.filter((s) => !q?.squares.includes(s))
  const ok = !missed.length && !wrong.length
  const check = () => {
    playSound(ok ? 'correct' : 'wrong')
    setChecked(true)
    if (ok) setRight(right + 1)
    // Two in a row make it harder, and a miss easier.
    setLevel(ok ? (level.run ? { at: Math.min(ATTACK_LEVELS.length - 1, level.at + 1), run: 0 } : { ...level, run: 1 }) : { at: Math.max(0, level.at - 1), run: 0 })
    void api('practice:record', { kind: 'rush', ref: 'drill:attacks', themes: [], ok }).catch(fail)
  }
  const next = () => {
    if (round < ROUNDS) return ask(round + 1, level.at)
    setRound(ROUNDS + 1)
    api('practice:score', { mode: MODE, score: right }).then((r) => setBest(r.best)).catch(fail)
  }
  const others = q ? Object.keys(q.pieces).filter((s) => s !== q.from) : []
  const shown = running && (!q.hidden || checked) ? Object.fromEntries(Object.entries(q.pieces).map(([s, pieceType]) => [s, { pieceType }])) : {}
  const marks = !running ? [] : checked ? [...q.squares.map((s) => (picked.includes(s) ? 'G' : 'Y') + s), ...wrong.map((s) => `R${s}`)] : picked.map((s) => `B${s}`)
  const list = (all: string[]) => [...all].sort().join(', ')
  return (
    <div className="table">
      <div><Board fen={START_FEN} empty={shown} marks={marks} highlight={running && !q.hidden ? [q.from] : []}
        onSquare={running && !checked ? (s) => s !== q.from && setPicked(picked.includes(s) ? picked.filter((x) => x !== s) : [...picked, s]) : undefined} /></div>
      <aside className="side panel">
        <div className="panel-head">
          <div><Back to="/practice" label="Practice" /><h1>Attacked squares</h1></div>
          {running && <Bar value={round - 1 + (checked ? 1 : 0)} max={ROUNDS} label={`Question ${round} of ${ROUNDS}`} />}
          <div className="accuracy">
            <div><span className="small muted">Right</span><div className="value num" data-testid="score">{right}</div></div>
            <div><span className="small muted">Your best</span><div className="value num" data-testid="best">{best}{best > 0 && <span className="small faint"> right</span>}</div></div>
          </div>
        </div>
        <div className="panel-body">
          {error && <div className="note bad" role="alert">{error}</div>}
          {round > ROUNDS && <div className="note good" role="status"><b>{right} of {ROUNDS} right</b></div>}
          {!running && <p className="muted">Click every square the piece attacks. Squares with a piece it could take count, and so do those with a piece it protects. After a few right answers, the pieces are only named, and you picture the board yourself.</p>}
          {running && <div className="stack">
            <div className="stack" aria-live="polite">
              <p data-testid="prompt" data-squares={checked ? q.squares.join(' ') : undefined}><b>Click every square that the {pieceName(q.pieces[q.from])} on {q.from} attacks.</b></p>
              {q.hidden && <p>{others.length ? `Also on the board: ${others.map((s) => `${pieceName(q.pieces[s])} on ${s}`).join(', ')}.` : 'Nothing else is on the board.'}</p>}
            </div>
            {!checked && <p className="small muted">{picked.length} {picked.length === 1 ? 'square' : 'squares'} marked. Click one again to clear it.</p>}
            {checked && <div className={`note ${ok ? 'good' : 'bad'}`} role="status"><b>{ok ? 'Right' : 'Not quite'}</b>{ok ? (q.squares.length === 1 ? 'It attacks only that square.' : `It attacks these ${q.squares.length} squares.`) : `${missed.length ? `You missed ${list(missed)}, in yellow. ` : ''}${wrong.length ? `It does not attack ${list(wrong)}, in red.` : ''}`}</div>}
          </div>}
        </div>
        <div className="panel-foot">
          {!running && <button className="btn primary lg block" onClick={start}>{round ? 'Go again' : 'Start'}</button>}
          {running && !checked && <button className="btn primary lg block" disabled={!picked.length} onClick={check}>Check</button>}
          {running && checked && <button className="btn primary lg block" onClick={next}>{round === ROUNDS ? 'See how you did' : 'Next'}</button>}
        </div>
      </aside>
    </div>
  )
}
