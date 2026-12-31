import { useEffect, useRef, useState, type CSSProperties, type MouseEvent } from 'react'

/**
 * Marks squares red with the right button. A second right-click takes the mark away, and a left click or a new position clears all of them.
 * `handlers` are options of react-chessboard. With `on` false nothing is marked.
 */
export function useRedSquares(fen: string, on = true): {
  red: string[]
  style: CSSProperties
  handlers: { onSquareMouseDown: (at: { square: string }, e: MouseEvent) => void; onSquareMouseUp: (at: { square: string }, e: MouseEvent) => void }
} {
  const [red, setRed] = useState<string[]>([])
  const pressed = useRef('')
  useEffect(() => setRed([]), [fen, on])
  return {
    red,
    style: { backgroundColor: 'rgba(226, 74, 58, 0.78)' },
    handlers: {
      // The board's own right-click event comes when the button goes down on Linux and Mac, before it is known whether an arrow follows.
      onSquareMouseDown: ({ square }, e) => {
        if (e.button === 2) pressed.current = square
        if (e.button === 0) setRed((all) => (all.length ? [] : all))
      },
      onSquareMouseUp: ({ square }, e) => {
        if (e.button !== 2) return
        if (on && pressed.current === square) setRed((all) => (all.includes(square) ? all.filter((s) => s !== square) : [...all, square]))
        pressed.current = ''
      }
    }
  }
}
