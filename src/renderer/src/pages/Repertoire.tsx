import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Copy, CornerLeftUp, Download, FileUp, Flag, Plus, SearchCheck, Trash2, Undo2 } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { Chess } from 'chess.js'
import { readText } from '@shared/pgn'
import type { Judged } from '@shared/api'
import type { OpeningCourse } from '@shared/practice'
import { asMain, dropped, isMine, joined, movesOfPgn, movesOfTree, refOf, treeOfMoves, unanswered, type RepChange, type RepMove, type Side } from '@shared/repertoire'
import { formatEval } from '@shared/review'
import { addMove, inMainLine, lineThrough, movesTo, treeToPgn } from '@shared/tree'
import { useEngine } from '../analysis'
import { api } from '../api'
import { AddToNotebook } from '../components/AddToNotebook'
import { Board, type Arrow } from '../components/Board'
import { BoardNav } from '../components/BoardNav'
import { MoveTree } from '../components/MoveTree'
import { OpeningLine } from '../components/OpeningLine'
import { Back, Segmented } from '../components/ui'
import { forget, NOTE, useKept } from '../components/useKept'

const NAME = { white: 'White', black: 'Black' }
const count = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`

export function RepertoirePage() {
  const [params, setParams] = useSearchParams()
  const side: Side = params.get('side') === 'black' ? 'black' : 'white'
  const [all, setAll] = useState<RepMove[] | null>(null)
  const [error, setError] = useState('')
  useEffect(() => { api('repertoire:get').then(setAll).catch((e) => setError(e.message)) }, [])
  if (!all) return <div className="page">{error ? <div className="note bad" role="alert">{error}</div> : <p className="faint">Loading…</p>}</div>
  return <Editor key={side + params.get('at')} at={params.get('at')?.split(',') ?? []} side={side} all={all} onAll={setAll} onSide={(s) => setParams({ side: s }, { replace: true })} />
}

function Editor({ at: first, side, all, onAll, onSide }: { at: string[]; side: Side; all: RepMove[]; onAll: (m: RepMove[]) => void; onSide: (s: Side) => void }) {
  const rep = useMemo(() => treeOfMoves(all, side), [all, side])
  const { tree, moves, joins } = rep
  /** The moves on the board. Entries are numbered afresh after a change, so the place is kept as moves. */
  const [path, setPath] = useState(first)
  const [tip, setTip] = useState(first)
  const [adding, setAdding] = useState(false)
  const [engine, setEngine] = useState(false)
  const [undo, setUndo] = useState<{ what: string; change: RepChange } | null>(null)
  const [message, setMessage] = useState<{ kind: string; text: string } | null>(null)
  const [copied, setCopied] = useState(false)
  const find = (uci: string[]) => uci.reduce((id, u) => tree.nodes[id].children.find((c) => tree.nodes[c].uci === u) ?? id, 0)
  const at = find(path), node = tree.nodes[at], move = moves.get(at)
  const line = useMemo(() => lineThrough(tree, find(tip)), [tree, tip])
  const total = moves.size
  const open = useMemo(() => unanswered(rep), [rep])
  const { analysis, done, error: stopped } = useEngine(engine && !new Chess(node.fen).isGameOver() ? node.fen : null)
  const best = analysis?.lines[0]
  const joinedAt = joins.get(at)
  const [judged, setJudged] = useState<{ of: string; judged: Judged } | null>(null)
  const place = movesTo(tree, at)
  useEffect(() => {
    if (!move || !isMine(move) || place.length > 80) return
    let gone = false
    const t = setTimeout(() => { api('openings:judge', { moves: place, color: side === 'white' ? 'w' : 'b' }).then((j) => { if (!gone) setJudged({ of: place.join(), judged: j }) }).catch(() => {}) }, 300)
    return () => { gone = true; clearTimeout(t) }
  }, [place.join()])
  const doubt = judged?.of === place.join() && judged.judged.verdict !== 'best' && judged.judged.verdict !== 'good' ? judged.judged : null

  const select = (id: number) => { const p = movesTo(tree, id); setPath(p); if (!line.includes(id)) setTip(p) }
  const change = async (c: RepChange, what: string) => {
    const touched = new Set([...c.put, ...c.drop].map(refOf))
    const before = all.filter((m) => touched.has(refOf(m))), had = new Set(before.map(refOf))
    try {
      onAll(await api('repertoire:change', c))
      setUndo({ what, change: { put: before, drop: c.put.filter((m) => !had.has(refOf(m))).map(({ side, key, uci }) => ({ side, key, uci })) } })
      setMessage(null)
      return true
    } catch (e) { setMessage({ kind: 'bad', text: (e as Error).message }); return false }
  }
  const takeBack = async () => {
    try { onAll(await api('repertoire:change', undo!.change)); setUndo(null); setMessage(null) } catch (e) { setMessage({ kind: 'bad', text: (e as Error).message }) }
  }
  const play = async (uci: string) => {
    const known = node.children.find((c) => tree.nodes[c].uci === uci)
    if (known !== undefined) return select(known)
    // A line that joined another goes on there.
    if (joinedAt !== undefined) {
      const there = tree.nodes[joinedAt].children.find((c) => tree.nodes[c].uci === uci)
      if (there !== undefined) return select(there)
    }
    const next = addMove(tree, at, uci)
    const { put } = joined(all, movesOfTree(next.tree, side))
    if (await change({ put, drop: [] }, `Added ${next.tree.nodes[next.id].san}`)) { const p = [...movesTo(tree, at), uci]; setPath(p); setTip(p) }
  }
  const remove = async () => {
    const gone = dropped(all, move!)
    const p = movesTo(tree, node.parent)
    if (await change({ put: [], drop: gone.map(({ side, key, uci }) => ({ side, key, uci })) }, gone.length === 1 ? `Deleted ${node.san}` : `Deleted ${node.san} and ${count(gone.length - 1, 'move')} after it`)) { setPath(p); setTip(p) }
  }
  const add = async (pgn: string, from: string) => {
    const { put, fresh } = joined(all, movesOfPgn(pgn, side))
    if (!put.length) return setMessage({ kind: 'info', text: 'You already have all of those moves.' })
    if (await change({ put, drop: [] }, `Added ${count(fresh, 'move')} from ${from}`)) setAdding(false)
  }
  const copy = async () => {
    try { await navigator.clipboard.writeText(treeToPgn(tree, { Event: `Repertoire for ${NAME[side]}` })); setCopied(true); setTimeout(() => setCopied(false), 1500) } catch { setMessage({ kind: 'bad', text: 'Your system did not let ChessLab copy that.' }) }
  }
  const save = async () => {
    try { const name = await api('repertoire:export', side); if (name) setMessage({ kind: 'good', text: `Saved as ${name}.` }) } catch (e) { setMessage({ kind: 'bad', text: (e as Error).message }) }
  }

  const arrows: Arrow[] = (joinedAt === undefined ? node : tree.nodes[joinedAt]).children.map((c, i) => ({ from: tree.nodes[c].uci.slice(0, 2), to: tree.nodes[c].uci.slice(2, 4), ...(i ? { color: '#8a93a6' } : {}) }))
  const turn = node.fen.split(' ')[1] as 'w' | 'b'
  const myTurn = (turn === 'w') === (side === 'white')
  return (
    <div className="table">
      <div><Board fen={node.fen} orientation={side} movable={turn} onMove={(u) => void play(u)} lastMove={node.uci || null} arrows={arrows} /></div>
      <aside className="side panel">
        <div className="panel-head">
          <div><Back to="/practice/openings" label="Opening trainer" /><h1>My repertoire</h1></div>
          <Segmented fill label="Color" value={side} onChange={onSide} options={[['white', 'With White'], ['black', 'With Black']]} />
        </div>
        <div className="panel-body">
          {adding || !total ? <AddMoves side={side} empty={!total} onAdd={add} onCancel={() => setAdding(false)} /> : <>
            <OpeningLine startFen={tree.nodes[0].fen} moves={movesTo(tree, at)} />
            <MoveTree tree={tree} at={at} onSelect={select} mark={(id) => <>{moves.get(id)?.hard && <Flag size={12} className="rep-hard" aria-label="Marked as difficult" />}{open.includes(id) && <span className="tag warn">no answer</span>}{joins.has(id) && <button className="link small" onClick={() => select(joins.get(id)!)}>same position as another line</button>}</>} />
            {move && <MoveNote key={refOf(move)} move={move} onSave={(note) => change({ put: [{ ...move, note }], drop: [] }, `Changed the note on ${move.san}`)} />}
            {!move && <p className="small muted">Play a move for either side to add it. {open.length ? `${count(open.length, 'position')} still ${open.length === 1 ? 'needs' : 'need'} an answer from you.` : ''}</p>}
            {move && <div className="row wrap">
              {isMine(move) && <button className={`btn sm ${move.hard ? 'on' : ''}`} aria-pressed={move.hard} onClick={() => void change({ put: [{ ...move, hard: !move.hard }], drop: [] }, move.hard ? `${move.san} is no longer marked` : `Marked ${move.san} as difficult`)}><Flag size={14} /> Difficult</button>}
              {!inMainLine(tree, at) && tree.nodes[node.parent].children[0] !== at && <button className="btn sm" onClick={() => void change({ put: asMain(all, move), drop: [] }, `Made ${move.san} the main move`)}><CornerLeftUp size={14} /> Make this the main move</button>}
              <button className="btn sm quiet" onClick={() => void remove()}><Trash2 size={14} /> Delete from here</button>
            </div>}
            {doubt && <div className="note bad" data-testid="doubt"><b>Stockfish does not like {node.san}</b>{doubt.says}</div>}
            {myTurn && at !== 0 && !node.children.length && joinedAt === undefined && <div className="note info"><b>What do you play here?</b>Make your move on the board to add it.</div>}
            <div className="row">
              <button className={`btn sm ${engine ? 'on' : ''}`} aria-pressed={engine} onClick={() => setEngine(!engine)}>Engine</button>
              {engine && <span className="small muted grow" data-testid="engine-says">{stopped || (best ? `${formatEval({ ...best, best: null })}, best is ${new Chess(node.fen).move(best.moves[0]).san}${done ? '' : ' so far'}` : 'Looking…')}</span>}
            </div>
          </>}
          {undo && <div className="row small" role="status"><span className="grow muted">{undo.what}.</span><button className="btn sm quiet" onClick={() => void takeBack()}><Undo2 size={14} /> Undo</button></div>}
          {message && <div className={`note ${message.kind}`} role="status">{message.text}</div>}
        </div>
        {total > 0 && !adding && <div className="panel-foot">
          <BoardNav ply={Math.max(0, line.indexOf(at))} total={line.length - 1} onPly={(p) => select(line[p])} />
          <Link className="btn primary" to={`/practice/repertoire/practice?side=${side}`}>Practice it</Link>
          <Link className="btn block" to={`/practice/repertoire/check?side=${side}`}><SearchCheck size={16} /> Find weak spots</Link>
          <button className="btn block" onClick={() => { setAdding(true); setMessage(null) }}><Plus size={16} /> Add an opening or a PGN</button>
          <AddToNotebook make={() => ({ title: `My openings with ${NAME[side]}`, pgn: treeToPgn(tree, { Event: `Repertoire for ${NAME[side]}` }), flipped: side === 'black' })} />
          <div className="row">
            <button className="btn sm quiet grow" onClick={() => void copy()}>{copied ? <Check size={14} /> : <Copy size={14} />} Copy PGN</button>
            <button className="btn sm quiet grow" onClick={() => void save()}><Download size={14} /> Save as PGN</button>
          </div>
        </div>}
      </aside>
    </div>
  )
}

/** A note that is not saved yet is still there after looking at another move. */
function MoveNote({ move, onSave }: { move: RepMove; onSave: (note: string) => Promise<boolean> }) {
  const key = NOTE + refOf(move)
  const [text, setText] = useKept(key, move.note)
  const clean = text.replace(/[{}]/g, '').replace(/\s+/g, ' ').trim()
  // Without changes there is nothing to keep, so the field follows the saved note again.
  const settle = () => { if (clean === move.note) forget(key) }
  return (
    <div className="stack" style={{ gap: 6 }}>
      <label className="field">Your note on {move.san}<textarea rows={2} maxLength={2000} value={text} placeholder="Why this move? What is the plan?" onChange={(e) => setText(e.target.value)} onBlur={settle} /></label>
      {clean !== move.note && <button className="btn sm start" onClick={() => void onSave(clean).then((ok) => { if (ok) forget(key, text) })}>Save note</button>}
    </div>
  )
}

/** Built-in openings and PGN text, to start or extend a repertoire with. */
function AddMoves({ side, empty, onAdd, onCancel }: { side: Side; empty: boolean; onAdd: (pgn: string, from: string) => Promise<void>; onCancel: () => void }) {
  const [courses, setCourses] = useState<OpeningCourse[]>([])
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const file = useRef<HTMLInputElement>(null)
  useEffect(() => { api('practice:content').then((c) => setCourses(c.openings.filter((o) => o.side === side).sort((a, b) => a.level - b.level))).catch((e) => setError(e.message)) }, [side])
  const go = (pgn: string, from: string) => { setError(''); onAdd(pgn, from).catch((e) => setError((e as Error).message)) }
  return <>
    <p className="prose">{empty ? `Build the openings you want to play with ${NAME[side]}. Start with one of these, paste a PGN, or make moves on the board.` : 'New moves join the ones you have. Nothing you have is changed.'}</p>
    <div className="stack" style={{ gap: 6 }}>
      {courses.map((o) => <button key={o.id} className="btn rep-course" onClick={() => go(o.lines.map((l) => `[Event "${o.id}"]\n\n${l.pgn} *`).join('\n\n'), o.name)}><Plus size={15} /><span className="grow">{o.name}</span><span className="small faint">{o.lines.length === 1 ? '1 line' : `${o.lines.length} lines`}</span></button>)}
    </div>
    <label className="field">Moves or PGN<textarea rows={4} className="mono small" spellCheck={false} value={text} placeholder="1. e4 c5 2. Nf3 d6 (2... Nc6 3. Bb5) 3. d4" onChange={(e) => setText(e.target.value)} /></label>
    <input ref={file} type="file" accept=".pgn,.txt" hidden data-testid="pgn-file" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; if (f.size > 5_000_000) return setError('That file is too large for a repertoire.'); void f.arrayBuffer().then((b) => go(readText(new Uint8Array(b)), f.name)) }} />
    <div className="row wrap">
      <button className="btn primary" disabled={!text.trim()} onClick={() => go(text, 'the PGN')}>Add these moves</button>
      <button className="btn" onClick={() => file.current?.click()}><FileUp size={16} /> Open a file</button>
      {!empty && <button className="btn quiet" onClick={onCancel}>Cancel</button>}
    </div>
    {error && <div className="note bad" role="alert">{error}</div>}
  </>
}
