import { useEffect, useRef } from 'react'
import { Chess } from 'chess.js'
import { moveSound } from '@shared/sounds'
import { playSound } from '../audio'

/** Plays the sound of the move that led to a new position. Jumps and steps back are silent. */
export function useMoveSound(fen: string, lastMove?: string | null): void {
  const before = useRef(fen)
  useEffect(() => {
    const from = before.current
    before.current = fen
    if (from === fen || !lastMove) return
    try {
      const g = new Chess(from)
      const { san } = g.move(lastMove)
      if (g.fen() === fen) playSound(moveSound(san))
    } catch { /* The new position is not one move further. */ }
  }, [fen, lastMove])
}
