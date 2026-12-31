import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { exactResult, inTables, pieceCount, type TableMove, type TableResult } from '@shared/tablebase'
import { api } from '../api'

/** What a move leads to, for the side that plays it. */
const GROUPS = [['Wins', (m: TableMove) => m.wdl === 2], ['Draws', (m: TableMove) => Math.abs(m.wdl) < 2], ['Loses', (m: TableMove) => m.wdl === -2]] as const

/** The exact result of an ending with few pieces, and which moves keep it. Shows nothing in other positions. */
export function ExactResult({ fen, onPlay }: { fen: string; onPlay(uci: string): void }) {
  const [found, setFound] = useState<{ fen: string; result: TableResult | null } | null>(null)
  const possible = inTables(fen)
  useEffect(() => {
    if (!possible) return
    let on = true
    api('table:look', fen).then((result) => { if (on) setFound({ fen, result }) }).catch(console.error)
    return () => { on = false }
  }, [fen, possible])
  if (!possible || found?.fen !== fen) return null
  const { result } = found
  if (!result) return pieceCount(fen) === 5 ? <p className="small muted">The exact result of endings with 5 pieces needs a larger table. You can <Link to="/settings/analysis">download it in Settings</Link>.</p> : null
  if (!result.moves.length) return null
  return (
    <section className="exact" aria-label="Exact result">
      <p><b>{exactResult(result.wdl, fen.split(' ')[1] as 'w' | 'b')}</b> <span className="small faint">Exact result, from an endgame table</span></p>
      {GROUPS.map(([name, fits]) => {
        const moves = result.moves.filter(fits)
        return moves.length > 0 && <div key={name} className="exact-moves"><span className="small muted">{name}</span><div>{moves.map((m) => <button key={m.uci} className="chip" onClick={() => onPlay(m.uci)}>{m.san}</button>)}</div></div>
      })}
    </section>
  )
}
