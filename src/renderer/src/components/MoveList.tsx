import { Fragment, useEffect, useRef } from 'react'

/** Numbered moves. `ply` is how many moves have been played in the position on show. */
export function MoveList({ sans, ply, onSelect, marks, blackFirst = false }: { /** The first move shown is Black's. */ blackFirst?: boolean; sans: string[]; ply: number; onSelect: (ply: number) => void; marks?: Array<{ cls: string; mark: string }> }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const on = box.current?.querySelector<HTMLElement>('.on')
    if (on && box.current) box.current.scrollTop = on.offsetTop - box.current.offsetTop - box.current.clientHeight / 2
  }, [ply, sans.length])
  if (!sans.length) return <p className="small faint">No moves yet.</p>
  return (
    <div className="moves" ref={box} data-testid="moves">
      {sans.map((s, i) => [
        (i + Number(blackFirst)) % 2 === 0 && <span className="n" key={`n${i}`}>{Math.floor((i + Number(blackFirst)) / 2) + 1}.</span>,
        i === 0 && blackFirst && <Fragment key="first"><span className="n">1.</span><span className="faint">…</span></Fragment>,
        <button key={i} className={`${ply === i + 1 ? 'on' : ''} ${marks?.[i]?.cls ?? ''}`} aria-current={ply === i + 1} onClick={() => onSelect(i + 1)}>{s}{marks?.[i]?.mark}</button>
      ])}
    </div>
  )
}
