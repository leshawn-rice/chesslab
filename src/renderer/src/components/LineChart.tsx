import { useState } from 'react'

interface Props {
  values: number[]
  min: number
  max: number
  /** Value drawn as a reference line. */
  baseline?: number
  label: string
  describe: (i: number) => string
  selected?: number
  onSelect?: (i: number) => void
  height?: number
  /** Points worth finding, drawn in their own color. */
  marks?: Array<{ i: number; color: string }>
}
/** One line over time, with the value under the pointer spelled out below it. */
export function LineChart({ values, min, max, baseline, label, describe, selected, onSelect, height = 90, marks = [] }: Props) {
  const [over, setOver] = useState<number | null>(null)
  const x = (i: number) => (values.length > 1 ? (100 * i) / (values.length - 1) : 50)
  const y = (v: number) => 3 + ((max - v) / (max - min || 1)) * (height - 6)
  const at = over ?? selected ?? values.length - 1
  const index = (e: React.MouseEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    return Math.max(0, Math.min(values.length - 1, Math.round(((e.clientX - r.left) / r.width) * (values.length - 1))))
  }
  // Where a click does nothing, the arrow keys read the values one by one.
  const key = (e: React.KeyboardEvent) => {
    const to = { ArrowLeft: at - 1, ArrowDown: at - 1, ArrowRight: at + 1, ArrowUp: at + 1, Home: 0, End: values.length - 1 }[e.key]
    if (to === undefined) return
    e.preventDefault(); e.stopPropagation()
    setOver(Math.max(0, Math.min(values.length - 1, to)))
  }
  const reading = onSelect ? { role: 'img' } : { role: 'slider', tabIndex: 0, 'aria-readonly': true, 'aria-valuemin': 1, 'aria-valuemax': values.length, 'aria-valuenow': at + 1, 'aria-valuetext': describe(at), onKeyDown: key, onBlur: () => setOver(null) }
  return (
    <figure style={{ margin: 0 }}>
      <div style={{ position: 'relative', height, cursor: onSelect ? 'pointer' : 'default' }} {...reading} aria-label={label}
        onMouseMove={(e) => setOver(index(e))} onMouseLeave={() => setOver(null)} onClick={(e) => onSelect?.(index(e))}>
        <svg width="100%" height={height} viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" aria-hidden>
          {baseline !== undefined && <line x1="0" x2="100" y1={y(baseline)} y2={y(baseline)} stroke="var(--border-strong)" vectorEffect="non-scaling-stroke" />}
          <line x1={x(at)} x2={x(at)} y1="0" y2={height} stroke="var(--border-mid)" vectorEffect="non-scaling-stroke" />
          <polygon fill="var(--blue-soft)" points={`0,${height} ${values.map((v, i) => `${x(i)},${y(v)}`).join(' ')} 100,${height}`} />
          <polyline fill="none" stroke="var(--blue)" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" points={values.map((v, i) => `${x(i)},${y(v)}`).join(' ')} />
        </svg>
        {marks.map((m) => <span key={m.i} style={{ position: 'absolute', left: `${x(m.i)}%`, top: y(values[m.i]), width: 8, height: 8, margin: '-4px 0 0 -4px', borderRadius: '50%', background: m.color }} />)}
        <span style={{ position: 'absolute', left: `${x(at)}%`, top: y(values[at]), width: 10, height: 10, margin: '-5px 0 0 -5px', borderRadius: '50%', background: 'var(--blue)', border: '2px solid var(--surface)' }} />
      </div>
      <figcaption className="small muted num" style={{ marginTop: 6 }}>{describe(at)}</figcaption>
    </figure>
  )
}
