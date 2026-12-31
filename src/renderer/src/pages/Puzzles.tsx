import { useCallback, useEffect, useRef, useState } from 'react'
import { Chess } from 'chess.js'
import { Link, useSearchParams } from 'react-router-dom'
import type { Puzzle } from '@shared/api'
import { PUZZLE_OPENINGS, type Collection } from '@shared/puzzles'
import { api } from '../api'
import { comesBack, useEffort } from '../comes-back'
import { playSound } from '../audio'
import { useApp } from '../state'
import { Turn } from '../components/Turn'
import { Board } from '../components/Board'
import { PuzzleNotes } from '../components/PuzzleNotes'
import { Empty, THEME_GROUPS } from '../components/ui'

export function Puzzles() {
  const { progress, setProgress } = useApp()
  const [params, setParams] = useSearchParams()
  const theme = params.get('theme') ?? ''
  const review = params.get('review') === '1'
  const collection = params.get('collection') ?? ''
  const opening = params.get('opening') ?? ''
  const level = params.get('level') ?? ''
  const long = params.get('long') === '1'
  const [mine, setMine] = useState<Collection[]>([])
  /** Set while Stockfish looks at a move that is not the solution. */
  const [checking, setChecking] = useState(false)
  /** A move that was as good as the solution. */
  const [also, setAlso] = useState<string | null>(null)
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
      const p = await api('puzzles:next', { theme: theme || undefined, opening: opening || undefined, level: level === 'easier' || level === 'harder' ? level : undefined, long, collection: collection || undefined, review, skip })
      if (r !== request.current) return
      setError(''); setMessage(''); setLast(null); setPly(0); setState('waiting'); setPuzzle(p); setDue(null); setHinted(false); setAlso(null); setChecking(false)
      failed.current = false
      if (!p) return
      setFen(p.fen)
      timer.current = window.setTimeout(() => {
        const g = new Chess(p.fen)
        g.move(p.moves[0])
        setFen(g.fen()); setLast(p.moves[0]); setPly(1); setState('solving'); effort.begin()
      }, 600)
    } catch (e) { setError((e as Error).message) }
  }, [theme, review, collection, opening, level, long])
  useEffect(() => { api('collections:list').then(setMine).catch(() => {}) }, [])
  useEffect(() => { void load(); return () => { clearTimeout(timer.current); request.current++ } }, [load])

  const record = async (solved: boolean, hints = 0) => {
    if (!puzzle) return
    const r = await api('puzzles:record', { id: puzzle.id, solved, ms: effort.ms(), ...(hints ? { hints } : {}), ...(solved ? {} : { idea: ply > 1 }) })
    setProgress(r.progress); setDue(r.due)
  }
  const save = (solved: boolean, hints = 0) => { record(solved, hints).catch((e) => setError(`This answer could not be saved. ${(e as Error).message}`)) }
  const miss = (hints = 0) => { if (!failed.current) { failed.current = true; save(false, hints) } }
  const finish = (shown: boolean) => { if (puzzle) api('practice:finish', { ref: puzzle.id, tries: effort.tries(), ms: effort.ms(), shown }).catch((e) => setError((e as Error).message)) }
  const hint = () => { setHinted(true); miss(1) }

  const onMove = async (uci: string) => {
    if (!puzzle || checking) return
    const g = new Chess(fen)
    g.move(uci)
    if (uci !== puzzle.moves[ply] && !g.isCheckmate()) {
      const [f, l, r] = [fen, last, request.current]
      setFen(g.fen()); setLast(uci); setMessage(''); setChecking(true)
      // Another move may be just as good, so ask Stockfish before calling it wrong.
      const good = await api('puzzles:check', { id: puzzle.id, ply, uci }).catch(() => false)
      if (r !== request.current) return
      setChecking(false)
      if (good) {
        setAlso(g.history().at(-1)!)
        setState('solved')
        playSound('correct')
        if (!failed.current) save(true)
        return finish(false)
      }
      effort.miss()
      miss()
      playSound('wrong')
      setMessage('That is not it. Look again at checks, captures and threats.')
      timer.current = window.setTimeout(() => { setFen(f); setLast(l) }, 700)
      return
    }
    setFen(g.fen()); setLast(uci); setMessage('')
    if (g.isCheckmate() || ply + 1 >= puzzle.moves.length) {
      setState('solved')
      playSound('correct', 0.15)
      if (!failed.current) save(true)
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
  const me = puzzle ? (puzzle.fen.split(' ')[1] === 'w' ? 'b' : 'w') : 'w'
  const over = state === 'solved' || state === 'shown'
  /** Changes some filters and keeps the others. */
  const filter = (change: Record<string, string>) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(change)) if (v) next.set(k, v); else next.delete(k)
    setParams(next)
  }
  return (
    <div className="table">
      <div>{puzzle ? <Board fen={fen} orientation={me === 'w' ? 'white' : 'black'} movable={state === 'solving' && !checking ? me : null} onMove={(u) => void onMove(u)} lastMove={last} highlight={hinted && state === 'solving' ? [puzzle.moves[ply].slice(0, 2)] : []} /> : puzzle === null && (
        <Empty title={review ? 'Nothing to review right now' : collection ? 'There are no puzzles here' : 'You have tried every puzzle like this'}>
          <p>{review ? 'Puzzles you miss come back the next day or soon after, then after longer breaks the better you remember them.' : collection ? 'Save puzzles to this collection after you solve them.' : 'Choose something else, or remove a filter.'}</p>
          <button className="btn" onClick={() => setParams({})}>Solve a mix at your level</button>
        </Empty>
      )}</div>
      <aside className="side panel">
        <div className="panel-head">
          <div className="row"><h1 className="grow">Puzzles</h1><Link className="btn sm" to="/puzzles/collections">Collections</Link></div>
          <div className="accuracy">
            <div><span className="small muted">Your rating</span><div className="value num" data-testid="puzzle-rating">{progress.puzzleRating}</div></div>
            <div><span className="small muted">Solved</span><div className="value num">{progress.puzzlesSolved}</div></div>
          </div>
          <label className="field">Practice
            <select value={review ? 'review' : collection ? `collection:${collection}` : theme} onChange={(e) => { const v = e.target.value; if (v === 'review') setParams({ review: '1' }); else if (v.startsWith('collection:')) setParams({ collection: v.slice(11) }); else filter({ theme: v, review: '', collection: '' }) }}>
              <option value="">A mix at your level</option>
              <option value="review">Missed puzzles to review ({progress.puzzlesDue})</option>
              {Object.entries(THEME_GROUPS).map(([group, themes]) => <optgroup key={group} label={group}>{Object.entries(themes).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</optgroup>)}
              {mine.length > 0 && <optgroup label="Your collections">{mine.map((c) => <option key={c.id} value={`collection:${c.id}`}>{c.name} ({c.puzzles.length})</option>)}</optgroup>}
            </select>
          </label>
          {!review && !collection && <>
            <div className="row" style={{ gap: 10 }}>
              <label className="field grow" style={{ minWidth: 0 }}>Opening
                <select value={opening} onChange={(e) => filter({ opening: e.target.value })}><option value="">Any</option>{Object.entries(PUZZLE_OPENINGS).map(([k, [name]]) => <option key={k} value={k}>{name}</option>)}</select>
              </label>
              <label className="field grow" style={{ minWidth: 0 }}>Difficulty
                <select value={level} onChange={(e) => filter({ level: e.target.value })}><option value="easier">Easier</option><option value="">Your level</option><option value="harder">Harder</option></select>
              </label>
            </div>
            <label className="row small" style={{ gap: 8 }}><input type="checkbox" checked={long} onChange={(e) => filter({ long: e.target.checked ? '1' : '' })} />Only with three moves or more to find</label>
          </>}
        </div>
        <div className="panel-body" aria-live="polite">
          {error && <div className="note bad" role="alert">{error}</div>}
          {puzzle && (
            <>
              {!over && <Turn side={me}>Find the best move for {me === 'w' ? 'White' : 'Black'}.</Turn>}
              {state === 'solved' && <div className="note good"><b>Solved.</b>{also && `${also} is as good as the solution. `}{failed.current ? `You needed another try or a hint. ${comesBack(due)}` : review ? comesBack(due) : 'On the first try.'}</div>}
              {state === 'shown' && <div className="note info">Here is the solution. {comesBack(due)}</div>}
              {checking && <div className="note" role="status">Checking your move…</div>}
              {message && <div className={`note ${message.startsWith('Good') ? 'info' : 'bad'}`}>{message}</div>}
              {over && <PuzzleNotes puzzle={puzzle} />}
            </>
          )}
        </div>
        {puzzle && <div className="panel-foot">
          {over ? <button className="btn primary lg block" onClick={() => load(puzzle.id)}>Next puzzle</button> : <><button className="btn" disabled={state !== 'solving' || hinted || checking} onClick={hint}>Hint</button><button className="btn" disabled={state !== 'solving' || checking} onClick={show}>Show solution</button></>}
        </div>}
      </aside>
    </div>
  )
}
