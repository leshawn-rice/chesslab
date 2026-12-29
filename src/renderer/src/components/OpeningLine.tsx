import { BookOpen } from 'lucide-react'
import { Chess } from 'chess.js'
import { openingAt } from '@shared/opening-names'

const USUAL_START = new Chess().fen()
/** The opening a saved game reached. Null for a game from some other position, or before the first named move. */
export const openingOf = (startFen: string, moves: string[]) => (startFen === USUAL_START ? openingAt(moves) : null)

/** The opening and variation on the board, above the moves. Shows nothing when the game did not start from the usual position. */
export function OpeningLine({ startFen, moves }: { startFen: string; moves: string[] }) {
  if (startFen !== USUAL_START) return null
  const at = openingOf(startFen, moves)
  return (
    <p className="opening" data-testid="opening">
      <BookOpen size={16} aria-hidden />
      <span>{at ? <><b>{at.family}</b>{at.variation && `: ${at.variation}`}</> : moves.length ? 'Opening moves' : 'Starting position'}</span>
    </p>
  )
}
