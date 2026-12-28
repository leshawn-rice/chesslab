import type { ReactNode } from 'react'
import { useApp } from '../state'

/** Whether letters and numbers sit beside the board, not on its squares. */
export const useOutside = () => useApp().settings.coordinates === 'outside'

/** Puts the letters and numbers beside a board, if the person wants them there. The board gets a little smaller, so that the whole still fits. */
export function Coordinates({ orientation = 'white', shown = true, children }: { orientation?: 'white' | 'black'; shown?: boolean; children: ReactNode }) {
  if (!useOutside()) return children
  const files = [...'abcdefgh'], ranks = [...'87654321']
  if (orientation === 'black') { files.reverse(); ranks.reverse() }
  return (
    <div className="framed">
      {children}
      <div className="ranks" aria-hidden>{shown && ranks.map((r) => <span key={r}>{r}</span>)}</div>
      <div className="files" aria-hidden>{shown && files.map((f) => <span key={f}>{f}</span>)}</div>
    </div>
  )
}
