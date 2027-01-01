import { useEffect, useRef, useState } from 'react'
import { GraduationCap, Send, Volume2, VolumeX } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Chess } from 'chess.js'
import { isLocal, LLAMA_CPP, canUseModel } from '@shared/bots'
import type { CoachView } from '@shared/coach'
import type { Lesson } from '@shared/lesson-of'
import type { WholeGame } from '@shared/game-answers'
import type { Evaluation, Label } from '@shared/review'
import type { Said, SaidBy } from '@shared/reports'
import { api } from '../api'
import { audioSettings, say, stopSpeaking, useSpeaking, useSpeechError } from '../audio'
import { useApp } from '../state'
import { VoiceControls } from './VoiceControls'
import { VerdictIcon } from './VerdictIcon'
import { CoachSource, type Proof } from './CoachSource'

interface Line { id: number; at: string; by?: SaidBy; model?: string; /** The checked facts behind a model's words. */ facts?: string[]; /** Why the model did not answer. */ failed?: string; label: string; verdict?: Label; question?: string; /** What has been said so far, each part spoken as it arrives. */ parts: string[]; writing: boolean; /** The move an answer is about, counted from the start of the game. */ about?: number; lesson?: Lesson | null; /** The lesson an answer comes from. */ source?: { id: string; title: string }; /** The model has put this comment into words. */ said?: boolean }
interface Props {
  startFen: string
  moves: string[]
  /** Moves already on the board when the game started. The coach does not talk about those. */
  from?: number
  color: 'w' | 'b' | null
  /** The coach is the opponent. */
  playing: boolean
  /** The other side is called White or Black, as in reviews. */
  colors?: boolean
  /** A game in progress: the coach talks about the player's moves only, and the conversation stays on screen. */
  live?: boolean
  /** The opponent is a model that ChessLab runs itself, and only one of those can work at a time. */
  shared?: boolean
  myTurn?: boolean
  /** A review of a game against the coach. */
  against?: boolean
  /** The opening being practiced, and what the coach says before the first move. */
  opening?: string
  hello?: string
  /** In a review: Stockfish's view of every position, and the moves the player may look at next, likeliest first. */
  evals?: Evaluation[]
  ahead?: string[][]
  /** The game as a whole, for questions about all of it. */
  game?: WholeGame
}

const ABOUT_GAME = ['How did I play?', 'What was my biggest mistake?', 'Where did I go wrong?', 'Did I miss any wins?', 'What should I learn from this game?']

const sanOf = (startFen: string, moves: string[]) => { const g = new Chess(startFen); return moves.map((m) => g.move(m).san).at(-1)! }
/** Who wrote a comment, and the facts it was checked against if a model did. */
const source = (said: Said | null, c: { lead: string; plain: string }): Pick<Line, 'by' | 'facts' | 'model'> => (said?.by === 'worded' ? { by: 'worded', model: said.model, facts: [c.lead, c.plain].filter(Boolean) } : { by: 'checked', facts: [] })

/** The coach's side of a game or review: it comments on its own, and answers questions. It never delays a move. */
export function CoachPanel({ startFen, moves, from = 0, color, playing, colors, against, live = false, shared: sharedModel = false, myTurn = true, opening, hello, evals, ahead, game }: Props) {
  const { settings, setSetting } = useApp()
  const [lines, setLines] = useState<Line[]>([])
  const [question, setQuestion] = useState('')
  const [asking, setAsking] = useState(false)
  const [trouble, setTrouble] = useState('')
  const ids = useRef(0)
  const [seed] = useState(() => Math.floor(Math.random() * 1e6))
  const gone = useRef(false)
  const box = useRef<HTMLDivElement>(null)
  const on = canUseModel(settings)
  // The opponent's move comes first, so the coach then uses Stockfish's comments and answers only between moves.
  const shared = sharedModel && settings.coachUrl === LLAMA_CPP
  const talks = on && !shared
  const { voiceOn } = audioSettings(settings)
  const aloud = voiceOn && settings.coachVoice !== 'off'
  const here = moves.join(' '), latest = useRef(here)
  latest.current = here

  // In a game, the move to talk about is the player's latest.
  const whiteFirst = startFen.split(' ')[1] === 'w'
  const mineLast = ((moves.length - 1) % 2 === 0) === (whiteFirst === (color === 'w'))
  const about = live && !mineLast ? moves.slice(0, -1) : moves
  const at = about.length > from ? about.join(' ') : ''

  const change = (id: number, next: Partial<Line>) => { if (!gone.current) setLines((all) => all.map((l) => (l.id === id ? { ...l, ...next } : l))) }
  const view = (list: string[]): CoachView => ({ startFen, moves: list, color, playing, colors, against, live, opening, seed, ...(evals && list.length ? { evals: [evals[list.length - 1], evals[list.length]] } : {}) })

  useEffect(() => { void api('coach:warm', { model: talks }).catch(() => undefined) }, [talks, aloud])
  // In a game, this is for the move the player makes next.
  useEffect(() => { if (aloud) void api('coach:openings', view(live ? moves : game?.moves ?? [])).catch(() => undefined) }, [aloud, live ? here : '']) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { gone.current = false; return () => { gone.current = true; void api('coach:ahead', []).catch(() => undefined) } }, [])
  // A new move cancels what is being said.
  useEffect(() => () => stopSpeaking(), [at])
  useEffect(() => {
    // A comment that was interrupted is finished when the player comes back to it.
    const before = lines.find((l) => l.at === at && !l.question)
    if (!at || (before && (before.said || !talks))) return
    let stale = false
    // Waits until the person stops at a move, so that clicking through a review does not start comments.
    const timer = setTimeout(async () => {
      const id = before?.id ?? ++ids.current
      let plain: string[] = []
      try {
        const c = await api('coach:comment', view(about))
        if (stale || gone.current) return
        plain = [c.lead, c.plain].filter(Boolean)
        const said = !talks || c.written !== null
        const g = new Chess(startFen)
        for (const m of about) g.move(m)
        const line: Line = { id, at, label: g.history().at(-1)!, verdict: c.verdict, parts: !said ? [c.lead] : talks ? [c.lead, c.written!.text].filter(Boolean) : plain, writing: !said, said: talks && said, lesson: c.lesson, ...source(talks && said ? c.written : null, c) }
        setLines((all) => (before ? all.map((l) => (l.id === id ? line : l)) : [...all, line]))
        if (said) return
        if (!live) await new Promise((r) => setTimeout(r, 300))
        const rest = stale ? null : await api('coach:say', view(about))
        if (rest !== null) setTrouble('')
        change(id, { parts: rest === null ? plain : [c.lead, rest.text].filter(Boolean), said: rest !== null, writing: false, ...source(rest, c) })
      } catch (e) {
        if (plain.length) change(id, { parts: plain, writing: false })
        if (!stale && !gone.current) setTrouble((e as Error).message)
      }
    }, live ? 0 : 120)
    return () => { stale = true; clearTimeout(timer) }
  }, [at]) // eslint-disable-line react-hooks/exhaustive-deps

  const waiting = shared && !myTurn
  /** Stockfish's lines for the move on the board, in a review. */
  const proof = (l: Line): Proof[] => {
    const n = l.at ? l.at.split(' ').length : 0, was = evals?.[n - 1], now = evals?.[n]
    if (l.question || !n || !was || !now) return []
    const g = new Chess(startFen), list = l.at.split(' ')
    for (const m of list.slice(0, -1)) g.move(m)
    const before = g.fen(), san = g.move(list.at(-1)!).san
    return [{ label: `After ${san}`, fen: g.fen(), view: now }, ...(was.best && was.best !== list.at(-1) ? [{ label: 'Better was', fen: before, view: was }] : [])]
  }
  const report = (l: Line, note: string) => api('reports:add', { said: l.parts.join(' ').slice(0, 5000), by: l.by ?? 'checked', ...(l.question ? { question: l.question.slice(0, 500) } : {}), facts: l.facts ?? [], startFen, moves: l.at ? l.at.split(' ') : [], note, ...(l.model ? { model: l.model.slice(0, 300) } : {}) })
  const ask = async (text = question) => {
    const q = text.trim()
    if (!q || asking || waiting) return
    const id = ++ids.current
    // In a review, what was said about another position does not belong to this conversation.
    const earlier = lines.filter((l) => l.question && l.parts.length && (live || l.at === here)).slice(-3).map((l) => ({ question: l.question!, answer: l.parts.join(' '), about: l.about, elsewhere: l.at !== here }))
    setLines((all) => [...all, { id, at: here, label: '', question: q, parts: [], writing: true }])
    setQuestion('')
    setAsking(true)
    try { const a = await api('coach:ask', { ...view(moves), question: q, earlier, ...(live && at ? { commented: about.length } : {}), game: game && { ...game, evals: evals ?? null } }); change(id, { parts: [a.text], label: moves.length && latest.current !== here ? `After ${sanOf(startFen, moves)}` : '', about: a.about, source: a.lesson, by: a.by, model: a.model, facts: a.facts, failed: a.trouble, writing: false }) }
    catch (e) { change(id, { parts: [`I could not answer that. ${(e as Error).message}`], writing: false }) }
    finally { if (!gone.current) setAsking(false) }
  }

  const shown = live ? lines : lines.filter((l) => l.at === here)
  const last = shown.at(-1)
  useEffect(() => { const b = box.current, l = b?.lastElementChild as HTMLElement | null; if (b && l) b.scrollTo({ top: l.offsetTop - b.offsetTop }) }, [shown.length, last?.parts.length, last?.writing])

  // The next comments are prepared once this one is finished, so the current move always goes first.
  const settled = !asking && (!at || lines.some((l) => l.at === at && !l.question && !l.writing))
  const next = (ahead ?? []).slice(0, !on || isLocal(settings.coachUrl!) ? 2 : 1)
  const nextKey = next.map((m) => m.length).join()
  useEffect(() => { if (ahead && settled) void api('coach:ahead', next.map(view)).catch(() => undefined) }, [nextKey, settled, aloud]) // eslint-disable-line react-hooks/exhaustive-deps

  /** What is read aloud. During a game the lesson is only shown, because the next move is waiting. */
  const heard = (l: Line) => [...l.parts, ...(l.writing || live || !l.lesson ? [] : [l.lesson.idea, l.lesson.next].filter(Boolean))]
  const aloudParts = last ? heard(last) : []
  /** How much of the latest line has gone to the voice. */
  const spoken = useRef<{ id: number; parts: number } | null>(null)
  useEffect(() => {
    if (!aloud || !last?.parts.length) { spoken.current = null; return }
    const same = spoken.current?.id === last.id
    const more = aloudParts.slice(same ? spoken.current!.parts : 0)
    spoken.current = { id: last.id, parts: aloudParts.length }
    if (more.length) void say(more, { after: same })
  }, [aloud, last?.id, aloudParts.length])
  const speaking = useSpeaking()
  const speechError = useSpeechError()
  const words = aloudParts.join(' ')
  const mine = !!speaking && words.includes(speaking.text)
  return (
    <section className="coach" aria-label="Coach">
      <div className="row">
        <GraduationCap size={18} aria-hidden /><b className="grow">Coach</b>
        {voiceOn && <button className="btn sm quiet icon" aria-pressed={aloud} aria-label={aloud ? 'Mute the coach' : 'Let the coach speak'} title={aloud ? 'Mute the coach' : 'Let the coach speak'} onClick={() => { if (aloud) stopSpeaking(); void setSetting('coachVoice', aloud ? 'off' : 'on') }}>{aloud ? <Volume2 size={16} /> : <VolumeX size={16} />}</button>}
      </div>
      <div className={`coach-lines ${live ? '' : 'whole'}`} ref={box} aria-live="polite">
        {!shown.length && <p className="muted">{live ? hello ?? (playing ? 'Make your move. I will tell you what I think of it, and you can ask me anything.' : 'Play on from here. I will talk you through your moves.') : moves.length ? 'Looking at this move…' : 'Pick a move and I will talk about it.'}</p>}
        {shown.map((l) => (
          <div key={l.id} className={`coach-line ${l.verdict ?? ''}`}>
            {l.question && <p className="asked">{l.question}</p>}
            {live && l.label && <span className="coach-move">{l.verdict && <VerdictIcon kind={l.verdict} size={17} />}{l.label}</span>}
            <p>{l.parts.join(' ')}{l.writing && <span className="faint small dots"> {l.question ? 'thinking' : ''}</span>}</p>
            {l.failed && <p className="small muted" role="status">The language model did not answer, so this comes from ChessLab alone. {l.failed}</p>}
            {l.source && <p className="small"><Link to={`/lesson/${l.source.id}`}>Lesson: {l.source.title}</Link></p>}
            {l.lesson && !l.writing && <dl className="lesson-of">{l.lesson.idea && <><dt>The idea</dt><dd>{l.lesson.idea}</dd></>}<dt>Next time</dt><dd>{l.lesson.next}</dd></dl>}
            {l.by && !l.writing && <CoachSource by={l.by} facts={l.facts ?? []} proof={proof(l)} onReport={(note) => report(l, note)} />}
          </div>
        ))}
      </div>
      {voiceOn && last && words && (mine || !last.writing) && (
        <VoiceControls mine={mine} onListen={() => void say(aloudParts)} />
      )}
      {speechError && words.includes(speechError.text) && <div className="note bad" role="status">{speechError.message}</div>}
      {on && shared && <p className="small muted">Your opponent is using the model, so these comments come from Stockfish. You can ask questions on your turn.</p>}
      {trouble && <p className="small muted" role="status">The model did not answer, so these comments come from Stockfish alone. {trouble}</p>}
      {!live && game && !moves.length && !shown.length && <div className="row wrap" style={{ gap: 6 }}>{ABOUT_GAME.map((x) => <button key={x} className="btn sm" onClick={() => void ask(x)}>{x}</button>)}</div>}
        <form className="row" onSubmit={(e) => { e.preventDefault(); void ask() }}>
          <input className="grow" aria-label="Ask the coach" placeholder={game ? 'Ask about this game' : 'Ask about this position'} maxLength={500} value={question} onChange={(e) => setQuestion(e.target.value)} />
          <button className="btn icon" aria-label="Send question" title={waiting ? 'You can ask when it is your turn' : undefined} disabled={asking || waiting || !question.trim()}><Send size={16} /></button>
        </form>
      {!on && <p className="small faint"><Link to="/settings/coach">Set up the coach’s language model</Link> for fuller comments and answers.</p>}
    </section>
  )
}
