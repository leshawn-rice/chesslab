import { useCallback, useEffect, useRef, useState } from 'react'
import { Chess } from 'chess.js'
import { Link, useSearchParams } from 'react-router-dom'
import type { SessionItem, SessionMode } from '@shared/api'
import { AREAS, type Area } from '@shared/insights'
import { cardId } from '@shared/practice'
import { winChance } from '@shared/review'
import { api } from '../api'
import { playSound } from '../audio'
import { useApp } from '../state'
import { Board, type Arrow } from '../components/Board'
import { Speak } from '../components/Speak'
import { Back, Empty, THEMES } from '../components/ui'

const TITLES: Record<SessionMode, string> = { daily: "Today's practice", mistakes: 'Fix your mistakes', weak: 'Weak spots' }

export function PracticeSession() {
  const [params] = useSearchParams()
  const mode = (Object.keys(TITLES) as SessionMode[]).find((m) => m === params.get('mode')) ?? 'daily'
  const area = (Object.keys(AREAS) as Area[]).find((a) => a === params.get('area'))
  const [items, setItems] = useState<SessionItem[] | null>(null)
  const [at, setAt] = useState(0)
  const [results, setResults] = useState<boolean[]>([])
  const [error, setError] = useState('')
  const start = useCallback(() => {
    setItems(null); setAt(0); setResults([]); setError('')
    api('practice:session', { mode, area }).then(setItems).catch((e) => setError(e.message))
  }, [mode, area])
  useEffect(start, [start])

  if (error) return <div className="page"><Back to="/practice" label="Practice" /><div className="note bad" role="alert">{error}</div></div>
  if (!items) return <div className="page faint">Loading…</div>
  const title = area ? AREAS[area].label : TITLES[mode]
  const item = items[at]
  if (!item) {
    const right = results.filter(Boolean).length
    return (
      <div className="page narrow" style={{ paddingTop: 40 }}>
        <Empty piece="wN" title={items.length ? 'Practice complete' : 'Nothing to practice here right now'}>
          <p>{items.length ? `${right} of ${items.length} right on the first try.${right < items.length ? ' The ones you missed will come back tomorrow.' : ''}` : 'Mistakes come back a day after you miss them, then less and less often.'}</p>
          <div className="row wrap" style={{ justifyContent: 'center' }}>
            {items.length > 0 && mode !== 'mistakes' && <button className="btn primary" onClick={start}>Practice more</button>}
            <Link className="btn" to="/practice">Back to Practice</Link>
          </div>
        </Empty>
      </div>
    )
  }
  const shared = {
    head: (
      <div className="panel-head">
        <div><Back to="/practice" label="Practice" /><div className="row"><h2 className="grow">{title}</h2><span className="small muted num">{at + 1} of {items.length}</span></div></div>
        <div className="ticks" aria-hidden>{items.map((_, i) => <i key={i} className={i < results.length ? (results[i] ? 'past' : 'miss') : i === at ? 'now' : ''} />)}</div>
      </div>
    ),
    onResult: (ok: boolean) => setResults((r) => [...r, ok]),
    onNext: () => setAt(at + 1)
  }
  return item.kind === 'puzzle' ? <PuzzleItem key={at} item={item} {...shared} /> : <MistakeItem key={at} item={item} {...shared} />
}

interface ItemProps<K extends SessionItem['kind']> { item: Extract<SessionItem, { kind: K }>; head: React.ReactNode; onResult(ok: boolean): void; onNext(): void }
type State = 'waiting' | 'solving' | 'solved' | 'shown'

/** Reports only the first outcome of an item, and keeps timers from outliving it. */
function useItem(save: (ok: boolean) => Promise<unknown>, onResult: (ok: boolean) => void) {
  const [error, setError] = useState('')
  const outcome = useRef<boolean | null>(null)
  const timer = useRef(0)
  const gone = useRef(false)
  useEffect(() => { gone.current = false; return () => { gone.current = true; clearTimeout(timer.current) } }, [])
  const settle = (ok: boolean) => {
    if (outcome.current !== null) return
    outcome.current = ok
    onResult(ok)
    save(ok).catch((e) => { if (!gone.current) setError(`This answer could not be saved. ${e.message}`) })
  }
  const later = (fn: () => void, ms: number) => { clearTimeout(timer.current); timer.current = window.setTimeout(fn, ms) }
  return { settle, later, gone, outcome, error, setError }
}

function PuzzleItem({ item: { puzzle, why, review }, head, onResult, onNext }: ItemProps<'puzzle'>) {
  const { setProgress } = useApp()
  const { settle, later, outcome, error } = useItem(async (solved) => setProgress(await api('puzzles:record', { id: puzzle.id, solved })), onResult)
  const [ply, setPly] = useState(0)
  const [wrong, setWrong] = useState<string | null>(null)
  const [state, setState] = useState<State>('waiting')
  useEffect(() => later(() => { setPly(1); setState('solving') }, 600), [])
  const game = new Chess(puzzle.fen)
  puzzle.moves.slice(0, ply).forEach((m) => game.move(m))
  const real = game.fen()
  const mine = puzzle.fen.split(' ')[1] === 'w' ? 'b' : 'w'
  const mate = useRef<string | null>(null)
  if (wrong) game.move(wrong)

  const onMove = (uci: string) => {
    const g = new Chess(real)
    g.move(uci)
    if (g.isCheckmate() && uci !== puzzle.moves[ply]) { mate.current = uci; setWrong(uci); setState('solved'); playSound('correct', 0.15); return settle(true) }
    if (uci !== puzzle.moves[ply]) { settle(false); setWrong(uci); playSound('wrong', 0.15); return later(() => setWrong(null), 700) }
    setPly(ply + 1)
    if (ply + 1 >= puzzle.moves.length) { setState('solved'); playSound('correct', 0.15); return settle(true) }
    later(() => setPly(ply + 2), 500)
  }
  const show = () => {
    settle(false); setState('shown'); setWrong(null)
    const step = (n: number) => { setPly(n); if (n < puzzle.moves.length) later(() => step(n + 1), 800) }
    step(ply + 1)
  }
  const over = state === 'solved' || state === 'shown'
  return (
    <div className="table">
      <div><Board fen={game.fen()} orientation={mine === 'w' ? 'white' : 'black'} movable={state === 'solving' && !wrong && game.turn() === mine ? mine : null} onMove={onMove} lastMove={wrong ?? puzzle.moves[ply - 1]} /></div>
      <aside className="side panel">
        {head}
        <div className="panel-body">
        <p className="small muted">{review ? why : `Chosen for: ${why}`}</p>
        {!over && <p className="turn"><i className={mine} aria-hidden /><span>Find the best move for {mine === 'w' ? 'White' : 'Black'}.</span></p>}
        <Feedback state={state} first={outcome.current === true} wrong={!!wrong && !mate.current} going={ply > 1} />
        {error && <div className="note bad">{error}</div>}
        {over && <div className="row wrap" style={{ gap: 6 }}><span className="tag num">Rated {puzzle.rating}</span>{puzzle.themes.map((t) => THEMES[t]).filter(Boolean).map((t) => <span key={t} className="tag">{t}</span>)}</div>}
        </div>
        <div className="panel-foot">{over ? <button className="btn primary lg block" onClick={onNext}>Next</button> : <button className="btn block" disabled={state !== 'solving'} onClick={show}>Show solution</button>}</div>
      </aside>
    </div>
  )
}

function Feedback({ state, first, wrong, going }: { state: State; first: boolean; wrong: boolean; going?: boolean }) {
  return (
    <div aria-live="polite">
      {state === 'solved' && <div className="note good"><b>Correct.</b>{first ? 'On the first try.' : 'You missed it at first, so it will come back tomorrow.'}</div>}
      {state === 'shown' && <div className="note info">Here is the answer. This one will come back tomorrow.</div>}
      {state === 'solving' && (wrong ? <div className="note bad">That is not it. Look again at checks, captures and threats.</div> : going && <div className="note info">Good. Keep going.</div>)}
    </div>
  )
}

function MistakeItem({ item: { slip, gameId, opponent, date, color }, head, onResult, onNext }: ItemProps<'mistake'>) {
  const { settle, later, gone, outcome, error, setError } = useItem((ok) => api('practice:record', { kind: 'mistake', ref: cardId.mistake(gameId, slip.ply), themes: [slip.area], ok }), onResult)
  const [tried, setTried] = useState<string | null>(null)
  const [state, setState] = useState<State>('solving')
  const [thinking, setThinking] = useState(false)
  const game = new Chess(slip.fen)
  if (tried) game.move(tried)

  const onMove = async (uci: string) => {
    setTried(uci); setError('')
    const g = new Chess(slip.fen)
    g.move(uci)
    let good = uci === slip.bestUci || g.isCheckmate()
    if (!good && uci !== slip.uci && !g.isGameOver()) {
      // Another move may be just as good, so ask Stockfish before calling it wrong.
      setThinking(true)
      try {
        const swing = winChance(slip.before) - winChance(await api('engine:hint', g.fen()))
        good = (color === 'w' ? swing : -swing) < 5
      } catch (e) {
        if (!gone.current) { setError((e as Error).message); setTried(null); setThinking(false) }
        return
      }
      if (gone.current) return
      setThinking(false)
    }
    settle(good)
    playSound(good ? 'correct' : 'wrong', 0.15)
    if (good) setState('solved')
    else later(() => setTried(null), 900)
  }
  const show = () => { settle(false); setTried(null); setState('shown') }
  const over = state !== 'solving'
  const arrows: Arrow[] = state === 'shown' ? [{ from: slip.bestUci.slice(0, 2), to: slip.bestUci.slice(2, 4) }] : []
  return (
    <div className="table">
      <div><Board fen={game.fen()} orientation={color === 'w' ? 'white' : 'black'} movable={!over && !tried ? color : null} onMove={(u) => void onMove(u)} lastMove={tried ?? slip.previous} arrows={arrows} /></div>
      <aside className="side panel">
        {head}
        <div className="panel-body">
        <p className="turn"><i className={color} aria-hidden /><span>Find a better move for {color === 'w' ? 'White' : 'Black'}.</span></p>
        <p className="muted">From your game against {opponent} on {new Date(date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}. You played {slip.san}.</p>
        {thinking ? <div className="note">Checking your move…</div> : <Feedback state={state} first={outcome.current === true} wrong={!!tried} />}
        {error && <div className="note bad">{error}</div>}
        {over && <div className="note"><b>{slip.bestSan} was the strongest move.</b>{slip.what}</div>}
        {over && <Speak text={`${slip.bestSan} was the strongest move. ${slip.what}`} />}
        </div>
        <div className="panel-foot">
          {over ? <><button className="btn primary lg block" onClick={onNext}>Next</button><Link className="btn quiet" to={`/review/${gameId}`}>See the whole game</Link></> : <button className="btn block" disabled={!!tried} onClick={show}>Show answer</button>}
        </div>
      </aside>
    </div>
  )
}
