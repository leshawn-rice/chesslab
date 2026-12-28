import { useMemo } from 'react'
import { useApp } from '../state'
import { BOARD_COLORS } from './Board'
import { usePieces } from './pieces'

/** A small still picture of a position. */
export function MiniBoard({ fen, orientation = 'white', width }: { fen: string; orientation?: 'white' | 'black'; width?: number }) {
  const { settings } = useApp()
  const pieces = usePieces()
  const colors = BOARD_COLORS[settings.board ?? 'green'] ?? BOARD_COLORS.green
  const squares = useMemo(() => {
    const all = fen.split(' ')[0].split('/').flatMap((r) => [...r].flatMap((ch) => (/\d/.test(ch) ? Array<string>(Number(ch)).fill('') : [ch])))
    return orientation === 'white' ? all : all.reverse()
  }, [fen, orientation])
  return (
    <div className="mini" style={width ? { width } : undefined} aria-hidden>
      {squares.map((p, i) => (
        <i key={i} style={{ background: (Math.floor(i / 8) + i) % 2 ? colors.dark : colors.light }}>
          {p && pieces[(p === p.toUpperCase() ? 'w' : 'b') + p.toUpperCase()]()}
        </i>
      ))}
    </div>
  )
}
