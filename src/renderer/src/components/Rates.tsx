import type { Change, Compared, Part } from '@shared/stats'
import type { Rate } from '@shared/rates'
import { FEWEST_CHANCES, FEWEST_TO_COMPARE } from '@shared/stats'

const TAG: Record<Exclude<Change, null>, [string, string]> = { better: ['Less often', 'good'], worse: ['More often', 'bad'], steady: ['No clear change', ''] }
export const ChangeTag = ({ c }: { c: Change }) => c && <span className={`tag ${TAG[c][1]}`}>{TAG[c][0]}</span>

const per = (n: number) => { const x = 100 * n; return x >= 9.95 || x < 0.05 ? String(Math.round(x)) : x.toFixed(1) }
/** A rate with how sure it is, such as "40% (8 of 20, most likely 22 to 61%)". */
export function rateText(kind: Part['kind'], r: Rate): string {
  if (!r.of) return kind === 'missed' ? 'no chances' : 'no moves'
  return kind === 'missed'
    ? `${Math.round((100 * r.count) / r.of)}% (${r.count} of ${r.of}, most likely ${Math.round(100 * r.low)} to ${Math.round(100 * r.high)}%)`
    : `${per(r.count / r.of)} per 100 moves (${r.count} in ${r.of.toLocaleString('en-US')} moves, most likely ${per(r.low)} to ${per(r.high)})`
}
const SAYS = { missed: 'Missed when it was there', allowed: 'Happened in your own moves' }

/** What went wrong how often, before and after, for each part of a comparison. */
export function Parts({ c }: { c: Compared }) {
  const few = c.games.before < FEWEST_TO_COMPARE || c.games.after < FEWEST_TO_COMPARE
  return (
    <>
      {c.parts.map((p) => (
        <span key={p.kind} className="muted" style={{ display: 'block' }} data-testid="part">
          {SAYS[p.kind]}: {rateText(p.kind, p.before)} before, {rateText(p.kind, p.after)} after. <ChangeTag c={p.change} />
          {!p.change && !few && (p.kind === 'missed' && Math.min(p.before.of, p.after.of) < FEWEST_CHANCES ? ` Too few chances to say: this needs ${FEWEST_CHANCES} on each side.` : ' Too rare to say.')}
        </span>
      ))}
      {few && <span className="muted" style={{ display: 'block' }}>Too early to say: this needs {FEWEST_TO_COMPARE} analyzed games on each side, and there are {c.games.before} before and {c.games.after} after.</span>}
    </>
  )
}

/** The numbers behind a recommendation. */
export function Why({ facts }: { facts: string[] }) {
  if (!facts.length) return null
  return <details data-testid="why"><summary className="small">Why this?</summary><ul className="small muted" style={{ margin: '8px 0 0', paddingLeft: 20 }}>{facts.map((f) => <li key={f}>{f}</li>)}</ul></details>
}
