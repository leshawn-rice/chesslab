import { useEffect, useMemo, useState } from 'react'
import { Chess } from 'chess.js'
import { Copy } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import type { Chapter, Notebook } from '@shared/notebook'
import { GROUPS, type ReadyHead } from '@shared/playbooks'
import type { PracticeContent } from '@shared/practice'
import { START_FEN } from '@shared/position'
import { lineThrough, movesTo, type Tree } from '@shared/tree'
import { api } from '../api'
import { AddToNotebook } from '../components/AddToNotebook'
import { Board } from '../components/Board'
import { BoardNav } from '../components/BoardNav'
import { MoveTree } from '../components/MoveTree'
import { OpeningLine } from '../components/OpeningLine'
import { Turn } from '../components/Turn'
import { Back, Empty, PageHeader } from '../components/ui'
import { useDrill } from '../drill'
import { useApp } from '../state'

const GROUP_LIST = Object.entries(GROUPS) as [ReadyHead['group'], string][]

/** The playbooks that come with ChessLab, below the person's own. They can be hidden. */
export function ReadyPlaybooks() {
  const { settings, setSetting } = useApp()
  const [all, setAll] = useState<ReadyHead[]>([])
  const [error, setError] = useState('')
  useEffect(() => { api('notebooks:ready').then(setAll).catch((e) => setError(e.message)) }, [])
  const show = (on: boolean) => void setSetting('readyPlaybooks', on ? '' : 'off').catch((e) => setError((e as Error).message))
  if (error) return <div className="note bad" role="alert">{error}</div>
  if (!all.length) return null
  if (settings.readyPlaybooks === 'off') return <button className="btn sm quiet start" onClick={() => show(true)}>Show the ready-made playbooks</button>
  return (
    <section className="stack" aria-labelledby="ready-title" data-testid="ready">
      <div className="row"><h2 id="ready-title" className="grow">Ready-made playbooks</h2><button className="btn sm quiet" aria-label="Hide the ready-made playbooks" onClick={() => show(false)}>Hide</button></div>
      <p className="muted">These come with ChessLab. Read a line, or practice it with the coach. To change one, make a copy.</p>
      {GROUP_LIST.map(([group, title]) => (
        <div key={group} className="stack">
          <h3 className="h3">{title}</h3>
          <div className="grid">
            {all.filter((b) => b.group === group).map((b) => (
              <Link key={b.id} to={`/notebooks/${b.id}`} className="card stack" data-testid="ready-playbook">
                <h4 className="h3">{b.name}</h4>
                <p className="small">{b.about}</p>
                <p className="small muted">{b.chapters} lines · {b.level}</p>
              </Link>
            ))}
          </div>
        </div>
      ))}
    </section>
  )
}

/** One ready-made playbook: its lines, a copy to change, and what goes with it elsewhere in ChessLab. */
export function ReadyBook({ id }: { id: string }) {
  const { courses } = useApp()
  const { startPosition } = useDrill()
  const navigate = useNavigate()
  const [book, setBook] = useState<Notebook | null | undefined>(undefined)
  const [practice, setPractice] = useState<PracticeContent | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const fail = (e: unknown) => setError((e as Error).message)
  useEffect(() => { api('notebooks:get', id).then(setBook).catch(fail); api('practice:content').then(setPractice).catch(fail) }, [id])
  if (book === null) return <div className="page"><Empty title="That playbook does not exist"><Link className="btn" to="/notebooks">All playbooks</Link></Empty></div>
  if (!book?.ready) return <div className="page">{error ? <div className="note bad" role="alert">{error}</div> : <p className="faint">Loading…</p>}</div>
  const { about, level, lessons, openings, positions } = book.ready
  const copy = async () => {
    setBusy(true); setError('')
    try { navigate(`/notebooks/${await api('notebooks:copy', id)}`) } catch (e) { fail(e); setBusy(false) }
  }
  const linked = {
    lessons: courses.flatMap((c) => c.lessons).filter((l) => lessons.includes(l.id)),
    openings: practice?.openings.filter((o) => openings.includes(o.id)) ?? [],
    positions: practice?.positions.filter((p) => positions.includes(p.id)) ?? []
  }
  return (
    <div className="page narrow">
      <PageHeader title={book.name} back={{ to: '/notebooks', label: 'Playbooks' }} sub={about}>
        <button className="btn" disabled={busy} onClick={() => void copy()}><Copy size={16} /> Make my own copy</button>
      </PageHeader>
      {error && <div className="note bad" role="alert">{error}</div>}
      <section className="card stack">
        <p className="small muted">{book.chapters.length} lines · {level} · comes with ChessLab</p>
        <ol className="chapters">
          {book.chapters.map((c) => (
            <li key={c.id} data-testid="chapter">
              <Link to={`/notebooks/${id}/${c.id}`}>{c.title}</Link>
              <Link className="btn sm" style={{ flex: 'none' }} aria-label={`Practice ${c.title}`} to={`/notebooks/${id}/${c.id}/practice`}>Practice</Link>
            </li>
          ))}
        </ol>
      </section>
      {linked.positions.length > 0 && <section className="card stack">
        <h2>Play it out</h2>
        <p className="small muted">In these positions several moves are good, so there is no line to follow. You play against Stockfish.</p>
        <div className="row wrap">{linked.positions.map((p) => <button key={p.id} className="btn sm" onClick={() => void startPosition(p).catch(fail)}>{p.title}</button>)}</div>
      </section>}
      {linked.lessons.length + linked.openings.length > 0 && <section className="card stack">
        <h2>More about this</h2>
        <div className="row wrap">
          {linked.lessons.map((l) => <Link key={l.id} className="btn sm" to={`/lesson/${l.id}`}>Lesson: {l.title}</Link>)}
          {linked.openings.map((o) => <Link key={o.id} className="btn sm" to={`/practice/openings/${o.id}`}>Opening trainer: {o.name}</Link>)}
        </div>
      </section>}
    </div>
  )
}

/** A line of a ready-made playbook, for reading. Only its own moves can be played on the board. */
export function ReadyLine({ chapter, book, tree }: { chapter: Chapter; book: Notebook; tree: Tree }) {
  const [at, setAt] = useState(0)
  const [tip, setTip] = useState(0)
  const [flipped, setFlipped] = useState(chapter.flipped)
  const [other, setOther] = useState(false)
  const node = tree.nodes[at]
  const line = useMemo(() => lineThrough(tree, tip), [tree, tip])
  const here = useMemo(() => new Chess(node.fen), [node.fen])
  const go = (id: number) => { setAt(id); setOther(false); if (!line.includes(id)) setTip(id) }
  const play = (uci: string) => { const next = node.children.find((c) => tree.nodes[c].uci === uci); if (next === undefined) setOther(true); else go(next) }
  const index = book.chapters.findIndex((c) => c.id === chapter.id)
  const [before, after] = [book.chapters[index - 1], book.chapters[index + 1]]
  return (
    <div className="table">
      <div><Board fen={node.fen} orientation={flipped ? 'black' : 'white'} movable={here.isGameOver() ? null : here.turn()} onMove={play} lastMove={node.uci || null} marks={node.marks} /></div>
      <aside className="side panel">
        <div className="panel-head">
          <div><Back to={`/notebooks/${book.id}`} label={book.name} /><h1>{chapter.title}</h1></div>
          {!here.isGameOver() && <Turn side={here.turn()} small>{here.turn() === 'w' ? 'White' : 'Black'} to move</Turn>}
        </div>
        <div className="panel-body">
          {other && <div className="note info" role="status">That move is not in this line. To add moves of your own, copy the line first.</div>}
          {tree.nodes[0].fen === START_FEN && <OpeningLine startFen={START_FEN} moves={movesTo(tree, at)} />}
          <MoveTree tree={tree} at={at} onSelect={go} />
        </div>
        <div className="panel-foot">
          <BoardNav ply={Math.max(0, line.indexOf(at))} total={line.length - 1} onPly={(p) => go(line[p])} onFlip={() => setFlipped(!flipped)} />
          {book.chapters.length > 1 && <div className="pair">
            {before ? <Link className="btn sm" title={before.title} to={`/notebooks/${book.id}/${before.id}`}>Previous line</Link> : <button className="btn sm" disabled>Previous line</button>}
            {after ? <Link className="btn sm" title={after.title} to={`/notebooks/${book.id}/${after.id}`}>Next line</Link> : <button className="btn sm" disabled>Next line</button>}
          </div>}
          <Link className="btn primary block" to={`/notebooks/${book.id}/${chapter.id}/practice`}>Practice this line</Link>
          <AddToNotebook label="Copy to my playbooks" make={() => ({ title: chapter.title, pgn: chapter.pgn, flipped: chapter.flipped })} />
        </div>
      </aside>
    </div>
  )
}
