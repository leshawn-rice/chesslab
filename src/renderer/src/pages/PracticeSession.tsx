import { useCallback, useEffect, useRef, useState } from 'react'
import { Chess } from 'chess.js'
import { Link, useSearchParams } from 'react-router-dom'
import type { How, SessionItem, SessionMode } from '@shared/api'
import { AREAS, type Area } from '@shared/insights'
import { describeDetail, type DetailKey } from '@shared/weakness'
import { cardId } from '@shared/practice'
import { api } from '../api'
import { comesBack, useEffort } from '../comes-back'
import { CLOSE_ENOUGH, lossOf } from '../better'
import { playSound, prepare } from '../audio'
import { useApp } from '../state'
import { Turn } from '../components/Turn'
import { Board, type Arrow } from '../components/Board'
import { Speak } from '../components/Speak'
import { PuzzleNotes } from '../components/PuzzleNotes'
import { Back, Empty } from '../components/ui'

const TITLES: Record<SessionMode, string> = { daily: "Today's practice", mistakes: 'Fix your mistakes', weak: 'Weak spots', gifts: 'Punish their mistakes' }

export function PracticeSession() {
  const [params] = useSearchParams()
  const mode = (Object.keys(TITLES) as SessionMode[]).find((m) => m === params.get('mode')) ?? 'daily'
  const area = (Object.keys(AREAS) as Area[]).find((a) => a === params.get('area'))
  const detail = (params.get('detail') ?? undefined) as DetailKey | undefined
  const [items, setItems] = useState<SessionItem[] | null>(null)
  const [at, setAt] = useState(0)
  const [results, setResults] = useState<boolean[]>([])
  const [error, setError] = useState('')
  const start = useCallback(() => {
    setItems(null); setAt(0); setResults([]); setError('')
    api('practice:session', { mode, area, detail }).then(setItems).catch((e) => setError(e.message))
  }, [mode, area, detail])
  useEffect(start, [start])

  if (error) return <div className="page"><Back to="/practice" label="Practice" /><div className="note bad" role="alert">{error}</div></div>
  if (!items) return <div className="page faint">Loading…</div>
  const title = detail ? describeDetail(detail).label : area ? AREAS[area].label : TITLES[mode]
  const item = items[at]
  if (!item) {
    const right = results.filter(Boolean).length
    return (
      <div className="page narrow" style={{ paddingTop: 40 }}>
        <Empty piece="wN" title={items.length ? 'Practice complete' : 'Nothing to practice here right now'}>
          <p>{items.length ? `${right} of ${items.length} right on the first try.${right < items.length ? ' The ones you missed will come back soon.' : ''}` : 'Mistakes come back soon after you miss them, then less often the better you remember them.'}</p>
          <div className="row wrap" style={{ justifyContent: 'center' }}>
            {items.length > 0 && mode !== 'mistakes' && mode !== 'gifts' && <button className="btn primary" onClick={start}>Practice more</button>}
            <Link className="btn" to="/practice">Back to Practice</Link>
          </div>
        </Empty>
      </div>
    )
  }
  const shared = {
    head: (
      <div className="panel-head">
        <div><Back to="/practice" label="Practice" /><div className="row"><h1 className="grow">{title}</h1><span className="small muted num">{at + 1} of {items.length}</span></div></div>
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
function useItem(ref: string, save: (ok: boolean, how: How) => Promise<string | null>, onResult: (ok: boolean) => void) {
  const [error, setError] = useState('')
  const [due, setDue] = useState<string | null>(null)
  const effort = useEffort()
  const outcome = useRef<boolean | null>(null)
  const timer = useRef(0)
  const gone = useRef(false)
  useEffect(() => { gone.current = false; return () => { gone.current = true; clearTimeout(timer.current) } }, [])
  const settle = (ok: boolean, how: How = {}) => {
    if (outcome.current !== null) return
    outcome.current = ok
    onResult(ok)
    save(ok, { ms: effort.ms(), ...how }).then((d) => { if (!gone.current) setDue(d) }).catch((e) => { if (!gone.current) setError(`This answer could not be saved. ${e.message}`) })
  }
  const later = (fn: () => void, ms: number) => { clearTimeout(timer.current); timer.current = window.setTimeout(fn, ms) }
  /** Once it is over: how many wrong tries it took, and whether the answer was shown. */
  const finish = (shown: boolean) => { api('practice:finish', { ref, tries: effort.tries(), ms: effort.ms(), shown }).catch(() => {}) }
  return { settle, later, gone, outcome, error, setError, due, effort, finish }
}

function PuzzleItem({ item: { puzzle, why, review }, head, onResult, onNext }: ItemProps<'puzzle'>) {
  const { setProgress } = useApp()
  const { settle, later, gone, outcome, error, due, effort, finish } = useItem(puzzle.id, async (solved, how) => {
    const r = await api('puzzles:record', { id: puzzle.id, solved, ...how })
    setProgress(r.progress)
    return r.due
  }, onResult)
  const [hinted, setHinted] = useState(false)
  const [ply, setPly] = useState(0)
  const [wrong, setWrong] = useState<string | null>(null)
  const [state, setState] = useState<State>('waiting')
  useEffect(() => later(() => { setPly(1); setState('solving'); effort.begin() }, 600), [])
  const game = new Chess(puzzle.fen)
  puzzle.moves.slice(0, ply).forEach((m) => game.move(m))
  const real = game.fen()
  const mine = puzzle.fen.split(' ')[1] === 'w' ? 'b' : 'w'
  /** A move other than the solution that is right too: checkmate, or one as good. */
  const mate = useRef<string | null>(null)
  const [checking, setChecking] = useState(false)
  if (wrong) game.move(wrong)

  const onMove = async (uci: string) => {
    const g = new Chess(real)
    g.move(uci)
    if (g.isCheckmate() && uci !== puzzle.moves[ply]) { mate.current = uci; setWrong(uci); setState('solved'); playSound('correct', 0.15); settle(true); return finish(false) }
    if (uci !== puzzle.moves[ply]) {
      setWrong(uci); setChecking(true)
      const good = await api('puzzles:check', { id: puzzle.id, ply, uci }).catch(() => false)
      if (gone.current) return
      setChecking(false)
      if (good) { mate.current = uci; setState('solved'); playSound('correct'); settle(true); return finish(false) }
    }
    if (uci !== puzzle.moves[ply]) { effort.miss(); settle(false, { idea: ply > 1 }); setWrong(uci); playSound('wrong', 0.15); return later(() => setWrong(null), 700) }
    setPly(ply + 1); setHinted(false)
    if (ply + 1 >= puzzle.moves.length) { setState('solved'); playSound('correct', 0.15); settle(true); return finish(false) }
    later(() => setPly(ply + 2), 500)
  }
  const show = () => {
    settle(false, { idea: ply > 1 }); finish(true); setState('shown'); setWrong(null)
    const step = (n: number) => { setPly(n); if (n < puzzle.moves.length) later(() => step(n + 1), 800) }
    step(ply + 1)
  }
  const over = state === 'solved' || state === 'shown'
  return (
    <div className="table">
      <div><Board fen={game.fen()} orientation={mine === 'w' ? 'white' : 'black'} movable={state === 'solving' && !wrong && game.turn() === mine ? mine : null} onMove={onMove} lastMove={wrong ?? puzzle.moves[ply - 1]} highlight={hinted && state === 'solving' && !wrong ? [puzzle.moves[ply].slice(0, 2)] : []} /></div>
      <aside className="side panel">
        {head}
        <div className="panel-body">
        <p className="small muted">{review ? why : `Chosen for: ${why}`}</p>
        {!over && <Turn side={mine}>Find the best move for {mine === 'w' ? 'White' : 'Black'}.</Turn>}
        <Feedback state={state} first={outcome.current === true} due={due} wrong={!!wrong && !mate.current && !checking} going={ply > 1} />
        {error && <div className="note bad" role="alert">{error}</div>}
        {checking && <div className="note" role="status">Checking your move…</div>}
        {over && <PuzzleNotes puzzle={puzzle} />}
        </div>
        <div className="panel-foot">{over ? <button className="btn primary lg block" onClick={onNext}>Next</button> : <><button className="btn" disabled={state !== 'solving' || hinted} onClick={() => { setHinted(true); settle(false, { hints: 1, idea: ply > 1 }) }}>Hint</button><button className="btn" disabled={state !== 'solving'} onClick={show}>Show solution</button></>}</div>
      </aside>
    </div>
  )
}

function Feedback({ state, first, wrong, going, due }: { state: State; first: boolean; due: string | null; wrong: boolean; going?: boolean }) {
  return (
    <div aria-live="polite">
      {state === 'solved' && <div className="note good"><b>Correct.</b>{first ? 'On the first try.' : `You needed another try or a hint. ${comesBack(due)}`}</div>}
      {state === 'shown' && <div className="note info">Here is the answer. {comesBack(due)}</div>}
      {state === 'solving' && (wrong ? <div className="note bad">That is not it. Look again at checks, captures and threats.</div> : going && <div className="note info">Good. Keep going.</div>)}
    </div>
  )
}

function MistakeItem({ item: { slip, why, gameId, opponent, date, color }, head, onResult, onNext }: ItemProps<'mistake'>) {
  const ref = cardId.mistake(gameId, slip.ply)
  const { settle, later, gone, outcome, error, setError, due, effort, finish } = useItem(ref, async (ok, how) => (await api('practice:record', { kind: 'mistake', ref, themes: [slip.area], ok, ...how })).due, onResult)
  useEffect(() => effort.begin(), [])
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
        good = (await lossOf(slip.fen, uci, slip.before)) < CLOSE_ENOUGH
      } catch (e) {
        if (!gone.current) { setError((e as Error).message); setTried(null); setThinking(false) }
        return
      }
      if (gone.current) return
      setThinking(false)
    }
    if (!good) effort.miss()
    settle(good)
    playSound(good ? 'correct' : 'wrong', 0.15)
    if (good) { setState('solved'); finish(false) }
    else later(() => setTried(null), 900)
  }
  const show = () => { settle(false); finish(true); setTried(null); setState('shown') }
  const over = state !== 'solving'
  const spoken = [`${slip.bestSan} was the strongest move.`, why.best, why.yours].filter(Boolean).join(' ')
  useEffect(() => prepare([spoken]), [spoken])
  const arrows: Arrow[] = state === 'shown' ? [{ from: slip.bestUci.slice(0, 2), to: slip.bestUci.slice(2, 4) }] : []
  return (
    <div className="table">
      <div><Board fen={game.fen()} orientation={color === 'w' ? 'white' : 'black'} movable={!over && !tried ? color : null} onMove={(u) => void onMove(u)} lastMove={tried ?? slip.previous} arrows={arrows} /></div>
      <aside className="side panel">
        {head}
        <div className="panel-body">
        <Turn side={color}>Find a better move for {color === 'w' ? 'White' : 'Black'}.</Turn>
        {slip.gift && <p><b>{color === 'w' ? 'Black' : 'White'} has just made a mistake.</b> Find what it offers.</p>}
        <p className="muted">From your game against {opponent} on {new Date(date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}. You played {slip.san}.</p>
        {thinking ? <div className="note">Checking your move…</div> : <Feedback state={state} first={outcome.current === true} due={due} wrong={!!tried} />}
        {error && <div className="note bad" role="alert">{error}</div>}
        {over && <div className="note" data-testid="why"><b>{slip.bestSan} was the strongest move.</b>{why.best}<p style={{ marginTop: why.best ? 8 : 0 }}>{why.yours}</p></div>}
        {over && <Speak text={spoken} />}
        </div>
        <div className="panel-foot">
          {over ? <><button className="btn primary lg block" onClick={onNext}>Next</button><Link className="btn quiet" to={`/review/${gameId}`}>See the whole game</Link></> : <button className="btn block" disabled={!!tried} onClick={show}>Show answer</button>}
        </div>
      </aside>
    </div>
  )
}
