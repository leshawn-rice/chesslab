import { useEffect, useMemo, useRef, useState } from 'react'
import { Chess } from 'chess.js'
import { ArrowLeft, ArrowRight, Check, Lightbulb, RotateCcw } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { youtubeId, type Step } from '@shared/content'
import { inTables, slip, type TableResult } from '@shared/tablebase'
import { closeToBest, standing } from '@shared/review'
import { api } from '../api'
import { audioSettings, playSound, prepare } from '../audio'
import { spokenReplies, spokenStep } from '../lesson-voice'
import { useDrill } from '../drill'
import { useApp } from '../state'
import { Board, type Arrow } from '../components/Board'
import { draftOfStep } from '@shared/notebook'
import { AddToNotebook } from '../components/AddToNotebook'
import { Speak } from '../components/Speak'
import { Turn } from '../components/Turn'
import { Back, Empty, Prose, THEMES } from '../components/ui'
import { GameStudy } from './GameStudy'

type StepOf<T extends Step['type']> = Extract<Step, { type: T }>
const toArrows = (a: string[]): Arrow[] => a.map((x) => ({ from: x.slice(0, 2), to: x.slice(2) }))
const side = (s: { view?: 'white' | 'black'; fen?: string }) => s.view ?? (s.fen?.split(' ')[1] === 'b' ? 'black' : 'white')

export function LessonPage() {
  const { id } = useParams()
  const { courses, progress, setProgress, settings } = useApp()
  const { voice, voiceOn, voiceAuto, voiceSpeed } = audioSettings(settings)
  const navigate = useNavigate()
  const course = courses.find((c) => c.lessons.some((l) => l.id === id))
  const lesson = course?.lessons.find((l) => l.id === id)
  const saved = lesson ? progress.lessons[lesson.id] : undefined
  const [step, setStep] = useState(0)
  const [ready, setReady] = useState(false)
  const [finished, setFinished] = useState(false)
  useEffect(() => {
    setStep(saved && !saved.done && lesson ? Math.min(saved.step, lesson.steps.length - 1) : 0)
    setFinished(false)
    // Only when a different lesson opens; saving progress must not move the learner.
  }, [id])
  const current = lesson?.steps[step]
  useEffect(() => setReady(current?.type === 'text' || current?.type === 'video'), [current])

  // The next two steps, or the start of the next lesson, are made ready while this one is read.
  useEffect(() => {
    if (!course || !lesson || !current) return
    const next = course.lessons[course.lessons.indexOf(lesson) + 1]
    const coming = [...lesson.steps.slice(step + 1), ...(next?.steps ?? [])].slice(0, 2).map(spokenStep)
    prepare([spokenStep(current)], [coming[0], ...spokenReplies(current), ...coming.slice(1)].filter(Boolean))
  }, [current, voice, voiceOn, voiceAuto, voiceSpeed])

  // Continue goes away with its step, so the focus moves to the text of the next one.
  const shown = useRef('')
  useEffect(() => {
    if (shown.current === id && document.activeElement === document.body) document.querySelector<HTMLElement>(finished ? 'main h1' : 'main .panel-body')?.focus({ preventScroll: true })
    shown.current = id ?? ''
  }, [step, finished])

  if (!course || !lesson || !current) return <div className="page"><Empty title="That lesson does not exist"><Link className="btn" to="/learn">All lessons</Link></Empty></div>

  const go = async (n: number) => {
    const done = n >= lesson.steps.length
    if (done) { setFinished(true); playSound('complete') }
    else setStep(n)
    setProgress(await api('lesson:save', { id: lesson.id, step: done ? 0 : n, done }))
  }
  if (finished) {
    const next = course.lessons[course.lessons.indexOf(lesson) + 1]
    const done = course.lessons.filter((l) => l === lesson || progress.lessons[l.id]?.done).length
    return (
      <div className="page narrow" style={{ paddingTop: 40 }}>
        <div className="card empty">
          <span className="badge lg green" aria-hidden><Check size={40} strokeWidth={2.5} /></span>
          <h1 tabIndex={-1}>Lesson complete</h1>
          <p>You finished {lesson.title}. That is {done} of {course.lessons.length} in {course.title}.</p>
          <div className="row wrap" style={{ justifyContent: 'center', marginTop: 8 }}>
            {next ? <button className="btn primary lg" onClick={() => navigate(`/lesson/${next.id}`)}>Next: {next.title}</button> : <Link className="btn primary lg" to="/play">Play a game</Link>}
            {lesson.practice && <Link className="btn lg" to={`/puzzles?theme=${lesson.practice}`}>Practice: {THEMES[lesson.practice] ?? lesson.practice}</Link>}
            {lesson.playOut && <PlayOut id={lesson.playOut} />}
          </div>
          <Link className="small" to={`/course/${course.id}`}>Back to {course.title}</Link>
        </div>
      </div>
    )
  }
  const last = step === lesson.steps.length - 1
  const footer = (
    <div className="row">
      <button className="btn quiet" disabled={step === 0} onClick={() => go(step - 1)}><ArrowLeft size={16} /> Back</button>
      <span className="grow" />
      {!ready && <button className="btn quiet" onClick={() => go(step + 1)}>Skip</button>}
      <button className="btn primary" disabled={!ready} onClick={() => go(step + 1)}>{last ? 'Finish' : 'Continue'} <ArrowRight size={16} /></button>
    </div>
  )
  const head = (
    <>
      <div><Back to={`/course/${course.id}`} label={course.title} /><h1>{lesson.title}</h1>{step === 0 && lesson.objective && <p className="small muted">You will learn to {lesson.objective}.</p>}</div>
      {lesson.steps.length > 1 && <div className="ticks" role="progressbar" aria-label="Lesson progress" aria-valuenow={step + 1} aria-valuemax={lesson.steps.length} aria-valuetext={`Step ${step + 1} of ${lesson.steps.length}`} title={`Step ${step + 1} of ${lesson.steps.length}`}>
        {lesson.steps.map((_, i) => <i key={i} className={i < step ? 'past' : i === step ? 'now' : ''} />)}
      </div>}
    </>
  )
  const draft = () => draftOfStep(current, lesson.steps.length > 1 ? `${lesson.title}, step ${step + 1}` : lesson.title, lesson.id)
  // The first answer to each step helps find what to practice.
  const onAnswer = (ok: boolean, part?: number) => {
    const area = ({ openings: 'opening', middlegame: 'middlegame', strategy: 'middlegame', endgames: 'endgame' } as Partial<Record<string, string>>)[course.area]
    const themes = [...new Set([lesson.practice, ...lesson.themes, area].filter((t): t is string => !!t))]
    void api('practice:record', { kind: 'lesson', ref: `${lesson.id}:${step}${part === undefined ? '' : `.${part}`}`, themes, ok }).catch(console.error)
  }
  const foot = <>{footer}{(current.type === 'game' || ('fen' in current && current.fen)) && <AddToNotebook key={`${lesson.id}-${step}`} make={() => draft()!} />}</>
  const props = { onAnswer, key: `${lesson.id}-${step}`, onReady: () => setReady(true), head, footer: foot }
  if (current.type === 'video') return <VideoStep {...props} key={props.key} step={current} />
  if (current.type === 'game') return <GameStudy {...props} key={props.key} step={current} />
  if (current.type === 'move') return <MoveStep {...props} key={props.key} step={current} />
  if (current.type === 'play') return <PlayStep {...props} key={props.key} step={current} />
  if (current.type === 'choice') return <ChoiceStep {...props} key={props.key} step={current} />
  return <TextStep {...props} key={props.key} step={current} />
}

/** Starts the practice position that goes with a lesson, against the computer. */
function PlayOut({ id }: { id: string }) {
  const { startPosition } = useDrill()
  const [error, setError] = useState('')
  const start = async () => {
    const position = (await api('practice:content')).positions.find((p) => p.id === id)
    if (!position) throw new Error('That practice position does not exist.')
    await startPosition(position)
  }
  return <button className="btn lg" onClick={() => start().catch((e) => setError(e.message))}>{error || 'Play it out'}</button>
}

interface StepProps<T extends Step['type']> { step: StepOf<T>; onReady(): void; onAnswer(ok: boolean): void; head: React.ReactNode; footer: React.ReactNode }

export function Layout({ board, head, footer, children }: { board?: React.ReactNode; head: React.ReactNode; footer: React.ReactNode; children: React.ReactNode }) {
  const panel = (
    <>
      <div className="panel-head">{head}</div>
      <div className="panel-body" tabIndex={-1}>{children}</div>
      <div className="panel-foot">{footer}</div>
    </>
  )
  if (!board) return <div className="page narrow"><div className="card flush">{panel}</div></div>
  return <div className="table"><div>{board}</div><aside className="side panel">{panel}</aside></div>
}

function TextStep({ step, head, footer }: StepProps<'text'>) {
  return (
    <Layout head={head} footer={footer} board={step.fen && <Board fen={step.fen} orientation={side(step)} arrows={toArrows(step.arrows)} highlight={step.highlight} />}>
      {step.title && <h2 className="h3">{step.title}</h2>}
      <Prose md={step.md} />
      <Speak text={spokenStep(step)} />
    </Layout>
  )
}

function VideoStep({ step, head, footer }: StepProps<'video'>) {
  const offline = useApp().settings.offline === 'on'
  return (
    <div className="page" style={{ maxWidth: 940, gap: 18 }}>
      <div className="stack">{head}</div>
      {offline ? <div className="note info">Videos come from YouTube, and Internet is off under <Link to="/settings/privacy">Privacy in Settings</Link>.</div> : <div className="video">
        <iframe
          title={step.title}
          src={`https://www.youtube-nocookie.com/embed/${youtubeId(step.url)}?rel=0&modestbranding=1&playsinline=1&iv_load_policy=3&start=${step.start ?? 0}`}
          allow="encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
        />
      </div>}
      <div className="stack">
        <h2 className="h3">{step.title}</h2>
        <p className="muted">{step.creator}. {step.description}</p>
        {step.watchFor.length > 0 && <div className="note"><b>Watch for</b><ul style={{ margin: '4px 0 0', paddingLeft: 20 }}>{step.watchFor.map((w) => <li key={w}>{w}</li>)}</ul></div>}
        <p className="small faint">Streams from YouTube and needs an internet connection.</p>
      </div>
      {footer}
    </div>
  )
}

function ChoiceStep({ step, onReady, onAnswer, head, footer }: StepProps<'choice'>) {
  const [picked, setPicked] = useState<number[]>([])
  const solved = picked.includes(step.answer)
  const pick = (i: number) => { playSound(i === step.answer ? 'correct' : 'wrong'); if (!picked.length) onAnswer(i === step.answer); setPicked((p) => [...p, i]); if (i === step.answer) onReady() }
  return (
    <Layout head={head} footer={footer} board={step.fen && <Board fen={step.fen} orientation={side(step)} arrows={toArrows(step.arrows)} highlight={step.highlight} />}>
      <p className="prose">{step.prompt}</p>
      {step.options.map((o, i) => (
        <button key={o} className={`btn option ${picked.includes(i) ? (i === step.answer ? 'right' : 'wrong') : ''}`} disabled={solved || picked.includes(i)} onClick={() => pick(i)}>{o}</button>
      ))}
      <div aria-live="polite">
        {solved ? <div className="note good"><b>Correct.</b>{step.explain}</div> : picked.length > 0 && <div className="note bad">Not quite. Try another answer.</div>}
      </div>
      <Speak text={solved ? `Correct. ${step.explain}` : picked.length ? 'Not quite. Try another answer.' : spokenStep(step)} />
    </Layout>
  )
}

/** What the endgame tables say about a move the lesson did not expect. `fine` when it keeps the result. */
function tableSays(table: TableResult, san: string): { fine: boolean; text: string } | null {
  const m = table.moves.find((x) => x.san === san)
  if (!m) return null
  const lost = slip(table.wdl, m.wdl)
  if (lost === 'same') return { fine: true, text: `${san} ${table.wdl === 2 ? 'also wins' : table.wdl === -2 ? 'does not change the result' : 'also holds the draw'}. Look for the move this lesson is about.` }
  return { fine: false, text: { 'win to draw': `${san} lets your opponent draw.`, 'win to loss': `${san} loses, and you were winning.`, 'draw to loss': `${san} loses, and you could hold a draw.` }[lost] }
}

/** Whether a move the lesson did not expect is good all the same: from the endgame tables when they know, then from the lesson's own list, and otherwise from Stockfish. Null when nothing can tell. */
async function judge(before: string, after: string, san: string, mating: boolean, listed: boolean): Promise<{ fine: boolean; text?: string } | null> {
  const good = { fine: true, text: `${san} is a good move too, but it is not the idea of this lesson. Look for another one.` }
  try {
    const table = inTables(before) ? await api('table:look', before).catch(() => null) : null
    const said = table && tableSays(table, san)
    if (said) return said
    if (listed) return good
    if (mating) return null
    const [was, now] = [await api('engine:hint', before), await api('engine:hint', after)]
    return closeToBest(was, now, before.split(' ')[1] as 'w' | 'b') ? good : { fine: false }
  } catch { return listed ? good : null }
}

function MoveStep({ step, onReady, onAnswer, head, footer }: StepProps<'move'>) {
  const [fen, setFen] = useState(step.fen)
  const [ply, setPly] = useState(0)
  const [last, setLast] = useState<string | null>(null)
  const [note, setNote] = useState<{ kind: 'good' | 'bad' | 'info'; text: string } | null>(null)
  const [done, setDone] = useState(false)
  const timer = useRef(0)
  const answered = useRef(false)
  const moved = useRef(0)
  useEffect(() => () => { clearTimeout(timer.current); moved.current++ }, [])

  const onMove = (uci: string) => {
    const g = new Chess(fen)
    const m = g.move(uci)
    const alternative = ply === 0 && step.accept.includes(m.san)
    // Any checkmate is a right answer, even one the author did not list.
    const right = m.san === step.line[ply] || alternative || g.isCheckmate()
    const answer = (ok: boolean) => { if (!answered.current) { answered.current = true; onAnswer(ok) } }
    if (right) answer(true)
    setFen(g.fen())
    setLast(uci)
    if (!right) {
      const [backFen, backLast] = [fen, last]
      const known = ply === 0 ? step.wrong[m.san] : undefined
      const turn = ++moved.current
      setNote({ kind: 'info', text: 'Checking your move…' })
      const shown = new Promise((r) => { timer.current = window.setTimeout(r, 900) })
      void judge(fen, g.fen(), m.san, step.line.some((x) => x.endsWith('#')), ply === 0 && step.good.includes(m.san)).then(async (said) => {
        if (turn !== moved.current) return
        if (!said?.fine) answer(false)
        playSound(said?.fine ? 'move' : 'wrong', 0.15)
        setNote({ kind: said?.fine ? 'info' : 'bad', text: known ?? said?.text ?? `${m.san} is legal, but it is not the move we are looking for.` })
        await shown
        if (turn === moved.current) { setFen(backFen); setLast(backLast) }
      })
      return
    }
    if (alternative || g.isCheckmate() || ply + 1 >= step.line.length) {
      playSound('correct', 0.15)
      setDone(true)
      setNote({ kind: 'good', text: step.explain })
      onReady()
      return
    }
    setNote({ kind: 'info', text: step.notes[ply / 2] ?? 'Good. Keep going.' })
    timer.current = window.setTimeout(() => {
      const reply = g.move(step.line[ply + 1])
      setFen(g.fen())
      setLast(reply.lan)
      setPly(ply + 2)
    }, 600)
  }
  const mine = step.fen.split(' ')[1] as 'w' | 'b'
  return (
    <Layout head={head} footer={footer} board={<Board fen={fen} orientation={side(step)} movable={done ? null : mine} onMove={onMove} lastMove={last} arrows={ply === 0 && !last ? toArrows(step.arrows) : []} highlight={step.highlight} />}>
      <p className="prose">{step.prompt}</p>
      <Turn side={mine} small>You are playing {mine === 'w' ? 'White' : 'Black'}. Drag a piece, click it and then its square, or type the move.</Turn>
      <div aria-live="polite">{note && <div className={`note ${note.kind}`}>{done && <b>Correct.</b>}{note.text}</div>}</div>
      <Speak text={note ? `${done ? 'Correct. ' : ''}${note.text}` : step.prompt} />
      {!done && <button className="btn sm start" onClick={() => setNote({ kind: 'info', text: step.hint })}><Lightbulb size={15} /> Hint</button>}
    </Layout>
  )
}

function PlayStep({ step, onReady, head, footer }: StepProps<'play'>) {
  const mine = step.fen.split(' ')[1] as 'w' | 'b'
  const [moves, setMoves] = useState<string[]>([])
  const [status, setStatus] = useState<{ kind: 'good' | 'bad' | 'info'; text: string } | null>(null)
  const over = status?.kind === 'good' || status?.kind === 'bad'
  const run = useRef(0)
  useEffect(() => { if (over) playSound(status.kind === 'good' ? 'correct' : 'wrong', 0.15) }, [over])
  useEffect(() => () => { run.current++ }, [])
  const fen = useMemo(() => { const g = new Chess(step.fen); moves.forEach((m) => g.move(m)); return g.fen() }, [moves, step.fen])

  const fail = (g: Chess) => g.isStalemate() ? 'Stalemate. The king was not in check but had no legal move, so the game is a draw.' : g.isInsufficientMaterial() ? 'You lost the piece you needed to win.' : g.isGameOver() ? 'The game is a draw.' : null
  const onMove = async (uci: string) => {
    const token = ++run.current
    const g = new Chess(step.fen)
    for (const m of [...moves, uci]) g.move(m)
    setMoves([...moves, uci])
    setStatus(null)
    const holding = step.goal === 'draw'
    if (holding && (g.isDraw() || g.isStalemate())) { setStatus({ kind: 'good', text: 'The game is a draw. You held it.' }); return onReady() }
    if (g.isCheckmate()) { setStatus({ kind: 'good', text: `Checkmate in ${Math.ceil((moves.length + 1) / 2)} moves.` }); return onReady() }
    if (fail(g)) return setStatus({ kind: 'bad', text: fail(g)! })
    if (step.goal === 'promote' && uci.length === 5 && !g.moves({ verbose: true }).some((m) => m.to === uci.slice(2, 4))) { setStatus({ kind: 'good', text: 'Your pawn is a new piece, and it is safe. The rest is a win you already know.' }); return onReady() }
    try {
      const [reply] = await Promise.all([api('engine:hint', g.fen()), new Promise((r) => setTimeout(r, 350))])
      if (token !== run.current || !reply.best) return
      g.move(reply.best)
      setMoves((m) => [...m, reply.best!])
      if (holding) {
        if (g.isCheckmate()) return setStatus({ kind: 'bad', text: 'Checkmate. Start over and try to keep the drawing setup.' })
        const played = moves.length / 2 + 1
        if (!g.isDraw() && played < step.moves) return
        const now = g.isDraw() ? 'level' : standing(await api('engine:hint', g.fen()), mine)
        if (token !== run.current) return
        if (now === 'lost') return setStatus({ kind: 'bad', text: 'You are still on the board, but the position is now lost. Start over and look for the drawing setup.' })
        setStatus({ kind: 'good', text: g.isDraw() ? 'The game is a draw. You held it.' : now === 'winning' ? `You held for ${played} moves, and now you are even winning.` : `You held for ${played} moves and the position is still a draw.` })
        return onReady()
      }
      if (fail(g)) setStatus({ kind: 'bad', text: fail(g)! })
    } catch (e) {
      if (token === run.current) setStatus({ kind: 'bad', text: (e as Error).message })
    }
  }
  const restart = () => { run.current++; setMoves([]); setStatus(null) }
  return (
    <Layout head={head} footer={footer} board={<Board fen={fen} orientation={mine === 'w' ? 'white' : 'black'} movable={over ? null : mine} onMove={onMove} lastMove={moves.at(-1)} />}>
      <p className="prose">{step.prompt}</p>
      <p className="small faint">{Math.ceil(moves.length / 2)} moves played{step.goal === 'draw' && `. Hold for ${step.moves}.`}</p>
      <div aria-live="polite">{status && <div className={`note ${status.kind}`}><b>{status.kind === 'good' ? 'Done.' : status.kind === 'bad' ? 'Try again.' : ''}</b>{status.text}</div>}</div>
      <Speak text={status?.text ?? step.prompt} />
      <div className="row">
        <button className="btn sm" onClick={restart}><RotateCcw size={15} /> Start over</button>
        {!over && <button className="btn sm" onClick={() => setStatus({ kind: 'info', text: step.hint })}><Lightbulb size={15} /> Hint</button>}
      </div>
    </Layout>
  )
}
