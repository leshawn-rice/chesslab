import { Chess } from 'chess.js'
import { Plus } from 'lucide-react'
import { CHECKMATE, formatEval, winChance, type Analysis } from '@shared/review'

/** A line in ordinary notation, with move numbers. */
export function readLine(fen: string, moves: string[]): string {
  const g = new Chess(fen)
  const out: string[] = []
  for (const m of moves.slice(0, 10)) {
    const [, turn, , , , n] = g.fen().split(' ')
    try { out.push(`${turn === 'w' ? `${n}. ` : out.length ? '' : `${n}... `}${g.move(m).san}`) } catch { break }
  }
  return out.join(' ')
}

/** The engine's best lines in a position, live, with a switch. */
export function EngineLines({ fen, on, onToggle, view: { analysis, done, error }, onPlay, onPoint, onKeep }: {
  fen: string; on: boolean; onToggle: () => void; view: { analysis: Analysis | null; done: boolean; error: string }; onPlay: (uci: string) => void
  /** Which line the mouse is on. */
  onPoint?: (i: number) => void
  /** Adds a whole line to what is being written. */
  onKeep?: (moves: string[]) => void
}) {
  const here = new Chess(fen), over = here.isGameOver(), lines = analysis?.lines ?? []
  const verdict = over ? (here.isCheckmate() ? { cp: here.turn() === 'b' ? CHECKMATE : -CHECKMATE, best: null } : { cp: 0, best: null }) : lines[0] ? { ...lines[0], best: null } : null
  return (
    <section className="lines" aria-label="Engine lines">
      <div className="row">
        <b className="num lines-score" data-testid="score">{verdict ? formatEval(verdict) : on ? '…' : '–'}</b>
        <span className="grow small faint num">{over ? '' : !on ? 'Engine off' : analysis ? `Depth ${analysis.depth}${done ? '' : ', still looking'}` : 'Looking…'}</span>
        <button className={`btn sm ${on ? 'on' : ''}`} aria-pressed={on} onClick={onToggle}>Engine</button>
      </div>
      {over && <p className="small muted">{here.isCheckmate() ? 'Checkmate.' : here.isStalemate() ? 'Stalemate.' : 'This position is a draw.'}</p>}
      {error && <div className="note bad" role="alert"><b>The engine stopped</b>{error}</div>}
      {lines.map((l, i) => {
        const line = (
          <button key={i} className="engine-line" data-testid="engine-line" title="Play the first move of this line" onClick={() => onPlay(l.moves[0])} onMouseEnter={() => onPoint?.(i)} onMouseLeave={() => onPoint?.(0)}>
            <b className={`num chip ${winChance({ ...l, best: null }) < 50 ? 'dark' : ''}`}>{formatEval({ ...l, best: null })}</b><span>{readLine(fen, l.moves)}</span>
          </button>
        )
        return onKeep ? <div key={i} className="row engine-keep">{line}<button className="btn sm quiet" aria-label={`Add engine line ${i + 1} to your line`} title="Add these moves to your line" onClick={() => onKeep(l.moves.slice(0, 10))}><Plus size={15} /></button></div> : line
      })}
    </section>
  )
}
