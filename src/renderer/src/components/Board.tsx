import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { Chess, type Square } from 'chess.js'
import { Chessboard } from 'react-chessboard'
import { useApp } from '../state'
import { PIECES } from './pieces'
import { useMoveSound } from './useMoveSound'

export const BOARD_COLORS: Record<string, { name: string; light: string; dark: string }> = {
  green: { name: 'Green', light: '#e9e6d3', dark: '#6f8f6a' },
  wood: { name: 'Wood', light: '#ecd9b6', dark: '#ad7f58' },
  blue: { name: 'Blue', light: '#dfe5ec', dark: '#7590ad' },
  slate: { name: 'Slate', light: '#c9ced1', dark: '#6c777d' }
}
export type Arrow = { from: string; to: string; color?: string }

interface Props {
  fen: string
  orientation?: 'white' | 'black'
  /** Side the person may move, or null for a board to look at. */
  movable?: 'w' | 'b' | null
  onMove?: (uci: string) => void
  lastMove?: string | null
  arrows?: Arrow[]
  highlight?: string[]
}

export function Board({ fen, orientation = 'white', movable = null, onMove, lastMove, arrows = [], highlight = [] }: Props) {
  const { settings } = useApp()
  useMoveSound(fen, lastMove)
  const colors = BOARD_COLORS[settings.board ?? 'green'] ?? BOARD_COLORS.green
  const [selected, setSelected] = useState<string | null>(null)
  const [promotion, setPromotion] = useState<{ from: string; to: string } | null>(null)
  const game = useMemo(() => new Chess(fen), [fen])
  const active = !!movable && game.turn() === movable && !game.isGameOver()
  useEffect(() => { setSelected(null); setPromotion(null) }, [fen, active])

  const targets = useMemo(() => (selected && active ? game.moves({ square: selected as Square, verbose: true }) : []), [selected, active, game])

  const attempt = (from: string, to: string): boolean => {
    const options = game.moves({ square: from as Square, verbose: true }).filter((m) => m.to === to)
    if (!options.length) return false
    setSelected(null)
    if (options.length > 1) setPromotion({ from, to })
    else onMove?.(options[0].lan)
    return options.length === 1
  }
  const click = (square: string) => {
    if (!active) return
    if (selected && attempt(selected, square)) return
    if (selected && targets.some((m) => m.to === square)) return
    setSelected(game.get(square as Square)?.color === movable && square !== selected ? square : null)
  }

  const styles: Record<string, CSSProperties> = {}
  const add = (sq: string, s: CSSProperties) => (styles[sq] = { ...styles[sq], ...s })
  if (lastMove) for (const s of [lastMove.slice(0, 2), lastMove.slice(2, 4)]) add(s, { backgroundColor: 'rgba(242, 201, 76, 0.5)' })
  for (const s of highlight) add(s, { boxShadow: 'inset 0 0 0 4px #2f5ea8' })
  if (selected) add(selected, { backgroundColor: 'rgba(116, 199, 184, 0.75)' })
  if (game.isCheck()) for (const s of game.findPiece({ type: 'k', color: game.turn() })) add(s, { backgroundImage: 'radial-gradient(circle, rgba(214, 60, 40, 0.95) 20%, rgba(214, 60, 40, 0) 75%)' })
  for (const m of targets) add(m.to, { backgroundImage: m.captured ? 'radial-gradient(circle, transparent 56%, rgba(20, 60, 50, 0.45) 58%)' : 'radial-gradient(circle, rgba(20, 60, 50, 0.45) 22%, transparent 24%)' })

  return (
    <div className={`board-wrap ${active ? '' : 'off'}`} data-testid="board" data-fen={fen}>
      <Chessboard
        options={{
          id: 'board',
          position: fen,
          pieces: PIECES,
          boardOrientation: orientation,
          allowDragging: active,
          allowDrawingArrows: true,
          clearArrowsOnPositionChange: true,
          animationDurationInMs: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 180,
          lightSquareStyle: { backgroundColor: colors.light },
          darkSquareStyle: { backgroundColor: colors.dark },
          lightSquareNotationStyle: { color: '#4b4f45' },
          darkSquareNotationStyle: { color: '#1c241b' },
          squareStyles: styles,
          arrows: arrows.map((a) => ({ startSquare: a.from, endSquare: a.to, color: a.color ?? '#2f5ea8' })),
          canDragPiece: ({ piece }) => active && piece.pieceType[0] === movable,
          onPieceDrop: ({ sourceSquare, targetSquare }) => !!targetSquare && active && attempt(sourceSquare, targetSquare),
          onSquareClick: ({ square }) => click(square)
        }}
      />
      {promotion && (
        <div className="promo" onClick={() => setPromotion(null)}>
          <div role="dialog" aria-label="Promote to">
            {(['q', 'r', 'b', 'n'] as const).map((p) => (
              <button key={p} className="btn" aria-label={{ q: 'Queen', r: 'Rook', b: 'Bishop', n: 'Knight' }[p]} onClick={() => onMove?.(promotion.from + promotion.to + p)}>
                {PIECES[`${movable}${p.toUpperCase()}`]()}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
