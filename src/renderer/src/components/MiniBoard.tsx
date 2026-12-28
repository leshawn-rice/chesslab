import { useMemo } from 'react'
import { useApp } from '../state'
import { BOARD_COLORS } from './Board'
import { Coordinates, useOutside } from './Coordinates'
import { usePieces } from './pieces'

/** A small still picture of a position. */
export function MiniBoard({ fen, orientation = 'white', width, labels }: { fen: string; orientation?: 'white' | 'black'; width?: number; /** Shows letters and numbers where the person wants them. */ labels?: boolean }) {
  const { settings } = useApp()
  const outside = useOutside()
  const pieces = usePieces()
  const colors = BOARD_COLORS[settings.board ?? 'green'] ?? BOARD_COLORS.green
  const squares = useMemo(() => {
    const all = fen.split(' ')[0].split('/').flatMap((r) => [...r].flatMap((ch) => (/\d/.test(ch) ? Array<string>(Number(ch)).fill('') : [ch])))
    return orientation === 'white' ? all : all.reverse()
  }, [fen, orientation])
  const board = (
    <div className="mini" style={width ? { width } : undefined} aria-hidden>
      {squares.map((p, i) => (
        <i key={i} style={{ background: (Math.floor(i / 8) + i) % 2 ? colors.dark : colors.light }}>
          {labels && !outside && i % 8 === 0 && <b style={{ color: (Math.floor(i / 8) + i) % 2 ? colors.light : colors.dark }}>{orientation === 'white' ? 8 - i / 8 : i / 8 + 1}</b>}
          {labels && !outside && i > 55 && <b className="file" style={{ color: (7 + i) % 2 ? colors.light : colors.dark }}>{(orientation === 'white' ? 'abcdefgh' : 'hgfedcba')[i - 56]}</b>}
          {p && pieces[(p === p.toUpperCase() ? 'w' : 'b') + p.toUpperCase()]()}
        </i>
      ))}
    </div>
  )
  return labels ? <Coordinates orientation={orientation}>{board}</Coordinates> : board
}
