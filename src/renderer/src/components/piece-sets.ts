import art from './pieces.json'

export type PieceSet = 'rounded' | 'classic' | 'wood' | 'simple'
export const PIECE_SETS: Record<PieceSet, string> = { rounded: 'Rounded', classic: 'Classic', wood: 'Wood', simple: 'Simple' }
/** ChessLab's own pieces, drawn by scripts/draw-pieces.mjs: what goes inside an SVG with the viewBox "-2 -4 104 104", for each piece such as wK. */
export const PIECE_ART: Record<PieceSet, Record<string, string>> = art
