import { useEffect, useMemo, useRef, useState } from 'react'
import { Chess } from 'chess.js'
import { Undo2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { after, back, LEVELS, nextLevel, NOTHING, solved, stepOf, type Problem, type Stand, type Thought, type Weighed, type WeighedLine } from '@shared/calculate'
import { api } from '../api'
import { playSound } from '../audio'
import { Board, type Arrow } from '../components/Board'
import { Speak } from '../components/Speak'
import { Back, Bar, Segmented } from '../components/ui'
import { VerdictIcon } from '../components/VerdictIcon'

const ROUNDS = 5
/** Best scores are kept under this name. The score is the level. */
const MODE = 'calculate'
const STANDS: [Stand, string][] = [['better', 'I stand better'], ['equal', 'About equal'], ['worse', 'I stand worse']]
const SAID = { better: 'you stand better', equal: 'it is about equal', worse: 'you stand worse' }
const WORDS = { best: 'Best', good: 'Good', inaccuracy: 'Inaccuracy', mistake: 'Mistake', blunder: 'Blunder' }
const COUNT = ['', 'one more move', 'two moves', 'three moves']
const arrow = (uci: string, color?: string): Arrow => ({ from: uci.slice(0, 2), to: uci.slice(2, 4), color })

/** Find candidate moves, answer them for the opponent, compare, and choose. */
export function Calculate() {
  const [problems, setProblems] = useState<Problem[]>([])
  const [round, setRound] = useState(0)
  const [level, setLevel] = useState({ level: 1, run: 0 })
  /** The level this position is asked at. */
  const [asked, setAsked] = useState(1)
  const [thought, setThought] = useState<Thought>(NOTHING)
  const [weighed, setWeighed] = useState<Weighed | null>(null)
  /** The line on the board once everything is told. Null shows the position itself. */
  const [shown, setShown] = useState<number | null>(null)
  const [right, setRight] = useState(0)
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const started = useRef(0)

  useEffect(() => {
    let here = true
    api('practice:report').then((r) => { if (here) setLevel({ level: Math.min(LEVELS.length, Math.max(1, r.best[MODE] ?? 1)), run: 0 }) }).catch((e) => setError(e.message))
    return () => { here = false }
  }, [])

  const p = round > 0 && round <= ROUNDS ? problems[round - 1] : undefined
  const rules = LEVELS[(p ? asked : level.level) - 1]
  const step = useMemo(() => (p ? stepOf(p.fen, thought, rules) : null), [p, thought, rules])
  const total = Math.min(ROUNDS, problems.length)
  const me = p ? new Chess(p.fen).turn() : 'w'

  const open = (n: number, at: number) => { setRound(n); setAsked(at); setThought(NOTHING); setWeighed(null); setShown(null); setNote(''); started.current = Date.now() }
  const start = async () => {
    setError(''); setBusy(true)
    try {
      const found = await api('practice:problems')
      if (!found.length) throw new Error('There are no positions to think about yet. Play and review a game first.')
      setProblems(found); setRight(0)
      open(1, level.level)
    } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  const say = (t: Thought) => {
    setNote(''); setThought(t)
    // Stockfish starts on what is known, so that nobody waits for the answer at the end.
    if (p && t.lines.length) void api('practice:weigh', { problem: { fen: p.fen, before: p.before }, thought: { lines: t.lines, stands: t.stands.map((s) => s ?? null) } }).catch(() => {})
  }
  const move = (uci: string) => {
    if (!step) return
    if (step.kind === 'candidate') {
      if (thought.lines.some((l) => l[0] === uci)) return setNote('You already have that move. Look for a different one.')
      return say({ ...thought, lines: [...thought.lines, [uci]], stands: [...thought.stands, null] })
    }
    if (step.kind === 'answer' || step.kind === 'next') say({ ...thought, lines: thought.lines.map((l, i) => (i === step.line ? [...l, uci] : l)) })
  }
  const choose = async (choice: number) => {
    if (!p) return
    setBusy(true); setError('')
    try {
      const w = await api('practice:weigh', { problem: { fen: p.fen, before: p.before }, thought: { lines: thought.lines, stands: thought.stands } })
      const ok = solved(w, choice)
      setThought({ ...thought, choice }); setWeighed(w); setShown(null)
      playSound(w.lines[choice].ok ? 'correct' : 'wrong')
      if (w.lines[choice].ok) setRight((n) => n + 1)
      const next = nextLevel(asked, asked === level.level ? level.run : 0, ok)
      setLevel(next)
      await api('practice:record', { kind: 'rush', ref: p.ref, themes: [], ok, ms: Date.now() - started.current })
      if (next.level > asked) await api('practice:score', { mode: MODE, score: next.level })
    } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }

  const line = step && (step.kind === 'answer' || step.kind === 'next' || step.kind === 'stand') ? thought.lines[step.line] : null
  const told = weighed && shown !== null ? weighed.lines[shown] : null
  const moves = line ?? (told ? [told.uci] : [])
  const board = p ? after(p.fen, moves) : null
  const sans = p ? thought.lines.map((l) => after(p.fen, l).history()) : []
  const arrows = !p ? [] : told ? (told.reply ? [arrow(told.reply)] : []) : weighed ? [arrow(weighed.best.uci)] : step?.kind === 'candidate' || step?.kind === 'choose' ? thought.lines.map((l) => arrow(l[0])) : []
  const chosen = weighed && thought.choice !== null ? weighed.lines[thought.choice] : null
  const went = level.level - asked
  return (
    <div className="table">
      <div>
        <Board fen={board?.fen() ?? new Chess().fen()} orientation={me === 'w' ? 'white' : 'black'} lastMove={moves.at(-1) ?? p?.before?.uci} arrows={arrows}
          movable={board && !busy && (step?.kind === 'candidate' || step?.kind === 'answer' || step?.kind === 'next') ? board.turn() : null} onMove={move} />
      </div>
      <aside className="side panel">
        <div className="panel-head">
          <div><Back to="/practice" label="Practice" /><h1>Think it through</h1></div>
          {p && <Bar value={round - 1 + (weighed ? 1 : 0)} max={total} label={`Position ${round} of ${total}`} />}
          {p && <p className="small muted" data-testid="level">Level {asked}: {rules.name}</p>}
        </div>
        <div className="panel-body">
          {error && <div className="note bad" role="alert">{error}</div>}
          {!p && round > 0 && <div className="note good" role="status"><b>{right} of {total} good choices</b>{level.level > 1 ? `You are at level ${level.level} now.` : 'Take your time with the opponent\'s answer. That is where most mistakes hide.'}</div>}
          {!p && <div className="stack">
            {round === 0 && <p className="muted">Strong players do not play the first move they see. They compare a few, and ask what the opponent would answer. Here you do the same, with positions from your own games and from puzzles.</p>}
            <Segmented label="Level" value={level.level} options={LEVELS.map((_, i) => [i + 1, `Level ${i + 1}`] as const)} onChange={(v) => setLevel({ level: v, run: 0 })} fill />
            <p data-testid="level-about"><b>{rules.name}.</b> {rules.about}</p>
          </div>}
          {p && step && <div className="stack">
            {step.kind !== 'done' && <div aria-live="polite" data-testid="step" data-step={step.kind}>
              {step.kind === 'candidate' && <p><b>{`You have ${me === 'w' ? 'White' : 'Black'}. Find ${thought.lines.length ? `${left(step.left)}` : COUNT[step.left] === 'one more move' ? 'a move' : COUNT[step.left]} you might play.`}</b> Look at checks, captures and threats first.</p>}
              {step.kind === 'answer' && <p><b>You play {sans[step.line][0]}. What is your opponent's best answer?</b> Play it on the board for them.</p>}
              {step.kind === 'next' && <p><b>After {sans[step.line].join(' ')}, what do you play next?</b></p>}
              {step.kind === 'stand' && <><p><b>After {sans[step.line].join(' ')}, who stands better?</b> Count the pieces, then look at both kings.</p>
                <div className="stack" style={{ gap: 8, marginTop: 10 }}>{STANDS.map(([s, label]) => <button key={s} className="btn option" onClick={() => say({ ...thought, stands: thought.stands.map((x, i) => (i === step.line ? s : x)) })}>{label}</button>)}</div></>}
              {step.kind === 'choose' && <p><b>Now compare them. Which one do you play?</b></p>}
            </div>}
            {note && <div className="note info" role="status">{note}</div>}
            {!weighed && thought.lines.length > 0 && <div className="stack" style={{ gap: 8 }} role="group" aria-label="Your moves">
              {thought.lines.map((l, i) => {
                const text = <span><b style={{ display: 'inline' }}>{sans[i][0]}</b>{sans[i].length > 1 && <span className="muted">, then {sans[i].slice(1).join(' ')}</span>}{thought.stands[i] && <span className="muted">: {SAID[thought.stands[i]!]}</span>}</span>
                return step.kind === 'choose' ? <button key={l[0]} className="btn option" disabled={busy} onClick={() => void choose(i)}>{text}</button> : <div key={l[0]} className="small" data-testid="candidate">{text}</div>
              })}
            </div>}
            {busy && step.kind === 'choose' && <p className="small muted" role="status">Stockfish is checking your moves.</p>}
            {!weighed && thought.lines.length > 0 && <button className="btn sm quiet start" disabled={busy} onClick={() => { setNote(''); setThought(back(thought)) }}><Undo2 size={15} aria-hidden /> Take back</button>}
            {weighed && chosen && <>
              <div className={`note ${chosen.ok ? 'good' : 'bad'}`} role="status" data-testid="outcome">
                <b>{chosen.ok ? `${chosen.san} is a good choice` : `${weighed.best.san} was stronger than ${chosen.san}`}</b>
                {!chosen.ok && weighed.best.says}
                {chosen.ok && weighed.best.uci !== chosen.uci && `${weighed.best.san} is about as good.`}
                {weighed.also.length > 0 && ` You could also have looked at ${weighed.also.join(' or ')}.`}
              </div>
              <Speak text={spoken(weighed, chosen)} />
              <p className="small muted">Choose a move to see it on the board. The arrow is the best answer.</p>
              {weighed.lines.map((l, i) => <Line key={l.uci} line={l} on={shown === i} picked={i === thought.choice} onShow={() => setShown(shown === i ? null : i)} />)}
              {p.game && <p className="small muted" data-testid="source">From your game against {p.game.opponent}. You played {p.game.played} there. <Link to={`/review/${p.game.id}`}>Open the review</Link></p>}
              {went !== 0 && <div className="note info" role="status">{went > 0 ? 'Two in a row.' : 'Let\'s make it a little easier.'} Next is level {level.level}: {LEVELS[level.level - 1].about}</div>}
            </>}
          </div>}
        </div>
        <div className="panel-foot">
          {!p && <button className="btn primary lg block" disabled={busy} onClick={() => void start()}>{round ? 'Go again' : 'Start'}</button>}
          {p && <button className="btn primary lg block" disabled={!weighed || busy} onClick={() => (round < total ? open(round + 1, level.level) : setRound(ROUNDS + 1))}>{round === total ? 'See how you did' : 'Next'}</button>}
        </div>
      </aside>
    </div>
  )
}

const left = (n: number) => (n === 1 ? 'one more move' : `${COUNT[n]} more`)
const spoken = (w: Weighed, c: WeighedLine) => (c.ok ? `${c.san} is a good choice. ${c.says}` : `${w.best.san} was stronger than ${c.san}. ${c.says} ${w.best.says}`)

/** What one candidate does and allows, and how the person's thoughts about it held up. */
function Line({ line: l, on, picked, onShow }: { line: WeighedLine; on: boolean; picked: boolean; onShow: () => void }) {
  return (
    <button className={`card stack ${on ? 'selected' : ''}`} style={{ gap: 6, padding: 14, textAlign: 'left' }} aria-pressed={on} onClick={onShow} data-testid="line">
      <span className="row"><VerdictIcon kind={l.verdict} /><b className="grow">{l.san}</b><span className="small muted">{picked ? 'Your choice · ' : ''}{WORDS[l.verdict]}</span></span>
      <span>{l.says}</span>
      {l.answer && <Thinking text={l.answer.ok ? `You saw a strong answer: ${l.answer.san}.` : `You expected ${l.answer.san}, but ${l.answer.best} is stronger.`} ok={l.answer.ok} />}
      {l.next && <Thinking text={l.next.ok ? `Your next move, ${l.next.san}, is right.` : `After ${l.answer!.san}, ${l.next.best} is better than ${l.next.san}. ${l.next.why}`} ok={l.next.ok} />}
      {l.stand && <Thinking text={l.stand.ok ? `You judged your line well. ${l.stand.says}` : `You said that ${SAID[l.stand.said]} at the end of your line. ${l.stand.says}`} ok={l.stand.ok} />}
    </button>
  )
}
const Thinking = ({ text, ok }: { text: string; ok: boolean }) => <span className="row small" style={{ gap: 8, alignItems: 'flex-start' }}><VerdictIcon kind={ok ? 'right' : 'wrong'} size={17} /><span className="grow muted">{text}</span></span>
