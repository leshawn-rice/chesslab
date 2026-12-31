import { useState, type ReactNode } from 'react'

/** The dashed mark that says what is usual, for the note under a chart. */
export const UsualKey = ({ children }: { children: ReactNode }) => <p className="small muted usual-key"><i aria-hidden />{children}</p>

interface MeterProps { label: ReactNode; /** For screen readers, when the label is more than text. */ name: string; value: number | null; usual?: number | null; usualWord?: string; min?: number; max?: number; show: (n: number) => string; children?: ReactNode }
/** One number as a bar, with a mark where the usual one is. */
export function Meter({ label, name, value, usual = null, usualWord = 'usual', min = 0, max = 100, show, children }: MeterProps) {
  const at = (v: number) => `${(100 * Math.max(0, Math.min(max - min, v - min))) / (max - min)}%`
  return (
    <div className="meter" data-testid="meter">
      <div className="row small"><span className="grow">{label}</span><span className="num"><b>{value === null ? '–' : show(value)}</b>{usual !== null && <span className="muted"> · {usualWord} {show(usual)}</span>}</span></div>
      <div className="track" role="img" aria-label={`${name}: ${value === null ? 'not enough moves yet' : show(value)}${usual === null ? '' : `, ${usualWord} ${show(usual)}`}`}>
        {value !== null && <i style={{ width: at(value) }} />}
        {usual !== null && <u style={{ left: at(usual) }} />}
      </div>
      {children}
    </div>
  )
}

export interface Column { label: string; /** Null when there is too little behind it. */ value: number | null; usual: number | null; about: string }
/** Columns side by side, with the one under the pointer spelled out below. The arrow keys read them one by one. */
export function Columns({ label, axis, columns, height = 120 }: { label: string; axis: string; columns: Column[]; height?: number }) {
  const [over, setOver] = useState<number | null>(null)
  const top = Math.max(1, ...columns.flatMap((c) => [c.value ?? 0, c.usual ?? 0])), at = over ?? columns.reduce((best, c, i) => ((c.value ?? -1) > (columns[best].value ?? -1) ? i : best), 0)
  const key = (e: React.KeyboardEvent) => {
    const to = { ArrowLeft: at - 1, ArrowDown: at - 1, ArrowRight: at + 1, ArrowUp: at + 1, Home: 0, End: columns.length - 1 }[e.key]
    if (to === undefined) return
    e.preventDefault(); e.stopPropagation()
    setOver(Math.max(0, Math.min(columns.length - 1, to)))
  }
  return (
    <figure className="columns">
      <div className="plot" role="slider" tabIndex={0} aria-label={label} aria-readonly aria-valuemin={1} aria-valuemax={columns.length} aria-valuenow={at + 1} aria-valuetext={`${columns[at].label}: ${columns[at].about}`} onKeyDown={key} onBlur={() => setOver(null)} onMouseLeave={() => setOver(null)}>
        {columns.map((c, i) => (
          <div key={c.label} className={i === at ? 'on' : ''} onMouseEnter={() => setOver(i)}>
            <span className="space" style={{ height }}>{c.value !== null && <i style={{ height: `${(100 * c.value) / top}%` }} />}{c.usual !== null && <u style={{ bottom: `${(100 * c.usual) / top}%` }} />}</span>
            <span className={`small num ${c.value === null ? 'faint' : 'muted'}`}>{c.label}</span>
          </div>
        ))}
      </div>
      <p className="small faint" style={{ textAlign: 'center' }}>{axis}</p>
      <figcaption className="small muted num">{columns[at].label}: {columns[at].about}</figcaption>
    </figure>
  )
}
