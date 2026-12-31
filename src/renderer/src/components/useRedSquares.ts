import { useEffect, useState, type CSSProperties, type MouseEvent } from 'react'

/**
 * Marks squares red with the right button. A second right-click takes the mark away, and a left click or a new position clears all of them.
 * `handlers` are options of react-chessboard. With `on` false nothing is marked.
 */
export function useRedSquares(fen: string, on = true): {
  red: string[]
  style: CSSProperties
  handlers: { onSquareRightClick: (at: { square: string }) => void; onSquareMouseDown: (at: { square: string }, e: MouseEvent) => void }
} {
  const [red, setRed] = useState<string[]>([])
  useEffect(() => setRed([]), [fen, on])
  return {
    red,
    style: { backgroundColor: 'rgba(226, 74, 58, 0.78)' },
    handlers: {
      onSquareRightClick: ({ square }) => { if (on) setRed((all) => (all.includes(square) ? all.filter((s) => s !== square) : [...all, square])) },
      onSquareMouseDown: (_at, e) => { if (e.button === 0) setRed((all) => (all.length ? [] : all)) }
    }
  }
}
