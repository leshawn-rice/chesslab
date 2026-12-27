import type { PieceRenderObject } from 'react-chessboard'
import art from './pieces.json'

/** ChessLab's own pieces, drawn by scripts/draw-pieces.mjs. */
export const PIECES: PieceRenderObject = Object.fromEntries(
  Object.entries(art).map(([name, markup]) => [
    name,
    (props) => <svg viewBox="-2 -4 104 104" width="100%" height="100%" style={props?.svgStyle} dangerouslySetInnerHTML={{ __html: markup }} />
  ])
)
