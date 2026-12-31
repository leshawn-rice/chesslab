import type { ReactNode } from 'react'
import { CircleHelp, Lightbulb, X } from 'lucide-react'
import { useApp } from '../state'

/** One short tip for each screen, for the first time someone uses it. */
const TIPS = {
  practice: 'Start with the card at the top. ChessLab picked it from your games and puzzles.',
  stats: 'These numbers cover the last 30 days. To see more of your games, choose a longer time at the top.',
  gauntlet: 'Each opponent has a typical mistake. Read about it before you start, and watch for it in the game.',
  chapter: 'Play a move on the board to add it. To add a side line, go back a move and play something else.',
  line: 'The coach plays the other side. Only the moves in the chapter count as right.'
}
type TipId = keyof typeof TIPS

/** Shows a tip until it is closed, and then never again. It never covers anything. `when` leaves it out for people who know already. */
export function Tip({ of, when = true }: { of: TipId; when?: boolean }) {
  const { settings, setSetting } = useApp()
  const closed = settings.tips?.split(',') ?? []
  if (!when || closed.includes(of)) return null
  return (
    <div className="tip" role="note" aria-label="Tip" data-testid="tip">
      <Lightbulb size={17} aria-hidden /><p className="grow">{TIPS[of]}</p>
      <button className="btn sm quiet icon" aria-label="Close this tip" title="Close" onClick={() => void setSetting('tips', [...closed.filter(Boolean), of].join())}><X size={15} aria-hidden /></button>
    </div>
  )
}

/** A short explanation of a screen, closed until someone wants it. */
export const How = ({ points, children }: { points: string[]; children?: ReactNode }) => (
  <details className="how">
    <summary><CircleHelp size={16} aria-hidden /> How this works</summary>
    <div className="card stack"><ul>{points.map((p) => <li key={p}>{p}</li>)}</ul>{children}</div>
  </details>
)
