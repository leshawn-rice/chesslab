import { Chess, validateFen } from 'chess.js'
import { fromPgn, splitPgn } from './pgn'

export const START_FEN = new Chess().fen()
export const EMPTY_FEN = '8/8/8/8/8/8/8/8 w - - 0 1'
/** Pieces by square, such as { e1: 'wK' }. */
export type Pieces = Record<string, string>

export function piecesOf(fen: string): Pieces {
  const out: Pieces = {}
  fen.split(' ')[0].split('/').forEach((row, r) => {
    let file = 0
    for (const ch of row) {
      if (/\d/.test(ch)) file += Number(ch)
      else out['abcdefgh'[file++] + (8 - r)] = (ch === ch.toUpperCase() ? 'w' : 'b') + ch.toUpperCase()
    }
  })
  return out
}
export function placementOf(pieces: Pieces): string {
  return [8, 7, 6, 5, 4, 3, 2, 1].map((rank) => [...'abcdefgh'].map((f) => {
    const p = pieces[f + rank]
    return p ? (p[0] === 'w' ? p[1] : p[1].toLowerCase()) : '1'
  }).join('').replace(/1+/g, (s) => String(s.length))).join('/')
}

const CASTLES: Array<[right: string, king: string, rook: string, name: string]> = [['K', 'e1', 'h1', 'w'], ['Q', 'e1', 'a1', 'w'], ['k', 'e8', 'h8', 'b'], ['q', 'e8', 'a8', 'b']]
/** The castling rights a position allows: king and rook still at home. */
export const possibleCastling = (pieces: Pieces) => CASTLES.filter(([, k, r, c]) => pieces[k] === `${c}K` && pieces[r] === `${c}R`).map(([right]) => right).join('')

/** Fills in missing fields and drops castling rights that cannot be true. */
export function tidyFen(fen: string): string {
  const [placement, turn = 'w', castling = '-', ep = '-', half = '0', full = '1'] = fen.trim().split(/\s+/)
  const can = possibleCastling(piecesOf(placement))
  return [placement, turn, [...can].filter((c) => castling.includes(c)).join('') || '-', ep, half, full].join(' ')
}

/** Why a position cannot be played, in plain words, or null when it can. */
export function problemWith(fen: string): string | null {
  const pieces = Object.entries(piecesOf(fen))
  for (const [c, name] of [['w', 'White'], ['b', 'Black']]) {
    const mine = pieces.filter(([, p]) => p[0] === c)
    const kings = mine.filter(([, p]) => p[1] === 'K').length
    if (kings !== 1) return kings ? `${name} has more than one king.` : `${name} needs a king.`
    if (mine.filter(([, p]) => p[1] === 'P').length > 8) return `${name} has more than eight pawns.`
    if (mine.length > 16) return `${name} has more than sixteen pieces.`
  }
  if (pieces.some(([s, p]) => p[1] === 'P' && (s[1] === '1' || s[1] === '8'))) return 'Pawns cannot stand on the first or last row.'
  if (!validateFen(fen).ok) return 'That is not a complete position.'
  const g = new Chess(fen)
  const waiting = g.turn() === 'w' ? 'b' : 'w'
  if (g.isAttacked(g.findPiece({ type: 'k', color: waiting })[0], g.turn())) return `${waiting === 'w' ? 'White' : 'Black'} is in check, so it has to be ${waiting === 'w' ? 'White' : 'Black'}'s turn.`
  return null
}

export type Pasted = { kind: 'position'; fen: string } | { kind: 'games'; pgns: string[]; skipped: number }
/** Makes sense of pasted text: a FEN, or one or more games in PGN. */
export function readPasted(text: string): Pasted {
  const t = text.trim()
  if (!t) throw new Error('Paste a FEN or a PGN first.')
  if (/^([pnbrqkPNBRQK1-8]+\/){7}[pnbrqkPNBRQK1-8]+(\s|$)/.test(t)) {
    if (t.split(/\s+/)[0].split('/').some((row) => [...row].reduce((n, ch) => n + (Number(ch) || 1), 0) !== 8)) throw new Error('That FEN has a row that is not eight squares wide.')
    return { kind: 'position', fen: tidyFen(t) }
  }
  const all = splitPgn(t)
  const pgns = all.filter((p) => { try { fromPgn(p, { id: '', stamp: '' }); return true } catch { return false } })
  if (!pgns.length) throw new Error('ChessLab could not read that as a FEN or a PGN. It may have an illegal move, or be from a chess variant.')
  return { kind: 'games', pgns, skipped: all.length - pgns.length }
}

/** The part of the game a position looks like. */
export function phaseOf(fen: string, ply = 20): 'opening' | 'middlegame' | 'endgame' {
  const pieces = fen.split(' ')[0].replace(/[^qrbnQRBN]/g, '').length
  return pieces <= 6 ? 'endgame' : ply < 20 ? 'opening' : 'middlegame'
}
