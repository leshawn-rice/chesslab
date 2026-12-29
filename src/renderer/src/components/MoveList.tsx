import { useEffect, useRef } from 'react'
import type { Verdict } from '@shared/review'
import { useArrows } from './useArrows'
import { VerdictIcon } from './VerdictIcon'

interface Props {
  sans: string[]
  /** How many moves have been played in the position on show. */
  ply: number
  onSelect: (ply: number) => void
  /** What each move was worth. Only the weak ones are marked. */
  marks?: Verdict[]
  /** The first move shown is Black's. */
  blackFirst?: boolean
}
const weak = (v?: Verdict) => v === 'inaccuracy' || v === 'mistake' || v === 'blunder'
/** Numbered moves, one row for each pair. */
export function MoveList({ sans, ply, onSelect, marks, blackFirst = false }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const keys = useArrows(box, { upDown: true })
  useEffect(() => {
    const list = box.current
    if (!list) return
    // The list shrinks when something above it grows, such as the coach's comment.
    const center = () => { const on = list.querySelector<HTMLElement>('.on'); if (on) list.scrollTop = on.offsetTop + on.offsetHeight / 2 - list.clientHeight / 2 }
    center()
    const watch = new ResizeObserver(center)
    watch.observe(list)
    return () => watch.disconnect()
  }, [ply, sans.length])
  if (!sans.length) return <p className="small faint grow">Moves appear here as you play.</p>
  const skip = Number(blackFirst)
  const row = (i: number) => Math.floor((i + skip) / 2)
  const shade = (i: number) => (row(i) % 2 ? 'odd' : '')
  return (
    <div className="moves" ref={box} {...keys} role="group" aria-label="Moves" data-testid="moves">
      {sans.map((s, i) => [
        ((i + skip) % 2 === 0 || i === 0) && <span className={`n ${shade(i)}`} key={`n${i}`}>{row(i) + 1}.</span>,
        i === 0 && blackFirst && <span className="skipped" key="skipped">…</span>,
        <button key={i} className={`${shade(i)} ${ply === i + 1 ? 'on' : ''} ${marks?.[i] ?? ''}`} aria-current={ply === i + 1} onClick={() => onSelect(i + 1)}>{s}{weak(marks?.[i]) && <><VerdictIcon kind={marks![i]} size={17} /><span className="sr">, {marks![i]}</span></>}</button>
      ])}
      {(sans.length + skip) % 2 === 1 && <span className={shade(sans.length - 1)} />}
    </div>
  )
}
