/** Piece codes: 1 pawn, 2 knight, 3 bishop, 4 rook, 5 queen and 6 king, plus 8 for Black. Squares count from a1 = 0 to h8 = 63. */
const CODE: Record<string, number> = { p: 1, n: 2, b: 3, r: 4, q: 5, k: 6 }
/** A move between squares. `drop` is the piece that arrives, which differs from the one that left in a promotion. */
export interface Step { from: number; to: number; drop: number; captures: boolean; ep: boolean; pawn: boolean }
const ROOK = [[1, 0], [-1, 0], [0, 1], [0, -1]], BISHOP = [[1, 1], [1, -1], [-1, 1], [-1, -1]]
const KNIGHT = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]]
const WAYS: Record<number, number[][]> = { 2: KNIGHT, 3: BISHOP, 4: ROOK, 5: [...ROOK, ...BISHOP], 6: [...ROOK, ...BISHOP] }

/** A bare board without castling. chess.js is far too slow for the many small steps of a lookup. */
export class BareBoard {
  readonly on: Uint8Array
  /** 0 for White to move, 8 for Black. */
  readonly turn: 0 | 8
  readonly ep: number
  private list: Step[] | null = null
  constructor(on: Uint8Array, turn: 0 | 8, ep: number) { this.on = on; this.turn = turn; this.ep = ep }

  static from(fen: string): BareBoard {
    const [rows, turn, , ep] = fen.split(' ')
    const on = new Uint8Array(64)
    rows.split('/').forEach((row, r) => {
      let f = 0
      for (const c of row) { if (c >= '1' && c <= '8') f += +c; else on[(7 - r) * 8 + f++] = CODE[c.toLowerCase()] + (c > 'Z' ? 8 : 0) }
    })
    return new BareBoard(on, turn === 'w' ? 0 : 8, ep && ep !== '-' ? ep.charCodeAt(0) - 97 + (+ep[1] - 1) * 8 : -1)
  }
  /** Squares of a kind of piece, from a1 to h8. */
  squares(piece: number): number[] {
    const out: number[] = []
    for (let s = this.on.indexOf(piece); s >= 0; s = this.on.indexOf(piece, s + 1)) out.push(s)
    return out
  }
  get count(): number { return this.on.reduce((n, p) => n + +(p > 0), 0) }
  /** Whether the king of a side is attacked. */
  check(side: 0 | 8): boolean {
    const k = this.on.indexOf(6 + side), kf = k & 7, kr = k >> 3
    const up = side ? -1 : 1
    for (const df of [-1, 1]) if (kf + df >= 0 && kf + df < 8 && kr + up >= 0 && kr + up < 8 && this.on[k + 8 * up + df] === 9 - side) return true
    for (let s = 0; s < 64; s++) {
      const p = this.on[s]
      if (!p || (p & 8) === side || (p & 7) === 1) continue
      const df = kf - (s & 7), dr = kr - (s >> 3), a = Math.abs(df), b = Math.abs(dr), t = p & 7
      if (t === 2) { if (a * b === 2) return true; continue }
      if (t === 6) { if (Math.max(a, b) === 1) return true; continue }
      if (!((t !== 4 && a === b) || (t !== 3 && (!a || !b)))) continue
      const d = Math.sign(dr) * 8 + Math.sign(df)
      let q = s + d
      while (q !== k && !this.on[q]) q += d
      if (q === k) return true
    }
    return false
  }
  play(m: Step): BareBoard {
    const on = this.on.slice()
    on[m.from] = 0
    on[m.to] = m.drop
    if (m.ep) on[m.to + (this.turn ? 8 : -8)] = 0
    // The square behind a double step counts only when a pawn can really capture there.
    let ep = -1
    if (m.pawn && Math.abs(m.to - m.from) === 16)
      for (const d of [-1, 1]) if ((m.to & 7) + d >= 0 && (m.to & 7) + d < 8 && on[m.to + d] === 9 - this.turn) ep = (m.from + m.to) / 2
    return new BareBoard(on, this.turn ? 0 : 8, ep)
  }
  /** Every legal move. */
  moves(): Step[] {
    if (this.list) return this.list
    const out: Step[] = [], { on, turn } = this
    const add = (m: Step) => { if (!this.play(m).check(turn)) out.push(m) }
    for (let from = 0; from < 64; from++) {
      const p = on[from]
      if (!p || (p & 8) !== turn) continue
      const f = from & 7, r = from >> 3, t = p & 7
      if (t === 1) {
        const up = turn ? -8 : 8
        const step = (to: number, captures: boolean, ep = false) => {
          for (const x of to >> 3 === (turn ? 0 : 7) ? [5, 4, 3, 2] : [1]) add({ from, to, drop: x + turn, captures, ep, pawn: true })
        }
        if (!on[from + up]) { step(from + up, false); if (r === (turn ? 6 : 1) && !on[from + 2 * up]) step(from + 2 * up, false) }
        for (const d of [-1, 1]) {
          const to = from + up + d
          if (f + d < 0 || f + d > 7) continue
          if (on[to] && (on[to] & 8) !== turn) step(to, true)
          else if (to === this.ep) step(to, true, true)
        }
        continue
      }
      for (const [df, dr] of WAYS[t])
        for (let x = f + df, y = r + dr; x >= 0 && x < 8 && y >= 0 && y < 8; x += df, y += dr) {
          const to = y * 8 + x
          if (on[to] && (on[to] & 8) === turn) break
          add({ from, to, drop: p, captures: !!on[to], ep: false, pawn: false })
          if (on[to] || t === 2 || t === 6) break
        }
    }
    return (this.list = out)
  }
  isMate() { return !this.moves().length && this.check(this.turn) }
}
