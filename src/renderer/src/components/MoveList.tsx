import { useEffect, useRef } from 'react'

interface Props {
  sans: string[]
  /** How many moves have been played in the position on show. */
  ply: number
  onSelect: (ply: number) => void
  marks?: Array<{ cls: string; mark: string }>
  /** The first move shown is Black's. */
  blackFirst?: boolean
}
/** Numbered moves, one row for each pair. */
export function MoveList({ sans, ply, onSelect, marks, blackFirst = false }: Props) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const on = box.current?.querySelector<HTMLElement>('.on')
    if (on && box.current) box.current.scrollTop = on.offsetTop - box.current.clientHeight / 2
  }, [ply, sans.length])
  if (!sans.length) return <p className="small faint grow">Moves appear here as you play.</p>
  const skip = Number(blackFirst)
  const row = (i: number) => Math.floor((i + skip) / 2)
  const shade = (i: number) => (row(i) % 2 ? 'odd' : '')
  return (
    <div className="moves" ref={box} data-testid="moves">
      {sans.map((s, i) => [
        ((i + skip) % 2 === 0 || i === 0) && <span className={`n ${shade(i)}`} key={`n${i}`}>{row(i) + 1}.</span>,
        i === 0 && blackFirst && <span className="skipped" key="skipped">…</span>,
        <button key={i} className={`${shade(i)} ${ply === i + 1 ? 'on' : ''} ${marks?.[i]?.cls ?? ''}`} aria-current={ply === i + 1} onClick={() => onSelect(i + 1)}>{s}{marks?.[i]?.mark}</button>
      ])}
      {(sans.length + skip) % 2 === 1 && <span className={shade(sans.length - 1)} />}
    </div>
  )
}
