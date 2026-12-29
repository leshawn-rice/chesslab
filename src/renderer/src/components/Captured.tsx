import { useMemo } from 'react'
import { usePieces } from './pieces'

const WORTH: Record<string, number> = { q: 9, r: 5, b: 3, n: 3, p: 1 }

/** The pieces one side has taken since the starting position, and how far ahead it is in material. */
export function Captured({ start, fen, by }: { start: string; fen: string; by: 'w' | 'b' }) {
  const pieces = usePieces()
  const { taken, ahead } = useMemo(() => {
    const count = (p: string, c: 'w' | 'b', at = fen) => at.split(' ')[0].split(c === 'w' ? p.toUpperCase() : p).length - 1
    const them = by === 'w' ? 'b' : 'w'
    const kinds = Object.keys(WORTH)
    return {
      taken: ['p', 'n', 'b', 'r', 'q'].flatMap((p) => Array<string>(Math.max(0, count(p, them, start) - count(p, them))).fill(p)),
      ahead: kinds.reduce((n, p) => n + WORTH[p] * (count(p, by) - count(p, them)), 0)
    }
  }, [start, fen, by])
  if (!taken.length && ahead <= 0) return null
  return (
    <span className="captured" title={ahead > 0 ? `Ahead by ${ahead}` : undefined}>
      {taken.map((p, i) => <span key={i} style={{ display: 'contents' }}>{pieces[(by === 'w' ? 'b' : 'w') + p.toUpperCase()]({ svgStyle: { width: 18, height: 18, marginLeft: i && taken[i - 1] !== p ? 5 : 0 } })}</span>)}
      {ahead > 0 && <b><span aria-hidden>+{ahead}</span><span className="sr">Ahead by {ahead}</span></b>}
    </span>
  )
}
