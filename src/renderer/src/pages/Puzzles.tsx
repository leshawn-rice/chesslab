import { useCallback, useEffect, useRef, useState } from 'react'
import { Chess } from 'chess.js'
import { useSearchParams } from 'react-router-dom'
import type { Puzzle } from '@shared/api'
import { api } from '../api'
import { comesBack, useEffort } from '../comes-back'
import { playSound } from '../audio'
import { useApp } from '../state'
import { Turn } from '../components/Turn'
import { Board } from '../components/Board'
import { Empty, THEME_GROUPS, THEMES } from '../components/ui'

export function Puzzles() {
  const { progress, setProgress } = useApp()
  const [params, setParams] = useSearchParams()
  const theme = params.get('theme') ?? ''
  const review = params.get('review') === '1'
  const [puzzle, setPuzzle] = useState<Puzzle | null | undefined>()
  const [fen, setFen] = useState('')
  const [ply, setPly] = useState(0)
  const [last, setLast] = useState<string | null>(null)
  const [state, setState] = useState<'waiting' | 'solving' | 'solved' | 'shown'>('waiting')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [due, setDue] = useState<string | null>(null)
  const [hinted, setHinted] = useState(false)
  const failed = useRef(false)
  const effort = useEffort()
  const timer = useRef(0)
  const request = useRef(0)

  const load = useCallback(async (skip?: string) => {
    clearTimeout(timer.current)
    const r = ++request.current
    try {
      const p = await api('puzzles:next', { theme: theme || undefined, review, skip })
      if (r !== request.current) return
      setError(''); setMessage(''); setLast(null); setPly(0); setState('waiting'); setPuzzle(p); setDue(null); setHinted(false)
      failed.current = false
      if (!p) return
      setFen(p.fen)
      timer.current = window.setTimeout(() => {
        const g = new Chess(p.fen)
        g.move(p.moves[0])
        setFen(g.fen()); setLast(p.moves[0]); setPly(1); setState('solving'); effort.begin()
      }, 600)
    } catch (e) { setError((e as Error).message) }
  }, [theme, review])
  useEffect(() => { void load(); return () => { clearTimeout(timer.current); request.current++ } }, [load])

  const record = async (solved: boolean, hints = 0) => {
    if (!puzzle) return
    const r = await api('puzzles:record', { id: puzzle.id, solved, ms: effort.ms(), ...(hints ? { hints } : {}), ...(solved ? {} : { idea: ply > 1 }) })
    setProgress(r.progress); setDue(r.due)
  }
  const miss = (hints = 0) => { if (!failed.current) { failed.current = true; record(false, hints).catch((e) => setError((e as Error).message)) } }
  const finish = (shown: boolean) => { if (puzzle) api('practice:finish', { ref: puzzle.id, tries: effort.tries(), ms: effort.ms(), shown }).catch((e) => setError((e as Error).message)) }
  const hint = () => { setHinted(true); miss(1) }

  const onMove = (uci: string) => {
    if (!puzzle) return
    const g = new Chess(fen)
    g.move(uci)
    if (uci !== puzzle.moves[ply] && !g.isCheckmate()) {
      effort.miss()
      miss()
      playSound('wrong', 0.15)
      setMessage('That is not it. Look again at checks, captures and threats.')
      const [f, l] = [fen, last]
      setFen(g.fen()); setLast(uci)
      timer.current = window.setTimeout(() => { setFen(f); setLast(l) }, 700)
      return
    }
    setFen(g.fen()); setLast(uci); setMessage('')
    if (g.isCheckmate() || ply + 1 >= puzzle.moves.length) {
      setState('solved')
      playSound('correct', 0.15)
      if (!failed.current) void record(true)
      finish(false)
      return
    }
    setMessage('Good. Keep going.')
    setHinted(false)
    setPly(ply + 1)
    timer.current = window.setTimeout(() => {
      g.move(puzzle.moves[ply + 1])
      setFen(g.fen()); setLast(puzzle.moves[ply + 1]); setPly(ply + 2)
    }, 500)
  }
  const show = () => {
    if (!puzzle) return
    miss()
    finish(true)
    setState('shown'); setMessage('')
    clearTimeout(timer.current)
    // The board may be showing a wrong try, so rebuild the real position.
    const g = new Chess(puzzle.fen)
    puzzle.moves.slice(0, ply).forEach((m) => g.move(m))
    setFen(g.fen())
    let i = ply
    const next = () => {
      if (i >= puzzle.moves.length) return
      g.move(puzzle.moves[i])
      setFen(g.fen()); setLast(puzzle.moves[i]); i++
      timer.current = window.setTimeout(next, 800)
    }
    next()
  }
  const mine = puzzle ? (puzzle.fen.split(' ')[1] === 'w' ? 'b' : 'w') : 'w'
  const over = state === 'solved' || state === 'shown'
  return (
    <div className="table">
      <div>{puzzle ? <Board fen={fen} orientation={mine === 'w' ? 'white' : 'black'} movable={state === 'solving' ? mine : null} onMove={onMove} lastMove={last} highlight={hinted && state === 'solving' ? [puzzle.moves[ply].slice(0, 2)] : []} /> : puzzle === null && (
        <Empty title={review ? 'Nothing to review right now' : 'You have seen every puzzle here'}>
          <p>{review ? 'Puzzles you miss come back the next day or soon after, then after longer breaks the better you remember them.' : 'Pick another theme.'}</p>
          <button className="btn" onClick={() => setParams({})}>Solve a mix at your level</button>
        </Empty>
      )}</div>
      <aside className="side panel">
        <div className="panel-head">
          <div className="row"><h2 className="grow">Puzzles</h2></div>
          <div className="accuracy">
            <div><span className="small muted">Your rating</span><div className="value num" data-testid="puzzle-rating">{progress.puzzleRating}</div></div>
            <div><span className="small muted">Solved</span><div className="value num">{progress.puzzlesSolved}</div></div>
          </div>
          <label className="field">Practice
            <select value={review ? 'review' : theme} onChange={(e) => setParams(e.target.value === 'review' ? { review: '1' } : e.target.value ? { theme: e.target.value } : {})}>
              <option value="">A mix at your level</option>
              <option value="review">Missed puzzles to review ({progress.puzzlesDue})</option>
              {Object.entries(THEME_GROUPS).map(([group, themes]) => <optgroup key={group} label={group}>{Object.entries(themes).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</optgroup>)}
            </select>
          </label>
        </div>
        <div className="panel-body" aria-live="polite">
          {error && <div className="note bad">{error}</div>}
          {puzzle && (
            <>
              {!over && <Turn side={mine}>Find the best move for {mine === 'w' ? 'White' : 'Black'}.</Turn>}
              {state === 'solved' && <div className="note good"><b>Solved.</b>{failed.current ? `You needed another try or a hint. ${comesBack(due)}` : review ? comesBack(due) : 'On the first try.'}</div>}
              {state === 'shown' && <div className="note info">Here is the solution. {comesBack(due)}</div>}
              {message && <div className={`note ${message.startsWith('Good') ? 'info' : 'bad'}`}>{message}</div>}
              {over && <div className="row wrap" style={{ gap: 6 }}><span className="tag num">Rated {puzzle.rating}</span>{puzzle.themes.map((t) => THEMES[t]).filter(Boolean).map((t) => <span key={t} className="tag">{t}</span>)}</div>}
            </>
          )}
        </div>
        {puzzle && <div className="panel-foot">
          {over ? <button className="btn primary lg block" onClick={() => load(puzzle.id)}>Next puzzle</button> : <><button className="btn" disabled={state !== 'solving' || hinted} onClick={hint}>Hint</button><button className="btn" disabled={state !== 'solving'} onClick={show}>Show solution</button></>}
        </div>}
      </aside>
    </div>
  )
}
