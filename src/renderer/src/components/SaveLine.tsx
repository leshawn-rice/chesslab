import { useState } from 'react'
import { BookPlus } from 'lucide-react'
import { Link } from 'react-router-dom'
import { START_FEN } from '@shared/position'
import { joined, movesOfPgn, type Side } from '@shared/repertoire'
import { api } from '../api'
import { Segmented } from './ui'

/** Adds PGN text to the person's repertoire. Returns how many moves were new. */
export async function addToRepertoire(pgn: string, side: Side): Promise<number> {
  const { put, fresh } = joined(await api('repertoire:get'), movesOfPgn(pgn, side))
  if (put.length) await api('repertoire:change', { put, drop: [] })
  return fresh
}

/** Adds the moves on the board to the repertoire. */
export function SaveLine({ startFen, moves, side: usual }: { startFen: string; moves: Array<{ san: string; note?: string }>; side: Side }) {
  const [open, setOpen] = useState(false)
  const [side, setSide] = useState(usual)
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null)
  if (startFen !== START_FEN) return null
  const save = async () => {
    try {
      const n = await addToRepertoire(moves.map((m) => (m.note ? `${m.san} {${m.note.replace(/[{}]/g, '')}}` : m.san)).join(' '), side)
      setResult({ ok: true, text: n ? `Added ${n} ${n === 1 ? 'move' : 'moves'} to your ${side === 'white' ? 'White' : 'Black'} repertoire.` : 'These moves are already in your repertoire.' })
      setOpen(false)
    } catch (e) { setResult({ ok: false, text: (e as Error).message }) }
  }
  return (
    <>
      {!open && <button className="btn sm quiet" disabled={!moves.length} title={moves.length ? undefined : 'Go to the last move of the line first'} onClick={() => { setSide(usual); setResult(null); setOpen(true) }}><BookPlus size={15} /> Add to my repertoire</button>}
      {open && <div className="stack" role="group" aria-label="Add to my repertoire">
        <Segmented fill label="Practice as" value={side} onChange={setSide} options={[['white', 'I play White'], ['black', 'I play Black']]} />
        <p className="small faint">Adds every move up to {moves.at(-1)?.san}.</p>
        <div className="row"><button className="btn quiet" onClick={() => setOpen(false)}>Cancel</button><button className="btn primary grow" onClick={() => void save()}>Add these moves</button></div>
      </div>}
      {result && <p className="small" role="status">{result.text} {result.ok && <Link to={`/practice/repertoire?side=${side}`}>Open it</Link>}</p>}
    </>
  )
}
