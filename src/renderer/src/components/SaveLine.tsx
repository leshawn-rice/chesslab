import { useState } from 'react'
import { BookPlus } from 'lucide-react'
import { Link } from 'react-router-dom'
import { openingName } from '@shared/openings'
import { START_FEN } from '@shared/position'
import { readLine, writeLine, type OwnLine } from '@shared/practice'
import { api } from '../api'
import { Segmented } from './ui'

/** Saves the moves on the board as a line to practice in the opening trainer. */
export function SaveLine({ startFen, moves, side: usual }: { startFen: string; moves: Array<{ san: string; note?: string }>; side: 'white' | 'black' }) {
  const [open, setOpen] = useState(false)
  const [side, setSide] = useState(usual)
  const [opening, setOpening] = useState('')
  const [name, setName] = useState('')
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null)
  if (startFen !== START_FEN) return null
  const pgn = writeLine(moves, side)
  const show = () => {
    const found = openingName(readLine(moves.map((m) => m.san).join(' ')).map((m) => m.uci))
    setSide(usual)
    setOpening(found?.split(/[:,]/)[0].trim() ?? 'My opening')
    setName(found?.split(/[:,]/).slice(1).join(',').trim() || moves.slice(-4).map((m) => m.san).join(' '))
    setResult(null)
    setOpen(true)
  }
  const save = async () => {
    try {
      const line: OwnLine = { id: crypto.randomUUID(), opening: opening.trim(), name: name.trim(), side, pgn }
      const added = await api('lines:add', [line])
      setResult({ ok: true, text: added ? 'Saved to the opening trainer.' : 'You already have this line.' })
      setOpen(false)
    } catch (e) { setResult({ ok: false, text: (e as Error).message }) }
  }
  return (
    <>
      {!open && <button className="btn sm quiet" disabled={!moves.length} title={moves.length ? undefined : 'Go to the last move of the line first'} onClick={show}><BookPlus size={15} /> Save as an opening line</button>}
      {open && <div className="stack" role="group" aria-label="Save as an opening line">
        <label className="field">Opening<input value={opening} maxLength={60} onChange={(e) => setOpening(e.target.value)} /></label>
        <label className="field">Name of the line<input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} /></label>
        <Segmented fill label="Practice as" value={side} onChange={setSide} options={[['white', 'I play White'], ['black', 'I play Black']]} />
        <p className="small faint">{pgn ? `Ends with ${pgn.replace(/\s*\{[^}]*\}/g, '').split(' ').at(-1)}, your last move in the line.` : 'There is no move of yours in this line yet.'}</p>
        <div className="row"><button className="btn quiet" onClick={() => setOpen(false)}>Cancel</button><button className="btn primary grow" disabled={!pgn || !opening.trim() || !name.trim()} onClick={() => void save()}>Save line</button></div>
      </div>}
      {result && <p className="small" role="status">{result.text} {result.ok && <Link to="/practice/openings">Practice it</Link>}</p>}
    </>
  )
}
