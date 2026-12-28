import { useEffect, useState } from 'react'
import { Target } from 'lucide-react'
import { Chess } from 'chess.js'
import { doubt, LONGEST_TEXT, MOST_HINTS, ownPosition, readExercise, withExercise, type Exercise } from '@shared/exercise'
import { LONGEST_NAME } from '@shared/notebook'
import { value } from '@shared/review'
import { inTables } from '@shared/tablebase'
import { treeFrom, treeToPgn, type Tree } from '@shared/tree'
import { api } from '../api'
import { useDrill } from '../drill'
import { Segmented } from './ui'

type Props = {
  tree: Tree; at: number; title: string; headers: Record<string, string>
  chapter: { id: string; notebook: string }
  onHeaders: (h: Record<string, string>) => void
  /** Opens a chapter that was just added. */
  onOpen: (chapter: string) => void
}
/** Turns the starting position of a chapter into an exercise with a goal, a task and hints. Later positions get a chapter of their own. */
export function ExerciseBox({ tree, at, title, headers, chapter, onHeaders, onOpen }: Props) {
  const { startPosition } = useDrill()
  const exercise = readExercise(headers)
  const node = tree.nodes[at], start = tree.nodes[0].fen
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const attempt = async (what: () => Promise<unknown>) => { setBusy(true); setError(''); try { await what() } catch (e) { setError((e as Error).message) } finally { setBusy(false) } }
  const fresh = (fen: string): Exercise => ({ goal: 'play', side: fen.split(' ')[1] === 'w' ? 'white' : 'black', task: '', hints: [] })
  const split = () => attempt(async () => {
    const id = crypto.randomUUID(), side = fresh(node.fen).side
    const pgn = treeToPgn(treeFrom(tree, at), withExercise({ Event: headers.Event ?? '?' }, fresh(node.fen)))
    await api('notebooks:change', { do: 'add', notebook: chapter.notebook, id, draft: { title: `${title.slice(0, LONGEST_NAME - 18)}, after ${node.san}`, pgn, flipped: side === 'black' } })
    onOpen(id)
  })
  const over = new Chess(node.fen).isGameOver()
  return (
    <>
      {at === 0 && !exercise && !over && <button className="btn sm start" onClick={() => onHeaders(withExercise(headers, fresh(start)))}><Target size={15} aria-hidden /> Make this an exercise</button>}
      {at !== 0 && !over && <button className="btn sm quiet start" disabled={busy} onClick={() => void split()}><Target size={15} aria-hidden /> Make an exercise from here</button>}
      {at === 0 && exercise && <Form fen={start} exercise={exercise} busy={busy} onChange={(e) => onHeaders(withExercise(headers, e))}
        onPlay={() => void attempt(() => startPosition(ownPosition({ id: chapter.id, title, pgn: treeToPgn(tree, headers), notebook: '', notebookId: chapter.notebook })!))} />}
      {error && <div className="note bad" role="alert">{error}</div>}
    </>
  )
}

function Form({ fen, exercise, busy, onChange, onPlay }: { fen: string; exercise: Exercise; busy: boolean; onChange: (e: Exercise | null) => void; onPlay: () => void }) {
  const [task, setTask] = useState(exercise.task)
  const [hints, setHints] = useState(exercise.hints.join('\n'))
  const [warning, setWarning] = useState<string | null>(null)
  const change = (p: Partial<Exercise>) => onChange({ goal: exercise.goal, side: exercise.side, task, hints: hints.split('\n'), ...p })
  const { goal, side } = exercise
  useEffect(() => {
    let gone = false
    setWarning(null)
    if (goal === 'play') return
    const mine = side[0], sign = fen.split(' ')[1] === mine ? 1 : -1
    void (async () => {
      const table = inTables(fen) ? await api('table:look', fen).catch(() => null) : null
      const said = doubt(goal, table ? { wdl: table.wdl * sign } : { cp: value(await api('engine:hint', fen)) * (mine === 'w' ? 1 : -1) })
      if (!gone) setWarning(said)
    })().catch(() => undefined)
    return () => { gone = true }
  }, [fen, goal, side])
  return (
    <section className="card stack" aria-label="Exercise">
      <h2 className="h3">Exercise</h2>
      <div className="stack" style={{ gap: 6 }}><span className="eyebrow">Goal</span><Segmented fill label="Goal" value={goal} onChange={(g) => change({ goal: g })} options={[['win', 'Win'], ['draw', 'Draw'], ['play', 'Play it out']]} /></div>
      <div className="stack" style={{ gap: 6 }}><span className="eyebrow">You play</span><Segmented fill label="You play" value={side} onChange={(s) => change({ side: s })} options={[['white', 'White'], ['black', 'Black']]} /></div>
      {warning && <p className="small" role="status">{warning}</p>}
      <label className="field">What to do<input maxLength={LONGEST_TEXT} value={task} placeholder="Win with the extra pawn" onChange={(e) => { setTask(e.target.value); change({ task: e.target.value }) }} /></label>
      <label className="field">Hints, one on each line<textarea rows={3} maxLength={MOST_HINTS * LONGEST_TEXT} value={hints} placeholder="Bring the king first" onChange={(e) => { const text = e.target.value.split('\n').slice(0, MOST_HINTS).map((h) => h.slice(0, LONGEST_TEXT)).join('\n'); setHints(text); change({ hints: text.split('\n') }) }} /></label>
      <p className="small muted">You see up to {MOST_HINTS} hints while playing, if you ask for them. Your notes and moves stay in this chapter.</p>
      <div className="row wrap">
        <button className="btn primary" disabled={busy} onClick={onPlay}>Practice it</button>
        <button className="btn quiet" onClick={() => onChange(null)}>Remove the exercise</button>
      </div>
    </section>
  )
}
