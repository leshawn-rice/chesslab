import { useMemo } from 'react'
import { PIECES } from './pieces'

const START: Record<string, number> = { q: 1, r: 2, b: 2, n: 2, p: 8 }
const WORTH: Record<string, number> = { q: 9, r: 5, b: 3, n: 3, p: 1 }

/** The pieces one side has taken, and how far ahead it is in material. */
export function Captured({ fen, by }: { fen: string; by: 'w' | 'b' }) {
  const { taken, ahead } = useMemo(() => {
    const board = fen.split(' ')[0]
    const count = (p: string, c: 'w' | 'b') => board.split(c === 'w' ? p.toUpperCase() : p).length - 1
    const them = by === 'w' ? 'b' : 'w'
    const kinds = Object.keys(START)
    return {
      taken: ['p', 'n', 'b', 'r', 'q'].flatMap((p) => Array<string>(Math.max(0, START[p] - count(p, them))).fill(p)),
      ahead: kinds.reduce((n, p) => n + WORTH[p] * (count(p, by) - count(p, them)), 0)
    }
  }, [fen, by])
  if (!taken.length && ahead <= 0) return null
  return (
    <span className="captured" title={ahead > 0 ? `Ahead by ${ahead}` : undefined}>
      {taken.map((p, i) => <span key={i} style={{ display: 'contents' }}>{PIECES[(by === 'w' ? 'b' : 'w') + p.toUpperCase()]({ svgStyle: { width: 18, height: 18, marginLeft: i && taken[i - 1] !== p ? 5 : 0 } })}</span>)}
      {ahead > 0 && <b>+{ahead}</b>}
    </span>
  )
}
