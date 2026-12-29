import { useRef, useState } from 'react'
import type { GameRecord } from '@shared/api'
import { useArrows } from './useArrows'

export type Clock = GameRecord['clock']
const PRESETS: Array<[string, Clock]> = [
  ['No clock', null], ['1 min', { minutes: 1, increment: 0 }], ['3 + 2', { minutes: 3, increment: 2 }], ['5 min', { minutes: 5, increment: 0 }],
  ['10 min', { minutes: 10, increment: 0 }], ['15 + 10', { minutes: 15, increment: 10 }], ['30 min', { minutes: 30, increment: 0 }]
]
const within = (text: string, min: number, max: number) => Math.min(max, Math.max(min, Math.round(Number(text)) || min))

/** Common time controls, or any other in minutes and seconds added per move. */
export function ClockPicker({ onChange }: { onChange: (c: Clock) => void }) {
  const [chosen, setChosen] = useState('No clock')
  const [minutes, setMinutes] = useState('20')
  const [increment, setIncrement] = useState('5')
  const custom = (m: string, i: string) => onChange({ minutes: within(m, 1, 180), increment: within(i, 0, 60) })
  const box = useRef<HTMLDivElement>(null)
  const keys = useArrows(box)
  return (
    <div className="stack" style={{ gap: 8 }}>
      <span className="eyebrow">Clock</span>
      <div ref={box} {...keys} className="clocks" role="group" aria-label="Clock">
        {PRESETS.map(([name, clock]) => <button key={name} className={`btn sm ${chosen === name ? 'on' : ''}`} aria-pressed={chosen === name} onClick={() => { setChosen(name); onChange(clock) }}>{name}</button>)}
        <button className={`btn sm ${chosen === 'Custom' ? 'on' : ''}`} aria-pressed={chosen === 'Custom'} onClick={() => { setChosen('Custom'); custom(minutes, increment) }}>Custom</button>
      </div>
      {chosen === 'Custom' && <div className="plan-fields">
        <label className="field">Minutes each<input type="number" min={1} max={180} value={minutes} onChange={(e) => { setMinutes(e.target.value); custom(e.target.value, increment) }} onBlur={() => setMinutes(String(within(minutes, 1, 180)))} /></label>
        <label className="field">Seconds per move<input type="number" min={0} max={60} value={increment} onChange={(e) => { setIncrement(e.target.value); custom(minutes, e.target.value) }} onBlur={() => setIncrement(String(within(increment, 0, 60)))} /></label>
      </div>}
      {chosen !== 'No clock' && <p className="small faint">The clocks start after each side's first move.</p>}
    </div>
  )
}
