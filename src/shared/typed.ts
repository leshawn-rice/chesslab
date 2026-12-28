import { Chess, type Move } from 'chess.js'

const plain = (s: string) => s.replace(/0/g, 'O').replace(/[+#=x×\-\s!?.]/g, '')

/**
 * The legal move meant by something typed, such as Nf3, nf3, bxc3, e2e4 or 0-0. Null when there is none or it could be several.
 * A pawn move to the last row may leave out the new piece. The answer then has `pick` set, and any of the four choices as its move.
 */
export function readMove(fen: string, typed: string): { move: Move; pick: boolean } | null {
  const text = plain(typed.trim())
  if (!text) return null
  const moves = new Chess(fen).moves({ verbose: true })
  // Capitals tell a bishop from the b-pawn, so an exact match goes first.
  for (const same of [(a: string, b: string) => a === b, (a: string, b: string) => a.toLowerCase() === b.toLowerCase()]) {
    const named = moves.filter((m) => same(plain(m.san), text) || same(m.lan, text) || (m.piece !== 'p' && same(plain(m.san[0] + m.from + m.to), text)))
    if (named.length === 1) return { move: named[0], pick: false }
    if (named.length) return null
    const promoting = moves.filter((m) => m.promotion && (same(plain(m.san).slice(0, -1), text) || same(m.from + m.to, text)))
    if (promoting.length && new Set(promoting.map((m) => m.from + m.to)).size === 1) return { move: promoting[0], pick: true }
  }
  return null
}
