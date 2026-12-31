import { useEffect, useMemo, useRef, useState } from 'react'
import { Chess } from 'chess.js'
import { Check, CircleAlert, Copy, CornerLeftUp, Cpu, Download, Eraser, Pencil, Trash2, Undo2 } from 'lucide-react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { EXAMPLE_NAME, isReady } from '@shared/playbooks'
import { chapterToPgn, headersOf, LONGEST_NAME, LONGEST_PGN, type Chapter, type Notebook } from '@shared/notebook'
import { addMove, annotate, cleanNote, inMainLine, lineThrough, movesTo, promote, readTree, removeMove, SIGNS, treeToPgn, type Tree } from '@shared/tree'
import { useEngine } from '../analysis'
import { api } from '../api'
import { Board } from '../components/Board'
import { BoardNav } from '../components/BoardNav'
import { EngineLines } from '../components/EngineLines'
import { ExerciseBox } from '../components/ExerciseBox'
import { MoveTree } from '../components/MoveTree'
import { OpeningLine } from '../components/OpeningLine'
import { PlayHere } from '../components/PlayHere'
import { Turn } from '../components/Turn'
import { Back, Empty, Segmented } from '../components/ui'
import { Tip } from '../components/Tips'
import { ReadyLine } from './ReadyPlaybook'

const TABS = [['moves', 'Moves and notes'], ['exercise', 'Exercise'], ['more', 'More']] as const
type Tab = (typeof TABS)[number][0]
const SAID: Record<number, string> = { 1: 'Good move', 2: 'Mistake', 3: 'Brilliant move', 4: 'Blunder', 5: 'Interesting move', 6: 'Doubtful move' }

/** Opens a chapter of a notebook for reading and writing. */
export function ChapterPage() {
  const { id = '', chapter = '' } = useParams()
  const [got, setGot] = useState<{ chapter: Chapter; book: Notebook; tree: Tree; begun: boolean } | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let gone = false
    setGot(null); setError('')
    Promise.all([api('notebooks:chapter', chapter), api('notebooks:get', id), api('notebooks:begun')]).then(([c, book, begun]) => {
      if (gone) return
      if (!c || !book) return setError('That line does not exist.')
      try { setGot({ chapter: c, book, tree: readTree(c.pgn), begun }) } catch { setError('ChessLab cannot read this line.') }
    }).catch((e) => { if (!gone) setError(e.message) })
    return () => { gone = true }
  }, [id, chapter])
  if (error) return <div className="page"><Empty title={error}><Link className="btn" to={`/notebooks/${id}`}>Back to the playbook</Link></Empty></div>
  if (!got || got.chapter.id !== chapter) return <div className="page"><p className="faint">Loading…</p></div>
  return isReady(chapter) ? <ReadyLine key={chapter} {...got} /> : <Editor key={chapter} {...got} />
}

function Editor({ chapter, book, tree: first, begun }: { chapter: Chapter; book: Notebook; tree: Tree; /** The person has lines with moves already. */ begun: boolean }) {
  const [tree, setTree] = useState(first)
  const [at, setAt] = useState(0)
  const [tip, setTip] = useState(0)
  const [title, setTitle] = useState(chapter.title)
  const [flipped, setFlipped] = useState(chapter.flipped)
  const [engine, setEngine] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [undo, setUndo] = useState<{ tree: Tree; at: number; what: string } | null>(null)
  const [copied, setCopied] = useState(false)
  const [message, setMessage] = useState<{ kind: string; text: string } | null>(null)
  const [params] = useSearchParams()
  const [tab, setTab] = useState<Tab>(TABS.find(([t]) => t === params.get('tab'))?.[0] ?? 'moves')
  const [saving, setSaving] = useState<'saved' | 'saving' | 'failed'>('saved')
  const navigate = useNavigate()
  const [headers, setHeaders] = useState(() => headersOf(chapter.pgn))
  /** For saving, which may run in an older render. */
  const kept = useRef(headers)

  // Everything is saved by itself, a moment after the last change and when the screen closes.
  const waiting = useRef<{ tree?: Tree; title?: string; flipped?: boolean }>({})
  const timer = useRef(0)
  /** Whether everything is saved now. */
  const flush = async (): Promise<boolean> => {
    clearTimeout(timer.current)
    const { tree, title, flipped } = waiting.current
    waiting.current = {}
    const pgn = tree && treeToPgn(tree, kept.current)
    if (pgn === undefined && title === undefined && flipped === undefined) return true
    try {
      if (pgn && pgn.length > LONGEST_PGN) throw new Error('This line is too long to save. Delete a variation, or go on in a new line.')
      await api('notebooks:change', { do: 'save', id: chapter.id, pgn, title, flipped })
      setMessage((m) => (m?.kind === 'bad' ? null : m))
      if (!Object.keys(waiting.current).length) setSaving('saved')
      return true
    } catch (e) {
      waiting.current = { ...(tree ? { tree } : {}), ...(title === undefined ? {} : { title }), ...(flipped === undefined ? {} : { flipped }), ...waiting.current }
      setMessage({ kind: 'bad', text: `Not saved. ${(e as Error).message}` })
      setSaving('failed')
      return false
    }
  }
  const later = (what: typeof waiting.current) => { Object.assign(waiting.current, what); setSaving('saving'); clearTimeout(timer.current); timer.current = window.setTimeout(() => void flush(), 400) }
  useEffect(() => {
    const now = () => void flush()
    addEventListener('beforeunload', now)
    return () => { removeEventListener('beforeunload', now); now() }
  }, [])
  /** Undo only covers the last change, so that it never takes back something written since. */
  const write = (next: Tree, undo: { tree: Tree; at: number; what: string } | null = null) => { setTree(next); setUndo(undo); later({ tree: next }) }

  const node = tree.nodes[at]
  const line = useMemo(() => lineThrough(tree, tip), [tree, tip])
  const here = useMemo(() => new Chess(node.fen), [node.fen])
  const view = useEngine(engine && !here.isGameOver() ? node.fen : null)
  const go = (id: number, of = tree) => { setAt(id); setPlaying(false); if (!lineThrough(of, tip in of.nodes ? tip : 0).includes(id)) setTip(id) }
  const play = (uci: string) => { const next = addMove(tree, at, uci); if (next.tree !== tree) write(next.tree); go(next.id, next.tree) }
  const keep = (moves: string[]) => {
    let next = tree, to = at
    for (const m of moves) { try { const r = addMove(next, to, m); next = r.tree; to = r.id } catch { break } }
    if (next !== tree) write(next, { tree, at, what: 'Added the moves' })
    else setMessage({ kind: 'good', text: 'These moves are already in your line.' })
  }
  const remove = () => { setAt(node.parent); setTip(node.parent); write(removeMove(tree, at), { tree, at, what: `Deleted ${node.san}` }) }
  const mark = (m: string) => {
    const marks = node.marks ?? [], where = m.slice(1)
    // The same drawing again removes it. In another color it changes.
    write(annotate(tree, at, { marks: [...marks.filter((x) => x.slice(1) !== where), ...(marks.includes(m) ? [] : [m])] }))
  }
  const sign = (n: number) => {
    const others = (node.nags ?? []).filter((x) => x > 6)
    write(annotate(tree, at, { nags: node.nags?.includes(n) ? others : [n, ...others] }))
  }
  const copy = async () => {
    try { await navigator.clipboard.writeText(chapterToPgn(book.name, { title, pgn: treeToPgn(tree, headers), flipped })); setCopied(true); setTimeout(() => setCopied(false), 1500) } catch { setMessage({ kind: 'bad', text: 'Your system did not let ChessLab copy that.' }) }
  }
  const save = async () => {
    if (!(await flush())) return
    try { const name = await api('notebooks:export', { notebook: book.id, chapter: chapter.id }); if (name) setMessage({ kind: 'good', text: `Exported as ${name}.` }) } catch (e) { setMessage({ kind: 'bad', text: (e as Error).message }) }
  }
  const index = book.chapters.findIndex((c) => c.id === chapter.id)
  const practice = async () => { if (await flush()) navigate(`/notebooks/${book.id}/${chapter.id}/practice`) }
  const hasMoves = tree.nodes[0].children.length > 0
  const [before, after] = [book.chapters[index - 1], book.chapters[index + 1]]
  return (
    <div className="table">
      <div><Board fen={node.fen} orientation={flipped ? 'black' : 'white'} movable={here.turn()} onMove={play} lastMove={node.uci || null} marks={node.marks} onMark={mark} /></div>
      <aside className="side panel chapter">
        <div className="panel-head">
          <div><Back to={`/notebooks/${book.id}`} label={book.name} />
            <h1 className="sr">{title}</h1>
            <div className="chapter-title"><input aria-label="Line title" maxLength={LONGEST_NAME} value={title} onChange={(e) => { setTitle(e.target.value); if (e.target.value.trim()) later({ title: e.target.value }) }} onBlur={() => { if (!title.trim()) setTitle(chapter.title) }} /><Pencil size={15} aria-hidden /></div>
            <div className="row">{!here.isGameOver() && <Turn side={here.turn()} small>{here.turn() === 'w' ? 'White' : 'Black'} to move</Turn>}
              <span className={`small save-state ${saving === 'failed' ? 'bad' : 'muted'}`} data-testid="save-state" title="Changes are saved by themselves">{saving === 'failed' ? <><CircleAlert size={14} aria-hidden /> Not saved</> : saving === 'saving' ? 'Saving…' : <><Check size={14} aria-hidden /> All changes saved</>}</span></div></div>
          <Segmented fill label="Part of the line" value={tab} onChange={(t) => { setTab(t); setPlaying(false) }} options={TABS} />
        </div>
        <div className="panel-body">
          {message && <div className={`note ${message.kind}`} role={message.kind === 'bad' ? 'alert' : 'status'}>{message.text}</div>}
          {tab === 'moves' && <>
            {book.name !== EXAMPLE_NAME && <Tip of="chapter" done={begun || Object.values(tree.nodes).some((n) => n.children.length > 1)} />}
            <OpeningLine startFen={tree.nodes[0].fen} moves={movesTo(tree, at)} />
            <MoveTree tree={tree} at={at} onSelect={go} />
            <Note key={at} text={node.note ?? ''} about={at ? node.san : 'the starting position'} onText={(note) => write(annotate(tree, at, { note }))} />
            {at !== 0 && <div className="signs" role="group" aria-label={`Sign for ${node.san}`}>
              {Object.entries(SAID).map(([n, says]) => <button key={n} className={`btn sm ${node.nags?.includes(Number(n)) ? 'on' : ''}`} aria-pressed={!!node.nags?.includes(Number(n))} aria-label={says} title={says} onClick={() => sign(Number(n))}>{SIGNS[Number(n)]}</button>)}
            </div>}
            <div className="row wrap">
              {at !== 0 && !inMainLine(tree, at) && <button className="btn sm" onClick={() => write(promote(tree, at))}><CornerLeftUp size={14} /> Make this the main line</button>}
              {at !== 0 && <button className="btn sm quiet" onClick={remove}><Trash2 size={14} /> Delete from here</button>}
              {!!node.marks?.length && <button className="btn sm quiet" onClick={() => write(annotate(tree, at, { marks: [] }))}><Eraser size={14} /> Clear drawings</button>}
              {!engine && <button className="btn sm quiet" onClick={() => setEngine(true)}><Cpu size={14} /> Engine</button>}
            </div>
            {undo && <div className="row small" role="status"><span className="grow muted">{undo.what}.</span><button className="btn sm quiet" onClick={() => { write(undo.tree); setAt(undo.at); setTip(undo.at) }}><Undo2 size={14} /> Undo</button></div>}
            {engine && <EngineLines fen={node.fen} on onToggle={() => setEngine(false)} view={view} onPlay={play} onKeep={keep} />}
          </>}
          {tab === 'exercise' && <ExerciseBox tree={tree} at={at} title={title} headers={headers} chapter={chapter} onSave={flush} onHeaders={(h) => { kept.current = h; setHeaders(h); later({ tree }) }} onOpen={(c) => navigate(`/notebooks/${book.id}/${c}?tab=exercise`)} />}
          {tab === 'more' && (playing ? <PlayHere startFen={tree.nodes[0].fen} moves={movesTo(tree, at)} onCancel={() => setPlaying(false)} /> : <>
            {chapter.link && <Link className="small start" to={chapter.link}>{chapter.link.startsWith('/review') ? 'Open the game review' : 'Open the lesson'}</Link>}
            <div className="stack" style={{ gap: 6 }}><h2 className="h3">Play against a bot</h2><p className="small muted">Starts a game from the position on the board. Your line does not change.</p><button className="btn start" disabled={here.isGameOver()} onClick={() => setPlaying(true)}>Play from here</button></div>
            <div className="stack" style={{ gap: 6 }}><h2 className="h3">Use it in another program</h2><p className="small muted">A copy of this line with its moves, notes and drawings. You do not need it to keep your work.</p>
              <div className="row wrap"><button className="btn" onClick={() => void save()}><Download size={15} /> Export PGN</button><button className="btn" onClick={() => void copy()}>{copied ? <Check size={15} /> : <Copy size={15} />} Copy PGN</button></div></div>
            <div className="stack" style={{ gap: 6 }}><h2 className="h3">Arrows and marks</h2><p className="small muted">Drag with the right mouse button to draw an arrow, or right-click a square to mark it. Hold Shift for red. From the keyboard, go to a square on the board, press M, and press M again where it ends.</p></div>
          </>)}
        </div>
        <div className="panel-foot">
          <BoardNav ply={Math.max(0, line.indexOf(at))} total={line.length - 1} onPly={(p) => go(line[p])} onFlip={() => { setFlipped(!flipped); later({ flipped: !flipped }) }} />
          {book.chapters.length > 1 && <div className="pair">
            {before ? <Link className="btn sm" title={before.title} to={`/notebooks/${book.id}/${before.id}`}>Previous line</Link> : <button className="btn sm" disabled>Previous line</button>}
            {after ? <Link className="btn sm" title={after.title} to={`/notebooks/${book.id}/${after.id}`}>Next line</Link> : <button className="btn sm" disabled>Next line</button>}
          </div>}
          {hasMoves && <button className="btn primary block" onClick={() => void practice()}>Practice this line</button>}
        </div>
      </aside>
    </div>
  )
}

/** The note on one position. Kept as typed here, and cleaned for the PGN. */
function Note({ text, about, onText }: { text: string; about: string; onText: (note: string) => void }) {
  const [typed, setTyped] = useState(text)
  return <label className="field">Your note on {about}<textarea rows={3} maxLength={5000} value={typed} placeholder="What is the idea? What would you like to remember?" onChange={(e) => { setTyped(e.target.value); onText(cleanNote(e.target.value)) }} /></label>
}
