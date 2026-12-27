import { Fragment, type ReactNode } from 'react'
import type { Bot } from '@shared/bots'

/** Bold and italics in a line of lesson text. Builds elements, never raw HTML. */
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/).map((part, i) =>
    part.startsWith('**') ? <strong key={i}>{part.slice(2, -2)}</strong> : part.startsWith('*') && part.length > 2 ? <em key={i}>{part.slice(1, -1)}</em> : <Fragment key={i}>{part}</Fragment>
  )
}
export function Prose({ md }: { md: string }) {
  return (
    <div className="prose">
      {md.trim().split(/\n\s*\n/).map((block, i) =>
        block.startsWith('- ') ? <ul key={i}>{block.split(/\n- /).map((li, j) => <li key={j}>{inline(li.replace(/^- /, ''))}</li>)}</ul> : <p key={i}>{inline(block)}</p>
      )}
    </div>
  )
}
export const Badge = ({ bot }: { bot: Pick<Bot, 'badge' | 'kind'> }) => <span className={`badge ${bot.kind}`} aria-hidden>{bot.badge}</span>

export const Bar = ({ value, max, label }: { value: number; max: number; label: string }) => (
  <div className="bar" role="progressbar" aria-label={label} aria-valuenow={value} aria-valuemax={max}><i style={{ width: `${max ? (100 * value) / max : 0}%` }} /></div>
)
export const THEMES: Record<string, string> = {
  hangingPiece: 'Hanging pieces', fork: 'Forks', pin: 'Pins', skewer: 'Skewers', discoveredAttack: 'Discovered attacks', trappedPiece: 'Trapped pieces',
  mateIn1: 'Mate in one', mateIn2: 'Mate in two', mateIn3: 'Mate in three', backRankMate: 'Back-rank mates', smotheredMate: 'Smothered mates',
  deflection: 'Deflection', attraction: 'Attraction', sacrifice: 'Sacrifices', defensiveMove: 'Defense', quietMove: 'Quiet moves', promotion: 'Promotion',
  endgame: 'Endgames', pawnEndgame: 'Pawn endgames', rookEndgame: 'Rook endgames'
}
