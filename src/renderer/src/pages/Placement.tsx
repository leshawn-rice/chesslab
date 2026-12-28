import { useEffect, useRef, useState } from 'react'
import { Chess } from 'chess.js'
import { ArrowRight } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import type { Puzzle } from '@shared/api'
import { enoughBasics, EXPERIENCE, firstLevel, fromSite, nextLevel, placeResult, QUESTIONS, readPlacement, STEPS, type Experience, type Placement } from '@shared/placement'
import { api } from '../api'
import { botNear } from '../drill'
import { useApp } from '../state'
import { Turn } from '../components/Turn'
import { Board } from '../components/Board'
import { Bar, PageHeader, Segmented } from '../components/ui'

type Stage = 'start' | 'basics' | 'puzzles' | 'done'

export function PlacementPage() {
  const { bots, settings, place } = useApp()
  const navigate = useNavigate()
  const [stage, setStage] = useState<Stage>('start')
  const [experience, setExperience] = useState<Experience | null>(null)
  const [typed, setTyped] = useState('')
  const [site, setSite] = useState<'chesscom' | 'lichess'>('chesscom')
  const [answers, setAnswers] = useState<boolean[]>([])
  const [level, setLevel] = useState(0)
  const [solved, setSolved] = useState(0)
  const [seen, setSeen] = useState<string[]>([])
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null)
  const [result, setResult] = useState<Placement | null>(null)
  const [error, setError] = useState('')
  const stated = experience !== 'new' && /^\d{3,4}$/.test(typed.trim()) ? fromSite(Number(typed), site) : null

  const finish = async (got: boolean[], puzzleLevel: number | null) => {
    const r = placeResult({ at: new Date().toISOString(), answers: got, stated, puzzleLevel })
    try { await place(r); setResult(r); setStage('done') } catch (e) { setError((e as Error).message) }
  }
  const skip = async () => {
    try {
      // Leaving a retake keeps the placement already saved.
      if (!settings.placement) await place({ at: new Date().toISOString(), known: [], missed: [] })
      navigate('/')
    } catch (e) { setError((e as Error).message) }
  }
  const load = async (at: number, skipIds: string[]) => {
    try { setPuzzle(await api('placement:puzzle', { rating: at, skip: skipIds })) } catch (e) { setError((e as Error).message) }
  }
  const begin = () => {
    if (experience === 'new') return void finish([], null)
    setLevel(firstLevel(experience!, stated)); setAnswers([]); setSolved(0); setSeen([]); setStage('basics')
  }
  const answer = (ok: boolean) => {
    const got = [...answers, ok]
    setAnswers(got)
    if (got.length < QUESTIONS.length) return
    if (!enoughBasics(got)) return void finish(got, null)
    setStage('puzzles')
    void load(level, [])
  }
  const puzzleDone = (ok: boolean) => {
    const to = nextLevel(level, solved, ok), ids = [...seen, puzzle!.id]
    setLevel(to); setSolved(solved + 1); setSeen(ids)
    if (solved + 1 >= STEPS.length) return void finish(answers, to)
    void load(to, ids)
  }

  const problem = error && <div className="note bad" role="alert">{error}</div>
  if (stage === 'done' && result?.rating) {
    const near = botNear(bots, result.rating)
    return (
      <div className="page narrow">
        <PageHeader title={`Your starting rating is ${result.rating}`} sub="This is a first estimate. Your first three rated games move it faster than usual, so it soon settles where it belongs." />
        <div className="card stack">
          <p>{result.known.length || result.rating >= 800 ? 'Lessons you seem to know are marked, and you can still open them. Home starts you at the first one that should teach you something.' : 'Home starts you with the first lessons.'}{result.missed.length > 0 && ' It includes the rules you were unsure about.'}</p>
          <div className="row wrap">
            <Link className="btn primary" to="/">Go to Home <ArrowRight size={17} /></Link>
            {answers.length > 0 && <Link className="btn" to={`/play?bot=${near.bot.id}`}>Play a placement game against {near.bot.name}</Link>}
          </div>
        </div>
      </div>
    )
  }
  const quit = <button className="btn quiet" onClick={() => void skip()}>{settings.placement ? 'Cancel' : 'Skip for now'}</button>
  if (stage === 'start') return (
    <div className="page narrow">
      <PageHeader title={readPlacement(settings.placement)?.rating ? 'Find your level again' : 'Welcome to ChessLab'} sub="A few questions and puzzles find the right place for you to start. It takes about five minutes, and nothing gets locked." />
      <div className="stack">
        {EXPERIENCE.map((e) => (
          <button key={e.id} className={`card ${experience === e.id ? 'selected' : ''}`} aria-pressed={experience === e.id} onClick={() => setExperience(e.id)}><b>{e.label}</b><br /><span className="small muted">{e.about}</span></button>
        ))}
      </div>
      {experience && experience !== 'new' && (
        <div className="card stack">
          <label className="field">Your online rating, if you know it
            <input inputMode="numeric" maxLength={4} placeholder="For example, 850" value={typed} onChange={(e) => setTyped(e.target.value)} style={{ maxWidth: 220 }} />
          </label>
          {typed && <Segmented label="Site" value={site} onChange={setSite} options={[['chesscom', 'Chess.com'], ['lichess', 'Lichess']]} />}
        </div>
      )}
      {problem}
      <div className="row wrap"><button className="btn primary" disabled={!experience} onClick={begin}>{experience === 'new' ? 'Start with the basics' : 'Continue'}</button>{quit}</div>
    </div>
  )
  const at = answers.length
  const total = QUESTIONS.length + STEPS.length
  const head = (n: number, title: string) => <><h1>{title}</h1><Bar value={n} max={total} label="Placement progress" /></>
  if (stage === 'basics' && at < QUESTIONS.length) {
    const q = QUESTIONS[at]
    return (
      <div className="table">
        <div><Board fen={q.fen} orientation={q.view ?? 'white'} /></div>
        <div className="side">
          {head(at, `Question ${at + 1} of ${QUESTIONS.length}`)}
          <p className="prose">{q.prompt}</p>
          {q.options.map((o, i) => <button key={o} className="btn option" onClick={() => answer(i === q.answer)}>{o}</button>)}
          <button className="btn quiet option" onClick={() => answer(false)}>I’m not sure</button>
          {problem}
          <div className="side-foot">{quit}</div>
        </div>
      </div>
    )
  }
  if (!puzzle) return <div className="page narrow">{error ? <>{problem}<div className="row">{quit}</div></> : <p className="faint">Loading…</p>}</div>
  return <OnePuzzle key={puzzle.id} puzzle={puzzle} head={head(QUESTIONS.length + solved, `Puzzle ${Math.min(solved + 1, STEPS.length)} of ${STEPS.length}`)} foot={<>{problem}<div className="side-foot">{quit}</div></>} onDone={puzzleDone} />
}

/** One try at a puzzle. The first wrong move ends it. */
function OnePuzzle({ puzzle, head, foot, onDone }: { puzzle: Puzzle; head: React.ReactNode; foot: React.ReactNode; onDone(ok: boolean): void }) {
  const [ply, setPly] = useState(0)
  const [other, setOther] = useState<string | null>(null)
  const [ok, setOk] = useState<boolean | null>(null)
  const timer = useRef(0)
  const later = (fn: () => void, ms: number) => { clearTimeout(timer.current); timer.current = window.setTimeout(fn, ms) }
  useEffect(() => { later(() => setPly(1), 600); return () => clearTimeout(timer.current) }, [])
  const game = new Chess(puzzle.fen)
  puzzle.moves.slice(0, ply).forEach((m) => game.move(m))
  const mine = puzzle.fen.split(' ')[1] === 'w' ? 'b' : 'w'
  const best = puzzle.moves[ply]
  const real = game.fen()
  if (other) game.move(other)
  const end = (right: boolean) => { setOk(right); later(() => onDone(right), right ? 900 : 2000) }
  const onMove = (uci: string) => {
    const g = new Chess(real)
    g.move(uci)
    if (uci !== best) { if (g.isCheckmate()) { setOther(uci); return end(true) } return end(false) }
    setPly(ply + 1)
    if (ply + 1 >= puzzle.moves.length) return end(true)
    later(() => setPly(ply + 2), 500)
  }
  return (
    <div className="table">
      <div><Board fen={game.fen()} orientation={mine === 'w' ? 'white' : 'black'} movable={ok === null && ply > 0 && game.turn() === mine ? mine : null} onMove={onMove} lastMove={other ?? puzzle.moves[ply - 1]} arrows={ok === false && best ? [{ from: best.slice(0, 2), to: best.slice(2, 4), color: '#1f7a4d' }] : []} /></div>
      <div className="side">
        {head}
        <Turn side={mine}>Find the best move for {mine === 'w' ? 'White' : 'Black'}.</Turn>
        <p className="small muted">You get one try. They get harder when you are right and easier when you are not.</p>
        <div aria-live="polite">{ok !== null && <div className={`note ${ok ? 'good' : 'info'}`}>{ok ? 'Correct.' : 'The arrow shows the best move.'}</div>}</div>
        <button className="btn start" disabled={ok !== null || ply === 0 || game.turn() !== mine} onClick={() => end(false)}>I don’t see it</button>
        {foot}
      </div>
    </div>
  )
}
