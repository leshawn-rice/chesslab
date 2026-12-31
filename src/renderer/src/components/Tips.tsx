import { useEffect, type ReactNode } from 'react'
import { CircleHelp, Lightbulb, X } from 'lucide-react'
import { useApp } from '../state'
import { focusScreen } from './useScreenFocus'

/** One short tip for each screen, for the first time someone uses it. */
const TIPS = {
  practice: 'Start with the card at the top. ChessLab picked it from your games and puzzles.',
  stats: 'These numbers cover the last 30 days. To see more of your games, choose a longer time at the top.',
  gauntlet: 'Each opponent has a typical mistake. Read about it before you start, and watch for it in the game.',
  chapter: 'Play a move on the board to add it. To add a variation, go back a move and play something else.',
  line: 'The coach plays the other side. Only the moves in your line count as right.'
}
type TipId = keyof typeof TIPS

/** Shows a tip until it is closed or `done`, and then never again. It never covers anything. `done` says that the person has already done what it is about, and `when` whether it fits right now. */
export function Tip({ of, when = true, done = false }: { of: TipId; when?: boolean; done?: boolean }) {
  const { settings, setSetting } = useApp()
  const closed = (settings.tips ?? '').split(',').filter(Boolean), gone = closed.includes(of)
  const close = () => setSetting('tips', [...closed, of].join())
  useEffect(() => { if (done && !gone) close().catch(() => undefined) }, [done, gone]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!when || done || gone) return null
  return (
    <div className="tip" role="note" aria-label="Tip" data-testid="tip">
      <Lightbulb size={17} aria-hidden /><p className="grow">{TIPS[of]}</p>
      <button className="btn sm quiet icon" aria-label="Close this tip" title="Close" onClick={() => { focusScreen(document.querySelector('main')); void close() }}><X size={15} aria-hidden /></button>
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
