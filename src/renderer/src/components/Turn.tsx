import type { ReactNode } from 'react'
import { usePieces } from './pieces'

/** A line about whose move it is, with that side's king. */
export function Turn({ side, small, children }: { side: 'w' | 'b'; small?: boolean; children: ReactNode }) {
  const pieces = usePieces()
  return <p className={`turn ${small ? 'small muted' : ''}`}><span className="king" aria-hidden>{pieces[`${side}K`]()}</span><span>{children}</span></p>
}
