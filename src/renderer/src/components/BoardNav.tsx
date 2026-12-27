import { useEffect } from 'react'
import { ArrowUpDown, ChevronFirst, ChevronLast, ChevronLeft, ChevronRight } from 'lucide-react'

/** Steps through a game with buttons or the arrow keys. */
export function BoardNav({ ply, total, onPly, onFlip }: { ply: number; total: number; onPly: (ply: number) => void; onFlip?: () => void }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest?.('input, select, textarea')) return
      const to = { ArrowLeft: ply - 1, ArrowRight: ply + 1, Home: 0, End: total }[e.key]
      if (to === undefined) return
      e.preventDefault()
      onPly(Math.max(0, Math.min(total, to)))
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [ply, total, onPly])
  return (
    <div className="board-nav" role="group" aria-label="Step through the moves">
      <button className="btn sm" aria-label="First position" title="First position (Home)" disabled={ply === 0} onClick={() => onPly(0)}><ChevronFirst size={18} /></button>
      <button className="btn sm" aria-label="Previous move" title="Previous move (left arrow)" disabled={ply === 0} onClick={() => onPly(ply - 1)}><ChevronLeft size={18} /></button>
      <button className="btn sm" aria-label="Next move" title="Next move (right arrow)" disabled={ply === total} onClick={() => onPly(ply + 1)}><ChevronRight size={18} /></button>
      <button className="btn sm" aria-label="Latest position" title="Latest position (End)" disabled={ply === total} onClick={() => onPly(total)}><ChevronLast size={18} /></button>
      {onFlip && <button className="btn sm" aria-label="Flip the board" title="Flip the board" onClick={onFlip}><ArrowUpDown size={16} /></button>}
    </div>
  )
}
