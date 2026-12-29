import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Chess, type Square } from 'chess.js'
import { Chessboard } from 'react-chessboard'
import { placementOf } from '@shared/position'
import { useNamedSquare } from '../audio'
import { useApp } from '../state'
import { usePieces } from './pieces'
import { lessMotion } from '../motion'
import { Coordinates, useOutside } from './Coordinates'
import { useBoardKeys, useNoPieceStops } from './useBoardKeys'
import { useMoveSound } from './useMoveSound'
import { VerdictIcon, type Mark } from './VerdictIcon'

export const BOARD_COLORS: Record<string, { name: string; light: string; dark: string }> = {
  green: { name: 'Green', light: '#ecedd4', dark: '#74965a' },
  wood: { name: 'Wood', light: '#edd9b7', dark: '#b28560' },
  blue: { name: 'Blue', light: '#e4eaf0', dark: '#7394b4' },
  slate: { name: 'Slate', light: '#d3d7da', dark: '#79858d' },
  walnut: { name: 'Walnut', light: '#e3c69d', dark: '#9c6b45' },
  purple: { name: 'Purple', light: '#ece6f3', dark: '#8f7bb8' },
  contrast: { name: 'Contrast', light: '#ffffff', dark: '#6f8fa8' }
}
export type Arrow = { from: string; to: string; color?: string }

/** Where a square's top right corner is, kept inside the board. */
const corner = (square: string, view: 'white' | 'black'): CSSProperties => {
  const file = square.charCodeAt(0) - 97, rank = Number(square[1]) - 1
  const [x, y] = view === 'white' ? [file, 7 - rank] : [7 - file, rank]
  return { left: `${Math.min((x + 1) * 12.5, 97.8)}%`, top: `${Math.max(y * 12.5, 2.2)}%` }
}

interface Props {
  fen: string
  orientation?: 'white' | 'black'
  /** Side the person may move, or null for a board to look at. */
  movable?: 'w' | 'b' | null
  onMove?: (uci: string) => void
  lastMove?: string | null
  arrows?: Arrow[]
  highlight?: string[]
  /** The arrows change all the time, as from an engine, so they are not said as hints. */
  busy?: boolean
  /** A verdict pinned to a square's corner. */
  badge?: { square: string; kind: Mark }
  /** Shows no pieces, or only these. */
  empty?: boolean | Record<string, { pieceType: string }>
  /** Whether the edge shows letters and numbers. */
  labels?: boolean
  /** Hears every click on a square, whatever is on it. */
  onSquare?: (square: string) => void
  /** Arrows and squares that stay, written as in TreeNode. */
  marks?: string[]
  /** Hears what was drawn with the right button. Without it, drawings last until the next move. */
  onMark?: (mark: string) => void
}
/** The colors a PGN can give to arrows and squares. */
const COLOR_NAMES: Record<string, string> = { G: 'green', R: 'red', Y: 'yellow', B: 'blue' }
const MARKS: Record<string, string> = { G: '#3f9a4c', R: '#d24a3c', Y: '#e8a21c', B: '#3d7fd6' }

export function Board({ fen, orientation = 'white', movable = null, onMove, lastMove, arrows = [], highlight = [], busy, badge, empty, labels = true, onSquare, marks = [], onMark }: Props) {
  const { settings } = useApp()
  const outside = useOutside()
  const pieces = usePieces()
  useMoveSound(fen, lastMove)
  const colors = BOARD_COLORS[settings.board ?? 'green'] ?? BOARD_COLORS.green
  const [selected, setSelected] = useState<string | null>(null)
  const [promotion, setPromotion] = useState<{ from: string; to: string } | null>(null)
  /** Squares marked red with the right button. */
  const [marked, setMarked] = useState<string[]>([])
  const game = useMemo(() => new Chess(fen), [fen])
  const active = !!movable && game.turn() === movable && !game.isGameOver()
  useEffect(() => { setSelected(null); setPromotion(null) }, [fen, active])
  useEffect(() => setMarked([]), [fen])

  const named = useNamedSquare()
  /** An arrow being drawn, with the right button or from the keyboard. */
  const [drawing, setDrawing] = useState<{ color: string; from: string; to: string; keys?: boolean } | null>(null)
  const under = (e: { clientX: number; clientY: number }) => document.elementsFromPoint(e.clientX, e.clientY).map((x) => x.closest<HTMLElement>('[data-square]')?.dataset.square).find(Boolean)
  const draw = onMark && {
    onPointerDown: (e: React.PointerEvent) => { const at = under(e); if (e.button === 2 && at) setDrawing({ color: e.shiftKey ? 'R' : e.altKey ? 'B' : e.ctrlKey ? 'Y' : 'G', from: at, to: at }) },
    onPointerMove: (e: React.PointerEvent) => { const at = drawing && !drawing.keys && under(e); if (drawing && at && at !== drawing.to) setDrawing({ ...drawing, to: at }) },
    // Where it ends comes from this event. On a slow computer the last moves of the mouse may not have been shown yet.
    onPointerUp: (e: React.PointerEvent) => { if (!drawing || drawing.keys || e.button !== 2) return; const to = under(e) ?? drawing.to; onMark(drawing.color + drawing.from + (to === drawing.from ? '' : to)); setDrawing(null) },
    onPointerLeave: () => { if (!drawing?.keys) setDrawing(null) }
  }
  /** Drawing from the keyboard: M starts at a square and ends at another one. Says what happened, or nothing for other keys. */
  const pen = onMark && {
    key: (key: string, at: string) => {
      const k = key.toUpperCase()
      if (!drawing?.keys) {
        if (k !== 'M') return null
        setDrawing({ color: 'G', from: at, to: at, keys: true })
        return `Drawing from ${at}. Go to another square and press M for an arrow, or press M here to mark this one. R, Y, B and G change the color.`
      }
      if (MARKS[k]) { setDrawing({ ...drawing, color: k }); return COLOR_NAMES[k] }
      if (key === 'Escape') { setDrawing(null); return 'Drawing stopped' }
      if (k !== 'M' && key !== 'Enter') return null
      const mark = drawing.color + drawing.from + (at === drawing.from ? '' : at), gone = marks.includes(mark)
      onMark(mark); setDrawing(null)
      const what = at === drawing.from ? `mark on ${at}` : `arrow from ${drawing.from} to ${at}`
      return `${COLOR_NAMES[drawing.color]} ${what}${gone ? ' removed' : ''}`
    },
    to: (at: string) => setDrawing((d) => (d?.keys ? { ...d, to: at } : d)),
    stop: () => setDrawing((d) => (d?.keys ? null : d)),
    about: (at: string) => marks.filter((m) => m.slice(1, 3) === at).map((m) => (m.length === 3 ? `, marked ${COLOR_NAMES[m[0]]}` : `, ${COLOR_NAMES[m[0]]} arrow to ${m.slice(3)}`)).join('')
  }
  const shown = [...arrows, ...[...marks, ...(drawing && drawing.to !== drawing.from ? [drawing.color + drawing.from + drawing.to] : [])].filter((m) => m.length === 5).map((m) => ({ from: m.slice(1, 3), to: m.slice(3), color: MARKS[m[0]] }))]
    .filter((a, i, all) => all.findIndex((b) => b.from === a.from && b.to === a.to) === i)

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

  // The board itself is the one stop for the Tab key, not each of its pieces.
  const wrap = useRef<HTMLDivElement>(null)
  useNoPieceStops(wrap)
  const keys = useBoardKeys({
    fen: typeof empty === 'object' ? `${placementOf(Object.fromEntries(Object.entries(empty).map(([s, p]) => [s, p.pieceType])))} w - - 0 1` : fen,
    orientation, active, empty: empty === true, choosing: typeof empty === 'object', lastMove, selected, targets: targets.map((m) => m.to), click: onSquare ?? click, clear: () => setSelected(null), pen,
    play: (from, to, piece) => { if (piece) onMove?.(from + to + piece); else attempt(from, to) }
  })

  // A hint is an arrow or a square that appears while the position stays the same, so it is also said.
  const pointed = active && !busy ? [...arrows.map((a) => `Arrow from ${a.from} to ${a.to}`), ...highlight.map((s) => `${s} is marked`)].join('. ') : ''
  const position = useRef(fen)
  const [hint, setHint] = useState('')
  useEffect(() => { setHint(position.current === fen ? pointed : ''); position.current = fen }, [pointed, fen])

  const styles: Record<string, CSSProperties> = {}
  const add = (sq: string, s: CSSProperties) => (styles[sq] = { ...styles[sq], ...s })
  if (lastMove) for (const s of [lastMove.slice(0, 2), lastMove.slice(2, 4)]) add(s, { backgroundColor: 'rgba(247, 209, 60, 0.52)' })
  for (const s of highlight) add(s, { boxShadow: 'inset 0 0 0 4px #e8891c' })
  for (const m of marks) if (m.length === 3) add(m.slice(1), { boxShadow: `inset 0 0 0 5px ${MARKS[m[0]]}` })
  if (drawing?.keys) add(drawing.from, { boxShadow: `inset 0 0 0 5px ${MARKS[drawing.color]}` })
  if (named) add(named, { backgroundColor: 'rgba(61, 143, 226, 0.72)' })
  if (selected) add(selected, { backgroundColor: 'rgba(247, 209, 60, 0.72)' })
  for (const s of marked) add(s, { backgroundColor: 'rgba(226, 74, 58, 0.78)' })
  if (game.isCheck()) for (const s of game.findPiece({ type: 'k', color: game.turn() })) add(s, { backgroundImage: 'radial-gradient(circle, rgba(214, 60, 40, 0.95) 20%, rgba(214, 60, 40, 0) 75%)' })
  for (const m of targets) add(m.to, { backgroundImage: m.captured ? 'radial-gradient(circle, transparent 56%, rgba(20, 30, 20, 0.28) 58%)' : 'radial-gradient(circle, rgba(20, 30, 20, 0.28) 22%, transparent 24%)' })

  return (
    <Coordinates orientation={orientation} shown={labels}>
    <div className={`board-wrap ${active || onSquare ? '' : 'off'}`} data-testid="board" data-fen={fen} ref={wrap} {...keys.wrap} {...draw}>
      <div className="pieces" aria-hidden><Chessboard
        options={{
          id: 'board',
          position: typeof empty === 'object' ? empty : empty ? {} : fen,
          showNotation: labels && !outside,
          pieces,
          boardOrientation: orientation,
          allowDragging: active,
          allowDrawingArrows: !onMark,
          clearArrowsOnPositionChange: true,
          animationDurationInMs: lessMotion() ? 0 : 180,
          lightSquareStyle: { backgroundColor: colors.light },
          darkSquareStyle: { backgroundColor: colors.dark },
          lightSquareNotationStyle: { color: colors.dark, fontWeight: 700 },
          darkSquareNotationStyle: { color: colors.light, fontWeight: 700 },
          squareStyles: styles,
          arrows: shown.map((a) => ({ startSquare: a.from, endSquare: a.to, color: a.color ?? '#f0921e' })),
          canDragPiece: ({ piece }) => active && piece.pieceType[0] === movable,
          onPieceDrop: ({ sourceSquare, targetSquare }) => !!targetSquare && active && attempt(sourceSquare, targetSquare),
          onSquareRightClick: ({ square }) => !onMark && setMarked((all) => (all.includes(square) ? all.filter((s) => s !== square) : [...all, square])),
          onSquareMouseDown: (_s, e) => { if (e.button === 0) setMarked((all) => (all.length ? [] : all)) },
          onSquareClick: ({ square }) => (onSquare ? onSquare(square) : click(square))
        }}
      /></div>
      {keys.extras}
      <span className="sr" role="status">{hint}</span>
      {badge && <span className={`board-badge ${badge.kind}`} aria-hidden style={corner(badge.square, orientation)}><VerdictIcon kind={badge.kind} size="100%" /></span>}
      {promotion && (
        <div className="promo" onClick={() => setPromotion(null)}>
          <div role="dialog" aria-label="Promote to" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setPromotion(null); wrap.current?.focus({ preventScroll: true }) } }}>
            {(['q', 'r', 'b', 'n'] as const).map((p) => (
              <button key={p} className="btn" autoFocus={p === 'q'} aria-label={{ q: 'Queen', r: 'Rook', b: 'Bishop', n: 'Knight' }[p]} onClick={() => onMove?.(promotion.from + promotion.to + p)}>
                {pieces[`${movable}${p.toUpperCase()}`]()}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
    </Coordinates>
  )
}
