import { useEffect, useRef } from 'react'

/** Numbered moves. `ply` is how many moves have been played in the position on show. */
export function MoveList({ sans, ply, onSelect, marks }: { sans: string[]; ply: number; onSelect: (ply: number) => void; marks?: Array<{ cls: string; mark: string }> }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const on = box.current?.querySelector<HTMLElement>('.on')
    if (on && box.current) box.current.scrollTop = on.offsetTop - box.current.clientHeight / 2
  }, [ply, sans.length])
  if (!sans.length) return <p className="small faint grow">Moves appear here as you play.</p>
  return (
    <div className="moves" ref={box} data-testid="moves">
      {sans.map((s, i) => [
        i % 2 === 0 && <span className={`n ${i % 4 ? 'odd' : ''}`} key={`n${i}`}>{i / 2 + 1}.</span>,
        <button key={i} className={`${i % 4 > 1 ? 'odd' : ''} ${ply === i + 1 ? 'on' : ''} ${marks?.[i]?.cls ?? ''}`} aria-current={ply === i + 1} onClick={() => onSelect(i + 1)}>{s}{marks?.[i]?.mark}</button>
      ])}
      {sans.length % 2 === 1 && <span className={sans.length % 4 === 3 ? 'odd' : ''} />}
    </div>
  )
}
