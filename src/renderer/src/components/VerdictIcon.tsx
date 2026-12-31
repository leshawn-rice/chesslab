import type { Label } from '@shared/review'

export type Mark = Label | 'right' | 'wrong'

const STAR = 'M12 5.6l1.95 4.02 4.4.6-3.2 3.08.78 4.38L12 15.58l-3.93 2.1.78-4.38-3.2-3.08 4.4-.6z'
const CHECK = 'M7.2 12.4l3.3 3.3 6.4-7'
/** Eight round petals, like a rosette. */
const PETALS = Array.from({ length: 8 }, (_, i) => [12 + 7.6 * Math.cos((i * Math.PI) / 4), 12 + 7.6 * Math.sin((i * Math.PI) / 4)])

/** What a move was worth. Each verdict has its own outline, so that color is not the only difference. */
export function VerdictIcon({ kind, size = 22 }: { kind: Mark; size?: number | string }) {
  const says = (text: string) => <text x="12" y="12.6" textAnchor="middle" dominantBaseline="central">{text}</text>
  return (
    <svg className={`verdict ${kind}`} width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      {kind === 'best' && <><circle cx="12" cy="12" r="8.4" />{PETALS.map(([cx, cy], i) => <circle key={i} cx={cx} cy={cy} r="3.6" />)}<path className="ink" d={STAR} /></>}
      {(kind === 'good' || kind === 'right') && <><circle cx="12" cy="12" r="10.4" /><path className="line" d={CHECK} /></>}
      {kind === 'book' && <><rect x="1.8" y="3.4" width="20.4" height="17.2" rx="3.4" /><path className="line" d="M12 8.2v9.4M12 8.2C10.4 7 8.3 6.7 5.8 6.9v9.2c2.5-.2 4.6.2 6.2 1.5 1.6-1.3 3.7-1.7 6.2-1.5V6.9c-2.5-.2-4.6.1-6.2 1.3" /></>}
      {kind === 'missed' && <><path d="M12 .9l9.6 5.55v11.1L12 23.1l-9.6-5.55V6.45z" /><path className="line" d={STAR} /></>}
      {kind === 'inaccuracy' && <><path d="M11.1 2.2a1.1 1.1 0 0 1 1.8 0l10.2 17.6a1.4 1.4 0 0 1-1.2 2.2H2.1a1.4 1.4 0 0 1-1.2-2.2z" /><g transform="translate(0 2.6)">{says('?!')}</g></>}
      {kind === 'mistake' && <><rect x="4" y="4" width="16" height="16" rx="2.6" transform="rotate(45 12 12)" />{says('?')}</>}
      {kind === 'blunder' && <><path d="M7.7 1.6h8.6l6.1 6.1v8.6l-6.1 6.1H7.7l-6.1-6.1V7.7z" />{says('??')}</>}
      {kind === 'wrong' && <><circle cx="12" cy="12" r="10.4" /><path className="line" d="M8.2 8.2l7.6 7.6m0-7.6l-7.6 7.6" /></>}
    </svg>
  )
}
