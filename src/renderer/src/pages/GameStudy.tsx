import { useEffect, useMemo, useRef, useState } from 'react'
import { Chess } from 'chess.js'
import { Lightbulb, Pause, Play } from 'lucide-react'
import { readGame, STOP_KINDS, type GameStep } from '@shared/content'
import { START_FEN } from '@shared/position'
import { api } from '../api'
import { playSound, prepare } from '../audio'
import { Board, type Arrow } from '../components/Board'
import { BoardNav } from '../components/BoardNav'
import { MoveList } from '../components/MoveList'
import { Speak } from '../components/Speak'
import { Prose } from '../components/ui'
import { Layout } from './Lesson'

/** How far each game got, so that looking at something else does not start it over. */
const places = new Map<string, { front: number; asked: number; right: number; missed: number }>()
type Said = { kind: 'good' | 'bad' | 'info'; title?: string; text: string }

/** Plays through a master game and stops at the important moments to ask about them. */
export function GameStudy({ step, onReady, onAnswer, head, footer }: { step: GameStep; onReady(): void; onAnswer(ok: boolean, part: number): void; head: React.ReactNode; footer: React.ReactNode }) {
  const { moves, stops } = useMemo(() => readGame(step), [step])
  const sans = useMemo(() => moves.map((m) => m.san), [moves])
  const [place] = useState(() => places.get(step.moves))
  /** Moves shown so far. Looking back does not change it. */
  const [front, setFront] = useState(place?.front ?? 0)
  const [ply, setPly] = useState(front)
  /** Questions finished. */
  const [asked, setAsked] = useState(place?.asked ?? 0)
  const [score, setScore] = useState({ right: place?.right ?? 0, missed: place?.missed ?? 0 })
  const [running, setRunning] = useState(false)
  const [picked, setPicked] = useState<number[]>([])
  const [said, setSaid] = useState<Said | null>(null)
  const [solved, setSolved] = useState(false)
  const [tried, setTried] = useState<string | null>(null)
  const [showMove, setShowMove] = useState(false)
  const first = useRef(true)
  const alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])

  const stop = stops[asked]
  // A solved question stays on screen, one move later when the answer was the move.
  const open = stop && (front === stop.ply || solved) ? stop : null
  const waiting = !!open && !solved
  const over = front === moves.length && !waiting
  const here = ply === front
  const at = ply ? moves[ply - 1] : null

  useEffect(() => { places.set(step.moves, { front: solved ? Math.max(front, stop!.ply) : front, asked: solved ? asked + 1 : asked, ...score }) }, [front, asked, solved, score])
  useEffect(() => { if (over) { onReady(); setRunning(false) } }, [over])
  useEffect(() => { if (open) setRunning(false) }, [open])
  useEffect(() => {
    if (!running || open || front >= moves.length) return
    const t = setTimeout(() => {
      const next = front + 1
      setFront(next); setPly(next)
      if (moves[front].note || stops[asked]?.ply === next) setRunning(false)
    }, 650)
    return () => clearTimeout(t)
  }, [running, front, open, asked])

  /** Leaves an answered question behind. */
  const clear = () => { if (solved) { setAsked(asked + 1); setSolved(false); setPicked([]); setSaid(null); setShowMove(false); first.current = true } }
  const goOn = () => { if (running) return setRunning(false); clear(); setPly(front); setRunning(true) }
  const look = (to: number) => {
    setRunning(false)
    if (to <= front) return setPly(to)
    if (waiting || front >= moves.length) return
    // The next question may be about this same position.
    if (solved && stops[asked + 1]?.ply === front) return clear()
    clear(); setFront(front + 1); setPly(front + 1)
  }
  const tally = (ok: boolean) => {
    if (!first.current) return
    first.current = false
    setScore((s) => (ok ? { ...s, right: s.right + 1 } : { ...s, missed: s.missed + 1 }))
    onAnswer(ok, asked)
  }
  const finish = (title: string) => { tally(true); playSound('correct', 0.15); setSaid({ kind: 'good', title, text: open!.explain }); setSolved(true) }
  const pick = (i: number) => {
    setPicked([...picked, i])
    if (i === open!.answer) return finish('Correct.')
    tally(false); playSound('wrong')
    setSaid({ kind: 'bad', text: 'Not quite. Try another answer.' })
  }
  const playOn = (title: string) => { finish(title); setFront(front + 1); setPly(front + 1) }
  const onMove = async (uci: string) => {
    const q = open!
    const m = new Chess(q.played.before).move(uci)
    if (m.san === q.played.san) return playOn('Correct.')
    if (q.accept.includes(m.san)) return playOn(`${m.san} is good too. The game went ${q.played.san}.`)
    const mover = q.played.before.split(' ')[1] as 'w' | 'b'
    setTried(uci); setSaid(null)
    let bad: Said = { kind: 'bad', text: q.wrong[m.san] ?? `${m.san} is legal, but there is something better.` }
    if (!q.wrong[m.san]) {
      try {
        const judged = await api('openings:judge', { moves: [...moves.slice(0, q.ply).map((x) => x.uci), uci], color: mover })
        if (!alive.current) return
        if (judged.verdict === 'best' || judged.verdict === 'good') { setTried(null); return playOn(`${m.san} is good too. The game went ${q.played.san}.`) }
        // What went wrong, without giving the answer away.
        const says = judged.says.split(/(?<=[.!?]) (?=[A-Z])/).filter((x) => ![judged.best?.san, q.played.san].some((a) => a && x.includes(a))).join(' ')
        bad = { kind: 'bad', title: `${m.san} is not it`, text: says || 'There is something better.' }
      } catch (e) { console.error(e) }
    } else await new Promise((r) => setTimeout(r, 700))
    if (!alive.current) return
    tally(false); playSound('wrong')
    setTried(null); setSaid(bad)
  }
  const reveal = () => { tally(false); setShowMove(true); setSaid({ kind: 'info', text: `The game went ${open!.played.san}. Play it on the board.` }) }

  const asking = here ? open : null
  const answering = asking?.ask === 'move' && waiting && !tried
  const mover = asking?.played.before.split(' ')[1] as 'w' | 'b' | undefined
  let fen = at?.after ?? START_FEN
  if (here && tried) { const g = new Chess(fen); g.move(tried); fen = g.fen() }
  const arrows: Arrow[] = !asking || tried ? [] : showMove && waiting ? [{ from: asking.played.uci.slice(0, 2), to: asking.played.uci.slice(2, 4) }] : asking.ask === 'move' && solved ? [] : asking.arrows.map((a) => ({ from: a.slice(0, 2), to: a.slice(2) }))
  const question = asking && [asking.prompt, ...asking.options].join('\n')
  const spoken = said && asking ? [said.title, said.text].filter(Boolean).join(' ') : [at?.note, question].filter(Boolean).join('\n\n') || (ply ? '' : step.intro)
  // What comes next is made ready while this is being read.
  useEffect(() => {
    if (!spoken) return
    const next = moves.slice(front).find((m) => m.note)?.note
    prepare([spoken], [waiting ? open!.explain : '', next ?? ''].filter(Boolean))
  }, [spoken])

  return (
    <Layout head={head} footer={footer} board={
      <Board fen={fen} orientation={step.view} movable={answering ? mover! : null} onMove={(u) => void onMove(u)} lastMove={here && tried ? tried : at?.uci ?? null} arrows={arrows} highlight={asking && !(asking.ask === 'move' && solved) ? asking.highlight : []} />
    }>
      <p className="small muted">{step.white} against {step.black}. {step.event}.</p>
      <div className="stack" aria-live="polite">
        {ply === 0 && !asking && <Prose md={step.intro} />}
        {at?.note && !(here && solved) && <Prose md={at.note} />}
        {asking && <><h3>{STOP_KINDS[asking.ask]}</h3><p className="prose">{asking.prompt}</p></>}
        {asking?.options.map((o, i) => (
          <button key={o} className={`btn option ${picked.includes(i) ? (i === asking.answer ? 'right' : 'wrong') : ''}`} disabled={solved || picked.includes(i)} onClick={() => pick(i)}>{o}</button>
        ))}
        {asking && said && <div className={`note ${said.kind}`}>{said.title && <b>{said.title}</b>}{said.text}</div>}
        {asking && tried && <p className="small faint">Checking your move…</p>}
        {over && here && <div className="note info"><b>{step.result === '1/2-1/2' ? 'Draw' : step.result}. {step.ending}</b>You answered {score.right} of {score.right + score.missed} questions at the first try.</div>}
      </div>
      <Speak text={spoken} />
      {answering && <div className="row wrap">
        <button className="btn sm" onClick={() => setSaid({ kind: 'info', text: asking.hint! })}><Lightbulb size={15} /> Hint</button>
        {!showMove && <button className="btn sm quiet" onClick={reveal}>Show the move</button>}
      </div>}
      {!here && waiting ? <button className="btn primary" onClick={() => setPly(front)}>Back to the question</button>
        : !over && !waiting && <button className="btn primary" onClick={goOn}>{running ? <><Pause size={16} /> Pause</> : <><Play size={16} /> {front ? 'Play on' : 'Start the game'}</>}</button>}
      <MoveList sans={sans.slice(0, front)} ply={ply} onSelect={look} />
      <BoardNav ply={ply} total={waiting || front >= moves.length ? front : front + 1} onPly={(to) => look(to === front + 1 && ply < front ? front : to)} />
    </Layout>
  )
}
