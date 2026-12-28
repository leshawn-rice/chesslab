import { useMemo, useState } from 'react'
import { Plus } from 'lucide-react'
import { openingName } from '@shared/openings'
import { readPasted, START_FEN } from '@shared/position'
import { writeLine, type OwnLine } from '@shared/practice'
import { allLines, moveNumber, readTree } from '@shared/tree'
import { api } from '../api'
import { Segmented } from './ui'

const MOST = 100

/** The lines in a pasted PGN, one for each way it branches, named after the move that sets it apart. */
function linesIn(text: string, side: 'white' | 'black'): { lines: Array<{ name: string; pgn: string }>; opening: string | null } {
  const got = readPasted(text)
  if (got.kind === 'position') throw new Error('That is a position. Paste the moves from the start instead.')
  const lines = new Map<string, string>()
  let opening: string | null = null
  got.pgns.forEach((pgn, n) => {
    const tree = readTree(pgn)
    if (tree.nodes[0].fen !== START_FEN) throw new Error('Opening lines have to begin at the normal starting position.')
    for (const path of allLines(tree)) {
      const moves = path.map((id) => tree.nodes[id])
      const line = writeLine(moves, side)
      if (!line || lines.has(line)) continue
      opening ??= openingName(moves.map((m) => m.uci))
      const turn = path.filter((id) => tree.nodes[tree.nodes[id].parent].children[0] !== id).map((id) => `${moveNumber(tree, id)} ${tree.nodes[id].san}`)
      lines.set(line, `${got.pgns.length > 1 ? `Game ${n + 1}: ` : ''}${turn.join(', ') || 'Main line'}`.slice(0, 80))
    }
  })
  if (!lines.size) throw new Error('There is no move of yours in those lines.')
  if (lines.size > MOST) throw new Error(`That has ${lines.size} lines. Paste at most ${MOST} at a time.`)
  return { lines: [...lines].map(([pgn, name]) => ({ pgn, name })), opening: (opening as string | null)?.split(/[:,]/)[0].trim() ?? null }
}

/** Adds the person's own lines to the opening trainer from pasted moves. */
export function AddLines({ onAdded }: { onAdded: () => void }) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [side, setSide] = useState<'white' | 'black'>('white')
  const [typed, setTyped] = useState('')
  const [message, setMessage] = useState<{ kind: string; text: string } | null>(null)
  const found = useMemo(() => { if (!text.trim()) return null; try { return linesIn(text, side) } catch (e) { return (e as Error).message } }, [text, side])
  const name = typed || (typeof found === 'object' && found?.opening) || ''
  const add = async () => {
    if (!found || typeof found === 'string') return
    try {
      const n = await api('lines:add', found.lines.map((l): OwnLine => ({ ...l, id: crypto.randomUUID(), side, opening: name.trim() })))
      setMessage({ kind: 'good', text: n ? `Added ${n} ${n === 1 ? 'line' : 'lines'} to ${name.trim()}.` : 'You already have those lines.' })
      setText(''); setTyped(''); setOpen(false)
      onAdded()
    } catch (e) { setMessage({ kind: 'bad', text: (e as Error).message }) }
  }
  return (
    <section className="card stack">
      <div className="row"><div className="grow"><h2>Your own lines</h2><p className="small muted">Paste them here, or save one from a review or the analysis board.</p></div>
        {!open && <button className="btn" onClick={() => { setOpen(true); setMessage(null) }}><Plus size={17} /> Add lines</button>}</div>
      {open && <>
        <label className="field">Moves or PGN<textarea rows={4} className="mono small" spellCheck={false} value={text} placeholder="1. e4 c5 2. Nf3 d6 (2... Nc6 3. Bb5) 3. d4" onChange={(e) => setText(e.target.value)} /></label>
        <div className="row wrap" style={{ alignItems: 'flex-end' }}>
          <Segmented label="Practice as" value={side} onChange={setSide} options={[['white', 'I play White'], ['black', 'I play Black']]} />
          <label className="field grow">Name of the opening<input value={name} maxLength={60} onChange={(e) => setTyped(e.target.value)} /></label>
        </div>
        {found && <p className="small muted" role="status">{typeof found === 'string' ? found : `${found.lines.length === 1 ? 'One line' : `${found.lines.length} lines, one for each variation`}.`}</p>}
        <div className="row"><button className="btn primary" disabled={!found || typeof found === 'string' || !name.trim()} onClick={() => void add()}>Add to the trainer</button><button className="btn quiet" onClick={() => setOpen(false)}>Cancel</button></div>
      </>}
      {message && <div className={`note ${message.kind}`} role="status">{message.text}</div>}
    </section>
  )
}
