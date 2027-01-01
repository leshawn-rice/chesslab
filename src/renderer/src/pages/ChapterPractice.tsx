import { useEffect, useMemo, useRef, useState } from 'react'
import { Chess } from 'chess.js'
import { GraduationCap, Lightbulb, Volume2, VolumeX } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { answersAt, isCut, lineAfter, lineNames, linesOf, moverOf, nextLine, notesTold } from '@shared/chapter-line'
import { asPlayed, OWN, readExercise, type Exercise } from '@shared/exercise'
import { headersOf, type Chapter } from '@shared/notebook'
import { isReady } from '@shared/playbooks'
import { phaseOf, START_FEN } from '@shared/position'
import { readTree, type Tree } from '@shared/tree'
import { api } from '../api'
import { audioSettings, playSound, prepare, say, stopSpeaking, useSpeaking, useSpeechError } from '../audio'
import { Board } from '../components/Board'
import { MoveList } from '../components/MoveList'
import { Turn } from '../components/Turn'
import { Back, Empty, Segmented } from '../components/ui'
import { VoiceControls } from '../components/VoiceControls'
import { useDrill } from '../drill'
import { useApp } from '../state'
import { Layout } from './Lesson'
import { Tip } from '../components/Tips'

type Side = 'white' | 'black'

/** Practices the moves of a notebook chapter like a lesson. The coach plays the other side and reads out the notes. */
export function ChapterPractice() {
  const { id = '', chapter = '' } = useParams()
  const [got, setGot] = useState<{ chapter: Chapter; tree: Tree } | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let gone = false
    setGot(null); setError('')
    api('notebooks:chapter', chapter).then((c) => {
      if (gone) return
      if (!c) return setError('That line does not exist.')
      const tree = readTree(c.pgn)
      if (!tree.nodes[0].children.length) return setError('This line has no moves to practice yet.')
      setGot({ chapter: c, tree })
    }).catch((e) => { if (!gone) setError((e as Error).message) })
    return () => { gone = true }
  }, [chapter])
  if (error) return <div className="page"><Empty title={error}><Link className="btn" to={`/notebooks/${id}`}>Back to the playbook</Link></Empty></div>
  if (!got) return <div className="page"><p className="faint">Loading…</p></div>
  return <Sides key={chapter} {...got} />
}

/** Each side has lines of its own, so changing sides starts afresh. */
function Sides({ chapter, tree }: { chapter: Chapter; tree: Tree }) {
  const exercise = useMemo(() => readExercise(headersOf(chapter.pgn)), [chapter])
  const [side, setSide] = useState<Side>(exercise?.side ?? (chapter.flipped ? 'black' : 'white'))
  const lines = useMemo(() => linesOf(tree, side === 'white' ? 'w' : 'b'), [tree, side])
  const back = `/notebooks/${chapter.notebook}/${chapter.id}`
  if (!lines.length) {
    const [here, there] = side === 'white' ? ['White', 'Black'] : ['Black', 'White']
    return <div className="page"><Empty title={`This line has no moves for ${here} to practice`}><div className="row wrap" style={{ justifyContent: 'center' }}>{linesOf(tree, side === 'white' ? 'b' : 'w').length > 0 && <button className="btn primary" onClick={() => setSide(side === 'white' ? 'black' : 'white')}>Play {there}</button>}<Link className="btn" to={back}>Back to the line</Link></div></Empty></div>
  }
  return <Practice key={side} {...{ chapter, tree, exercise, side, lines, back }} onSide={setSide} />
}

function Practice({ chapter, tree, exercise, side, lines, back, onSide }: { chapter: Chapter; tree: Tree; exercise: Exercise | null; side: Side; lines: number[][]; back: string; onSide: (s: Side) => void }) {
  const { bots, settings, setSetting } = useApp()
  const { start, myRating } = useDrill()
  const [at, setAt] = useState(0)
  /** Moves of the line that are on the board. */
  const [played, setPlayed] = useState(0)
  const [finished, setFinished] = useState<ReadonlySet<number>>(new Set())
  /** Moves that were not found at once. */
  const [missed, setMissed] = useState<number[]>([])
  const [wrong, setWrong] = useState<{ uci: string; san: string; shown: boolean } | null>(null)
  /** Where the person asked for the move. */
  const [asked, setAsked] = useState<number[]>([])
  /** Counts the starts, so that a line begins anew even when it was the last one too. */
  const [run, setRun] = useState(0)
  const [error, setError] = useState('')

  const color = side === 'white' ? 'w' : 'b', line = lines[at]
  const over = played >= line.length
  const node = tree.nodes[played ? line[played - 1] : 0], next = tree.nodes[line[played]]
  const myTurn = !over && moverOf(tree, line[played]) === color
  const mine = line.flatMap((id, i) => (moverOf(tree, id) === color ? [i] : []))
  const now = mine.findIndex((i) => i >= played)
  const helped = myTurn && asked.includes(played)
  const names = useMemo(() => lineNames(tree, lines, color, finished), [tree, lines, color, finished])
  const told = useMemo(() => notesTold(tree, lines, at, played, color, asked), [tree, lines, at, played, color, asked])

  const { voiceOn } = audioSettings(settings)
  const aloud = voiceOn && settings.coachVoice !== 'off'
  /** Notes read out on this visit. Lines share their first moves, and nobody wants to hear those each time. */
  const heard = useRef(new Set<number>())
  useEffect(() => {
    const fresh = told.filter((id) => !heard.current.has(id))
    for (const id of fresh) heard.current.add(id)
    if (aloud && fresh.length) void say(fresh.map((id) => tree.nodes[id].note!), { after: true })
  }, [told.join(), run])
  useEffect(() => stopSpeaking, [])

  // The coach's move.
  useEffect(() => {
    if (over || myTurn) return
    const t = setTimeout(() => setPlayed(played + 1), 700)
    return () => clearTimeout(t)
  }, [at, played, run])
  // A wrong move stays on the board for a moment.
  useEffect(() => {
    if (!wrong?.shown) return
    const t = setTimeout(() => setWrong({ ...wrong, shown: false }), 900)
    return () => clearTimeout(t)
  }, [wrong])
  useEffect(() => {
    if (!over) return
    playSound('correct', 0.15)
    setFinished((all) => new Set([...all, at]))
    // For the list of exercises.
    if (exercise && !exercise.played && !saved.current) { saved.current = true; api('notebooks:change', { do: 'save', id: chapter.id, pgn: asPlayed(chapter.pgn), sameDate: true }).catch((e) => { saved.current = false; setError(`This could not be saved. ${(e as Error).message}`) }) }
  }, [over, at])
  useEffect(() => { if (aloud) prepare(line.slice(played, played + 2).map((id) => tree.nodes[id].note ?? '').filter(Boolean)) }, [at, played, aloud])

  const saved = useRef(false)
  const miss = () => setMissed((all) => (all.includes(played) ? all : [...all, played]))
  const onMove = (uci: string) => {
    stopSpeaking()
    const to = lineAfter(tree, lines, at, played, uci, finished)
    if (to === null) {
      const san = new Chess(node.fen).move(uci).san
      playSound('wrong', 0.15)
      miss()
      setWrong({ uci, san, shown: true })
      if (aloud) void say(`${san} is wrong here. Try again.`)
      return
    }
    setWrong(null)
    setAt(to); setPlayed(played + 1)
  }
  const restart = (to: number) => { stopSpeaking(); setAt(to); setPlayed(0); setMissed([]); setAsked([]); setWrong(null); setError(''); setRun(run + 1) }
  const hint = () => { stopSpeaking(); miss(); setWrong(null); setAsked([...asked, played]) }

  const following = nextLine(lines.length, at, finished)
  const ended = useMemo(() => new Chess(node.fen).isGameOver(), [node.fen])
  const playOn = () => start({
    startFen: tree.nodes[0].fen, moves: line.map((id) => tree.nodes[id].uci), color, bot: bots.find((b) => b.id === 'coach')!, rating: Math.round(Math.min(2200, Math.max(400, myRating)) / 100) * 100,
    plan: { says: 'The line ends here, so I choose my own moves from now on. Use your position.' },
    drill: { id: OWN + chapter.id, title: chapter.title, goal: 'play', area: phaseOf(node.fen, tree.nodes[0].fen === START_FEN ? line.length : 20), brief: 'The line is over. Now use your position.', plan: exercise?.hints ?? [] }
  }).catch((e) => setError((e as Error).message))

  let fen = node.fen
  if (wrong?.shown) { const g = new Chess(fen); g.move(wrong.uci); fen = g.fen() }
  const says = told.map((id) => tree.nodes[id])
  // An arrow in the chapter may show the very move to find.
  const answers = myTurn && !helped ? answersAt(tree, lines, at, played, color).map((id) => tree.nodes[id].uci.slice(0, 4)) : []
  const marks = node.marks?.filter((m) => !answers.includes(m.slice(1)))
  // With variations, the line itself is not over yet.
  const done = lines.length > 1 ? 'Variation complete' : 'Line complete'
  const step = over ? mine.length : now + 1
  const head = (
    <>
      <div><Back to={back} label="Back to the line" /><h1>{chapter.title}</h1>{exercise?.task && <p className="small muted">{exercise.task}</p>}</div>
      {mine.length > 0 && <div className="ticks" role="progressbar" aria-label="Your progress" aria-valuenow={step} aria-valuemax={mine.length} aria-valuetext={over ? done : `Move ${step} of ${mine.length}`} title={over ? done : `Move ${step} of ${mine.length}`}>
        {mine.map((i, k) => <i key={i} className={missed.includes(i) ? 'miss' : i < played ? 'past' : k === now ? 'now' : ''} />)}
      </div>}
    </>
  )
  const again = <button key="again" className={`btn ${missed.length || following === null ? 'primary' : ''}`} onClick={() => { heard.current.clear(); restart(at) }}>Practice it again</button>
  const footer = over
    ? <>
      <div className="pair">{missed.length > 0 && again}{following !== null && <button className={`btn ${missed.length ? '' : 'primary'}`} onClick={() => restart(following)}>Next variation</button>}{!missed.length && again}</div>
      {!ended && <button className="btn" onClick={() => void playOn()}>Play on against the coach</button>}
    </>
    : <button className="btn" disabled={!myTurn || helped || !!wrong?.shown} onClick={hint}><Lightbulb size={16} /> Show me</button>
  return (
    <Layout head={head} footer={footer} board={<Board fen={fen} orientation={side} movable={myTurn && !wrong?.shown ? color : null} onMove={onMove} lastMove={wrong?.shown ? wrong.uci : node.uci || null} marks={wrong?.shown ? undefined : marks} arrows={helped && !wrong?.shown ? [{ from: next.uci.slice(0, 2), to: next.uci.slice(2, 4) }] : []} />}>
      <Tip of="line" done={finished.size > 0} />
      <div aria-live="polite" className="stack">
        {wrong && <div className="note bad"><b>{wrong.san} is wrong here</b>Try again.</div>}
        {helped && <div className="note info"><b>{isReady(chapter.id) ? 'The' : 'Your'} line plays {next.san}</b>Play it to go on.</div>}
        {over && <div className="note good"><b>{done}</b>{missed.length ? `You missed ${missed.length} of ${mine.length} ${mine.length === 1 ? 'move' : 'moves'}: ${missed.map((i) => tree.nodes[line[i]].san).join(', ')}.` : 'Every move was right.'}{isCut(tree, line) && ` ${isReady(chapter.id) ? 'The' : 'Your'} line marks the next move as a mistake, so practice stops here.`}{lines.length > 1 && (following === null ? ' That was the last variation of this line.' : ` You have finished ${new Set([...finished, at]).size} of ${lines.length} variations.`)}</div>}
      </div>
      <CoachNotes says={says} aloud={aloud} voiceOn={voiceOn} onAloud={() => { if (aloud) stopSpeaking(); void setSetting('coachVoice', aloud ? 'off' : 'on') }} />
      {!over && !wrong && !helped && <Turn side={color} small>{myTurn ? 'Your move' : 'The coach moves'}</Turn>}
      {error && <div className="note bad" role="alert">{error}</div>}
      {!!exercise?.hints.length && !over && <details className="note"><summary>Your hints</summary><ul>{exercise.hints.map((h) => <li key={h}>{h}</li>)}</ul></details>}
      <MoveList sans={line.slice(0, played).map((id) => tree.nodes[id].san)} ply={played} onSelect={() => {}} blackFirst={tree.nodes[0].fen.split(' ')[1] === 'b'} />
      {lines.length > 1 && <label className="field">Variation {at + 1} of {lines.length}<select value={at} onChange={(e) => restart(Number(e.target.value))}>{names.map((n, i) => <option key={i} value={i}>{n}{finished.has(i) ? ' (done)' : ''}</option>)}</select></label>}
      <Segmented fill label="You play" value={side} onChange={(s) => { if (s !== side) onSide(s) }} options={[['white', 'Play White'], ['black', 'Play Black']]} />
    </Layout>
  )
}

/** The notes of the chapter so far, in the coach's voice and in the words they were written in. */
function CoachNotes({ says, aloud, voiceOn, onAloud }: { says: { id: number; san: string; note?: string }[]; aloud: boolean; voiceOn: boolean; onAloud: () => void }) {
  const speaking = useSpeaking(), speechError = useSpeechError()
  const box = useRef<HTMLDivElement>(null)
  const last = says.at(-1)
  useEffect(() => { const b = box.current, l = b?.lastElementChild as HTMLElement | null; if (b && l) b.scrollTo({ top: l.offsetTop - b.offsetTop }) }, [last?.id])
  return (
    <section className="coach" aria-label="Coach">
      <div className="row">
        <GraduationCap size={18} aria-hidden /><b className="grow">Coach</b>
        {voiceOn && <button className="btn sm quiet icon" aria-pressed={aloud} aria-label={aloud ? 'Mute the coach' : 'Let the coach speak'} title={aloud ? 'Mute the coach' : 'Let the coach speak'} onClick={onAloud}>{aloud ? <Volume2 size={16} /> : <VolumeX size={16} />}</button>}
      </div>
      <div className="coach-lines" ref={box} aria-live="polite">
        {!last && <p className="muted">I play the other side of your line. When a move has a note, I tell you what it says.</p>}
        {says.map((n) => <div key={n.id} className="coach-line">{n.san && <span className="coach-move">{n.san}</span>}<p>{n.note}</p></div>)}
      </div>
      {voiceOn && last && <VoiceControls mine={!!speaking && says.some((n) => speaking.text.includes(n.note!))} onListen={() => void say(last.note!)} />}
      {speechError && says.some((n) => speechError.text.includes(n.note!)) && <div className="note bad" role="status">{speechError.message}</div>}
    </section>
  )
}
