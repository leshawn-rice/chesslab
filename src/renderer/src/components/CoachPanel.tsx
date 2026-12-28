import { useEffect, useRef, useState } from 'react'
import { GraduationCap, Send, Volume2, VolumeX } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Chess } from 'chess.js'
import { LLAMA_CPP } from '@shared/bots'
import type { Verdict } from '@shared/review'
import { api } from '../api'
import { audioSettings, stopSpeaking } from '../audio'
import { useApp } from '../state'
import { Speak } from './Speak'
import { VerdictIcon } from './VerdictIcon'

interface Line { id: number; at: string; label: string; verdict?: Verdict; question?: string; text: string; writing: boolean; /** The model has put this comment into words. */ said?: boolean }
interface Props {
  /** The game under review, whose saved analysis the coach should agree with. */
  game?: string
  startFen: string
  moves: string[]
  /** Moves already on the board when the game started. The coach does not talk about those. */
  from?: number
  color: 'w' | 'b' | null
  /** The coach is the opponent. */
  playing: boolean
  /** A game in progress: the coach talks about the player's moves only, and the conversation stays on screen. */
  live?: boolean
  /** The opponent is a model that ChessLab runs itself, and only one of those can work at a time. */
  shared?: boolean
  myTurn?: boolean
  /** The opening being practiced, and what the coach says before the first move. */
  opening?: string
  hello?: string
}

/** The coach's side of a game or review: it comments on its own, and answers questions. Nothing here can hold up a move. */
export function CoachPanel({ game, startFen, moves, from = 0, color, playing, live = false, shared: sharedModel = false, myTurn = true, opening, hello }: Props) {
  const { settings, setSetting } = useApp()
  const [lines, setLines] = useState<Line[]>([])
  const [question, setQuestion] = useState('')
  const [asking, setAsking] = useState(false)
  const [trouble, setTrouble] = useState('')
  const ids = useRef(0)
  const gone = useRef(false)
  const box = useRef<HTMLDivElement>(null)
  const on = !!settings.coachModel && !!settings.coachUrl
  // The opponent's move comes first, so the coach then keeps to Stockfish's comments and answers only between moves.
  const shared = sharedModel && settings.coachUrl === LLAMA_CPP
  const talks = on && !shared
  const { voiceOn } = audioSettings(settings)
  const aloud = voiceOn && settings.coachVoice !== 'off'
  const here = moves.join(' ')

  // In a game, the move to talk about is the player's latest.
  const whiteFirst = startFen.split(' ')[1] === 'w'
  const mineLast = ((moves.length - 1) % 2 === 0) === (whiteFirst === (color === 'w'))
  const about = live && !mineLast ? moves.slice(0, -1) : moves
  const at = about.length > from ? about.join(' ') : ''

  const change = (id: number, next: Partial<Line>) => { if (!gone.current) setLines((all) => all.map((l) => (l.id === id ? { ...l, ...next } : l))) }
  const view = (list: string[]) => ({ game, startFen, moves: list, color, playing, opening })

  useEffect(() => { gone.current = false; if (talks) void api('coach:warm').catch(() => undefined); return () => { gone.current = true } }, [talks])
  useEffect(() => {
    // A comment left half written gets its words when the player comes back to it.
    const before = lines.find((l) => l.at === at && !l.question)
    if (!at || (before && (before.said || !talks))) return
    let stale = false
    // Someone clicking through a review only wants the comment where they stop.
    const timer = setTimeout(async () => {
      const id = before?.id ?? ++ids.current
      try {
        if (before) change(id, { writing: true })
        else {
        const plain = await api('coach:comment', view(about))
        if (stale || gone.current) return
        const g = new Chess(startFen)
        for (const m of about) g.move(m)
        setLines((all) => [...all, { id, at, label: g.history().at(-1)!, verdict: plain.verdict, text: plain.text, writing: talks }])
        }
        if (!talks) return
        const said = await api('coach:say', view(about))
        setTrouble('')
        change(id, { ...(said ? { text: said, said: true } : {}), writing: false })
      } catch (e) {
        change(id, { writing: false })
        if (!stale && !gone.current) setTrouble((e as Error).message)
      }
    }, live ? 0 : 450)
    return () => { stale = true; clearTimeout(timer) }
  }, [at]) // eslint-disable-line react-hooks/exhaustive-deps

  const waiting = shared && !myTurn
  const ask = async () => {
    const q = question.trim()
    if (!q || asking || waiting) return
    const id = ++ids.current
    const earlier = lines.filter((l) => l.question && l.text).slice(-3).map((l) => ({ question: l.question!, answer: l.text }))
    setLines((all) => [...all, { id, at: here, label: '', question: q, text: '', writing: true }])
    setQuestion('')
    setAsking(true)
    try { change(id, { text: await api('coach:ask', { ...view(moves), question: q, earlier }), writing: false }) }
    catch (e) { change(id, { text: `I could not answer that. ${(e as Error).message}`, writing: false }) }
    finally { if (!gone.current) setAsking(false) }
  }

  const shown = live ? lines : lines.filter((l) => l.at === here)
  const last = shown.at(-1)
  useEffect(() => { box.current?.scrollTo({ top: box.current.scrollHeight }) }, [shown.length, last?.text])
  return (
    <section className="coach" aria-label="Coach">
      <div className="row">
        <GraduationCap size={18} aria-hidden /><b className="grow">Coach</b>
        {voiceOn && <button className="btn sm quiet icon" aria-pressed={aloud} aria-label={aloud ? 'Mute the coach' : 'Let the coach speak'} title={aloud ? 'Mute the coach' : 'Let the coach speak'} onClick={() => { if (aloud) stopSpeaking(); void setSetting('coachVoice', aloud ? 'off' : 'on') }}>{aloud ? <Volume2 size={16} /> : <VolumeX size={16} />}</button>}
      </div>
      <div className="coach-lines" ref={box} aria-live="polite">
        {!shown.length && <p className="muted">{live ? hello ?? (playing ? 'Make your move. I will tell you what I think of it, and you can ask me anything.' : 'Play on from here. I will talk you through your moves.') : moves.length ? 'Looking at this move…' : 'Pick a move and I will talk about it.'}</p>}
        {shown.map((l) => (
          <div key={l.id} className={`coach-line ${l.verdict ?? ''}`}>
            {l.question && <p className="asked">{l.question}</p>}
            {live && l.label && <span className="coach-move">{l.verdict && <VerdictIcon kind={l.verdict} size={17} />}{l.label}</span>}
            <p>{l.text}{l.writing && <span className="faint small dots"> {l.question ? 'thinking' : ''}</span>}</p>
          </div>
        ))}
      </div>
      {last && !last.writing && last.text && <Speak key={last.id} text={last.text} always={aloud} auto={aloud} />}
      {on && shared && <p className="small muted">Your opponent is using the model, so these comments come from Stockfish. You can ask questions on your turn.</p>}
      {trouble && <p className="small muted" role="status">The model did not answer, so these comments come from Stockfish alone. {trouble}</p>}
      {on ? (
        <form className="row" onSubmit={(e) => { e.preventDefault(); void ask() }}>
          <input className="grow" aria-label="Ask the coach" placeholder="Ask about this position" maxLength={500} value={question} onChange={(e) => setQuestion(e.target.value)} />
          <button className="btn icon" aria-label="Send question" title={waiting ? 'You can ask when it is your turn' : undefined} disabled={asking || waiting || !question.trim()}><Send size={16} /></button>
        </form>
      ) : <p className="small faint"><Link to="/coach?setup=1">Set up a model</Link> to ask questions and get fuller comments.</p>}
    </section>
  )
}
