// Board encoding for the Maia-2 network, matching board_to_tensor in CSSLab/maia2.
// The network always sees the position from White's side; Black positions are mirrored.
import moves from './maia-moves.json'

const PIECES = 'PNBRQKpnbrqk'
export const MAIA_MOVES = moves as string[]
const INDEX = new Map(MAIA_MOVES.map((m, i) => [m, i]))

const flipSquare = (s: string) => s[0] + (9 - Number(s[1]))
export const mirrorMove = (uci: string) => flipSquare(uci.slice(0, 2)) + flipSquare(uci.slice(2, 4)) + uci.slice(4)
const swapCase = (s: string) => [...s].map((c) => (c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase())).join('')

export function mirrorFen(fen: string): string {
  const [rows, turn, castling, ep, ...rest] = fen.split(' ')
  return [
    rows.split('/').reverse().map(swapCase).join('/'),
    turn === 'w' ? 'b' : 'w',
    castling === '-' ? '-' : [...swapCase(castling)].sort().join(''),
    ep === '-' ? '-' : flipSquare(ep),
    ...rest
  ].join(' ')
}

export function encodeBoard(fen: string): Float32Array {
  const [rows, turn, castling, ep] = fen.split(' ')
  const t = new Float32Array(18 * 64)
  rows.split('/').forEach((row, i) => {
    let file = 0
    for (const c of row) {
      if (c >= '1' && c <= '8') file += Number(c)
      else t[PIECES.indexOf(c) * 64 + (7 - i) * 8 + file++] = 1
    }
  })
  if (turn === 'w') t.fill(1, 12 * 64, 13 * 64)
  ;['K', 'Q', 'k', 'q'].forEach((c, i) => castling.includes(c) && t.fill(1, (13 + i) * 64, (14 + i) * 64))
  if (ep !== '-') t[17 * 64 + (Number(ep[1]) - 1) * 8 + ep.charCodeAt(0) - 97] = 1
  return t
}

/** What asking the network for a rating really gave: [playing strength, rating asked for]. From 299 games, most against bots of known strength. */
export const MAIA2_SEEN: [number, number][] = [[1225, 1000], [1450, 1500], [1575, 2000]]
/**
 * What to ask a network for, so that Maia plays at a rating. It plays a likely move every time, so it blunders less than a weak person,
 * and it does not calculate, so it stays behind a strong one.
 */
export function askFor(rating: number, seen = MAIA2_SEEN): number {
  const [[a, x], [b, y]] = rating < seen[1][0] ? seen.slice(0, 2) : seen.slice(1)
  return Math.max(1000, Math.min(2000, Math.round(x + ((rating - a) / (b - a)) * (y - x))))
}

/** Rating group: 0 is under 1100, 10 is 2000 and up, in steps of 100. */
export const eloBucket = (elo: number) => (elo < 1100 ? 0 : elo >= 2000 ? 10 : Math.floor((elo - 1000) / 100))

export const maia2Index = (uci: string, black: boolean): number => INDEX.get(black ? mirrorMove(uci) : uci) ?? -1

/** Turns a network's scores into chances for the legal moves, the likeliest first. */
export function policyOf(logits: Float32Array, size: number, legalUci: string[], index: (uci: string) => number): Array<{ uci: string; p: number }> {
  if (logits.length !== size) throw new Error(`Maia's network gave ${logits.length} scores instead of ${size}. The model file does not match this version.`)
  const scored = legalUci.map((uci) => {
    const l = logits[index(uci)]
    if (!Number.isFinite(l)) throw new Error(`Maia has no usable score for ${uci}.`)
    return { uci, l }
  })
  const max = Math.max(...scored.map((s) => s.l))
  const sum = scored.reduce((a, s) => a + Math.exp(s.l - max), 0)
  return scored.map((s) => ({ uci: s.uci, p: Math.exp(s.l - max) / sum })).sort((a, b) => b.p - a.p)
}

/** Picks like a person of that rating would: mostly the likely moves, never the very unlikely ones. */
export function samplePolicy(policy: Array<{ uci: string; p: number }>, random: () => number = Math.random): string {
  if (!policy.length) throw new Error('Maia has no moves to choose from.')
  const pool = policy.filter((m, i) => i === 0 || m.p >= Math.max(0.03, policy[0].p * 0.12))
  let r = random() * pool.reduce((a, m) => a + m.p, 0)
  for (const m of pool) if ((r -= m.p) <= 0) return m.uci
  return pool[0].uci
}
