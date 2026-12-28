import type { PieceRenderObject } from 'react-chessboard'
import { useApp } from '../state'
import art from './pieces.json'

export type PieceSet = keyof typeof art
export const PIECE_SETS: Record<PieceSet, string> = { rounded: 'Rounded', classic: 'Classic', wood: 'Wood', simple: 'Simple' }

/** ChessLab's own pieces, drawn by scripts/draw-pieces.mjs. */
export const SETS = Object.fromEntries(Object.entries(art).map(([set, pieces]) => [set, Object.fromEntries(
  Object.entries(pieces).map(([name, markup]) => [
    name,
    (props) => <svg viewBox="-2 -4 104 104" width="100%" height="100%" style={props?.svgStyle} dangerouslySetInnerHTML={{ __html: markup }} />
  ])
)])) as Record<PieceSet, PieceRenderObject>

/** The usual set, for portraits and the logo. */
export const PIECES = SETS.rounded
/** The set the person chose, for anything that shows a position. */
export const usePieces = (): PieceRenderObject => SETS[useApp().settings.pieces as PieceSet] ?? PIECES
