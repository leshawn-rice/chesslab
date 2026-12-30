// ChessLab's own chess engine: a small 0x88 board with alpha-beta search. It powers the
// house bots, which need to be weaker and more characterful than Stockfish allows.
// Pieces are 1..6 (pawn, knight, bishop, rook, queen, king); negative means Black.

import { deepSearch, Halt, judge, type Clock } from './strong'

const P = 1, N = 2, B = 3, R = 4, Q = 5, K = 6
const VALUE = [0, 100, 320, 330, 500, 900, 0]
export const MATE = 100000
const LETTERS = ' pnbrqk'

const KNIGHT = [-33, -31, -18, -14, 14, 18, 31, 33]
const DIAG = [-17, -15, 15, 17]
const ORTHO = [-16, -1, 1, 16]
const ALL = [...DIAG, ...ORTHO]
/** Where a pawn of each color stands when it attacks a square, seen from that square. */
const PAWN_BELOW = [-17, -15], PAWN_ABOVE = [17, 15]

// Random numbers that identify a position: one for each piece on each square, and a few for the rest.
const NUMBERS = (() => { let x = 0x9e3779b9; return Int32Array.from({ length: 2 * (13 * 128 + 144) }, () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return x }) })()
const EXTRA = 13 * 128

const enum Flag { None = 0, EnPassant = 1, Castle = 2, Double = 3 }

export interface Move { from: number; to: number; promo: number; flag: Flag; captured: number }
interface Undo { castling: number; ep: number; half: number; low: number; high: number }

export const squareName = (s: number) => 'abcdefgh'[s & 7] + ((s >> 4) + 1)
const parseSquare = (n: string) => n.charCodeAt(0) - 97 + (Number(n[1]) - 1) * 16
export const moveToUci = (m: Move) => squareName(m.from) + squareName(m.to) + (m.promo ? LETTERS[m.promo] : '')

export class Board {
  sq = new Int8Array(128)
  turn = 1
  castling = 0 // bits: 1 K, 2 Q, 4 k, 8 q
  ep = -1
  half = 0 // moves by either side since the last capture or pawn move
  kings = [0, 0] // [white, black]
  /** Two halves of a number for the pieces on the board, kept up to date by make and unmake. */
  low = 0
  high = 0

  constructor(fen: string) {
    const [rows, turn, castling, ep, half] = fen.split(' ')
    rows.split('/').forEach((row, i) => {
      let file = 0
      for (const c of row) {
        if (c >= '1' && c <= '8') { file += Number(c); continue }
        const kind = LETTERS.indexOf(c.toLowerCase())
        const s = (7 - i) * 16 + file++
        this.sq[s] = c === c.toLowerCase() ? -kind : kind
        if (kind === K) this.kings[this.sq[s] > 0 ? 0 : 1] = s
      }
    })
    this.turn = turn === 'w' ? 1 : -1
    this.castling = ['K', 'Q', 'k', 'q'].reduce((bits, c, i) => bits | (castling?.includes(c) ? 1 << i : 0), 0)
    // A castling right means nothing unless the king and that rook are at home.
    for (const [bit, king, rook, side] of [[1, 0x04, 0x07, 1], [2, 0x04, 0x00, 1], [4, 0x74, 0x77, -1], [8, 0x74, 0x70, -1]])
      if (this.sq[king] !== K * side || this.sq[rook] !== R * side) this.castling &= ~bit
    this.ep = ep && ep !== '-' ? parseSquare(ep) : -1
    this.half = Number(half) || 0
    for (let s = 0; s < 128; s++) if (!(s & 0x88) && this.sq[s]) this.toggle(this.sq[s], s)
  }

  private toggle(piece: number, s: number): void {
    const i = ((piece + 6) * 128 + s) * 2
    this.low ^= NUMBERS[i]
    this.high ^= NUMBERS[i + 1]
  }
  /** Whether a pawn can really take en passant now. Two positions that differ only in a right nobody can use are the same. */
  private canPass(): boolean {
    const me = this.turn
    for (const d of [-1, 1]) {
      const from = this.ep - 16 * me + d
      if (from & 0x88 || this.sq[from] !== P * me) continue
      const m: Move = { from, to: this.ep, promo: 0, flag: Flag.EnPassant, captured: -me * P }
      const u = this.make(m)
      const ok = !this.inCheck(me)
      this.unmake(m, u)
      if (ok) return true
    }
    return false
  }
  /** A number that is the same for the same position, whoever got there and how. This is what decides a repetition. */
  key(): number {
    const i = (EXTRA + (this.ep < 0 || !this.canPass() ? 0 : 1 + (this.ep & 7)) * 2 + (this.turn === 1 ? 0 : 1)) * 2
    const j = (EXTRA + 32 + this.castling) * 2
    return ((this.high ^ NUMBERS[i + 1] ^ NUMBERS[j + 1]) & 0x1fffff) * 4294967296 + ((this.low ^ NUMBERS[i] ^ NUMBERS[j]) >>> 0)
  }
  /** Whether a side has more than pawns and a king. */
  officers(side: number): boolean {
    for (let s = 0; s < 128; s++) if (!(s & 0x88) && this.sq[s] * side > P && this.sq[s] * side < K) return true
    return false
  }
  /** Whether a side has nothing left but its king. */
  bare(side: number): boolean {
    for (let s = 0; s < 128; s++) if (!(s & 0x88) && this.sq[s] * side > 0 && this.sq[s] * side !== K) return false
    return true
  }
  /** Lets the other side move, for the search only. */
  pass(): number {
    const { ep } = this
    this.ep = -1
    this.turn = -this.turn
    return ep
  }
  unpass(ep: number): void {
    this.ep = ep
    this.turn = -this.turn
  }

  attacked(s: number, by: number): boolean {
    const b = this.sq
    for (const d of by === 1 ? PAWN_BELOW : PAWN_ABOVE) if (!((s + d) & 0x88) && b[s + d] === by * P) return true
    for (const d of KNIGHT) if (!((s + d) & 0x88) && b[s + d] === by * N) return true
    for (const d of ALL) {
      const slider = d === -16 || d === -1 || d === 1 || d === 16 ? R : B
      let t = s + d
      if (!(t & 0x88) && b[t] === by * K) return true
      while (!(t & 0x88)) {
        if (b[t]) {
          if (b[t] === by * slider || b[t] === by * Q) return true
          break
        }
        t += d
      }
    }
    return false
  }

  inCheck(side = this.turn): boolean {
    return this.attacked(this.kings[side === 1 ? 0 : 1], -side)
  }

  /** Moves that may still leave the mover's king in check. */
  pseudo(capturesOnly = false, first = 0, last = 127): Move[] {
    const out: Move[] = []
    const { sq: b, turn: me } = this
    const add = (from: number, to: number, promo: number, flag: Flag, captured: number) => { out.push({ from, to, promo, flag, captured }) }
    const pawnTo = (from: number, to: number) => {
      const rank = to >> 4
      if (rank === 0 || rank === 7) for (let p = Q; p >= N; p--) add(from, to, p, Flag.None, b[to])
      else add(from, to, 0, Flag.None, b[to])
    }
    for (let s = first; s <= last; s++) {
      if (s & 0x88) { s += 7; continue }
      const piece = b[s] * me
      if (piece <= 0) continue
      if (piece === P) {
        const up = 16 * me
        if (!b[s + up] && (!capturesOnly || (s + up) >> 4 === (me === 1 ? 7 : 0))) {
          pawnTo(s, s + up)
          if (!capturesOnly && s >> 4 === (me === 1 ? 1 : 6) && !b[s + 2 * up]) add(s, s + 2 * up, 0, Flag.Double, 0)
        }
        for (const d of [up - 1, up + 1]) {
          const t = s + d
          if (t & 0x88) continue
          if (b[t] * me < 0) pawnTo(s, t)
          else if (t === this.ep) add(s, t, 0, Flag.EnPassant, -me * P)
        }
        continue
      }
      const slides = piece === B || piece === R || piece === Q
      for (const d of piece === N ? KNIGHT : piece === B ? DIAG : piece === R ? ORTHO : ALL) {
        let t = s + d
        while (!(t & 0x88)) {
          if (b[t] * me > 0) break
          if (b[t] || !capturesOnly) add(s, t, 0, Flag.None, b[t])
          if (b[t] || !slides) break
          t += d
        }
      }
      if (piece === K && !capturesOnly) {
        const rights = me === 1 ? this.castling & 3 : this.castling >> 2
        if (rights && !this.attacked(s, -me)) {
          if (rights & 1 && !b[s + 1] && !b[s + 2] && !this.attacked(s + 1, -me)) add(s, s + 2, 0, Flag.Castle, 0)
          if (rights & 2 && !b[s - 1] && !b[s - 2] && !b[s - 3] && !this.attacked(s - 1, -me)) add(s, s - 2, 0, Flag.Castle, 0)
        }
      }
    }
    return out
  }

  make(m: Move): Undo {
    const { sq: b, turn: me } = this
    const undo = { castling: this.castling, ep: this.ep, half: this.half, low: this.low, high: this.high }
    const piece = b[m.from]
    this.half = piece * me === P || m.captured ? 0 : this.half + 1
    if (m.captured) this.toggle(m.captured, m.flag === Flag.EnPassant ? m.to - 16 * me : m.to)
    b[m.to] = m.promo ? m.promo * me : piece
    b[m.from] = 0
    this.toggle(piece, m.from)
    this.toggle(b[m.to], m.to)
    if (m.flag === Flag.EnPassant) b[m.to - 16 * me] = 0
    if (m.flag === Flag.Castle) {
      const kingside = m.to > m.from
      b[kingside ? m.to - 1 : m.to + 1] = R * me
      b[kingside ? m.to + 1 : m.to - 2] = 0
      this.toggle(R * me, kingside ? m.to - 1 : m.to + 1)
      this.toggle(R * me, kingside ? m.to + 1 : m.to - 2)
    }
    if (piece * me === K) {
      this.kings[me === 1 ? 0 : 1] = m.to
      this.castling &= me === 1 ? ~3 : ~12
    }
    for (const s of [m.from, m.to]) {
      if (s === 0x07) this.castling &= ~1
      else if (s === 0x00) this.castling &= ~2
      else if (s === 0x77) this.castling &= ~4
      else if (s === 0x70) this.castling &= ~8
    }
    this.ep = m.flag === Flag.Double ? m.from + 16 * me : -1
    this.turn = -me
    return undo
  }

  unmake(m: Move, undo: Undo): void {
    const b = this.sq
    const me = (this.turn = -this.turn)
    b[m.from] = m.promo ? P * me : b[m.to]
    b[m.to] = m.flag === Flag.EnPassant ? 0 : m.captured
    if (m.flag === Flag.EnPassant) b[m.to - 16 * me] = m.captured
    if (m.flag === Flag.Castle) {
      const kingside = m.to > m.from
      b[kingside ? m.to + 1 : m.to - 2] = R * me
      b[kingside ? m.to - 1 : m.to + 1] = 0
    }
    if (b[m.from] * me === K) this.kings[me === 1 ? 0 : 1] = m.from
    this.castling = undo.castling
    this.ep = undo.ep
    this.half = undo.half
    this.low = undo.low
    this.high = undo.high
  }

  legal(): Move[] {
    return this.pseudo().filter((m) => {
      const me = this.turn
      const u = this.make(m)
      const ok = !this.inCheck(me)
      this.unmake(m, u)
      return ok
    })
  }

  /** Whether the side to move can move at all. Stops at the first move that works. */
  hasMove(): boolean {
    const me = this.turn
    // One piece at a time, because nearly every position has a move among the first few.
    for (let s = 0; s < 128; s++) {
      if (s & 0x88) { s += 7; continue }
      if (this.sq[s] * me <= 0) continue
      for (const m of this.pseudo(false, s, s)) {
        const u = this.make(m)
        const ok = !this.inCheck(me)
        this.unmake(m, u)
        if (ok) return true
      }
    }
    return false
  }
}

/** The part of a FEN that decides whether two positions count as a repetition. */
export const positionKey = (fen: string) => fen.split(' ').slice(0, 4).join(' ')

export function perft(b: Board, depth: number): number {
  if (depth === 0) return 1
  let n = 0
  for (const m of b.legal()) {
    const u = b.make(m)
    n += perft(b, depth - 1)
    b.unmake(m, u)
  }
  return n
}

/** Whether neither side can ever give checkmate: bare kings, one knight or bishop, or only bishops on squares of one color. Two knights can, if the other side helps. */
export function dead(b: Board): boolean {
  let minors = 0, knights = 0, light = 0
  for (let s = 0; s < 128; s++) {
    if (s & 0x88) { s += 7; continue }
    const k = Math.abs(b.sq[s])
    if (!k || k === K) continue
    if (k !== N && k !== B) return false
    minors++
    if (k === N) knights++
    else if ((s + (s >> 4)) & 1) light++
  }
  return minors < 2 || (!knights && (!light || light === minors))
}

/** What each piece is worth on each square for White, first with many pieces on the board and then in the endgame. */
const [MIDDLE, LATE] = [false, true].map((endgame) => {
  const t = new Int16Array(7 * 128)
  for (let kind = P; kind <= K; kind++) for (let s = 0; s < 128; s++) {
    if (s & 0x88) continue
    const file = s & 7, rank = s >> 4
    const center = 3.5 - Math.max(Math.abs(file - 3.5), Math.abs(rank - 3.5)) // 0 edge .. 3 middle
    let v = VALUE[kind]
    if (kind === P) v += endgame ? rank * 10 : (file === 3 || file === 4 ? rank * 9 : rank * 2)
    else if (kind === N) v += center * 14 - (rank === 0 ? 12 : 0)
    else if (kind === B) v += center * 7 - (rank === 0 ? 12 : 0)
    else if (kind === R) v += rank === 6 ? 20 : 0
    else if (kind === Q) v += endgame ? center * 6 : -rank * 2
    else v += endgame ? center * 12 : rank === 0 && (file <= 2 || file >= 6) ? 35 : -rank * 18
    t[kind * 128 + s] = v
  }
  return t
})
/** Turns the board around, so that one table serves both sides. */
const TURNED = 0x70

/** Material, plus a little credit for centralized, advanced and safely placed pieces. */
export function evaluate(b: Board): number {
  const { sq } = b
  let middle = 0, late = 0, heavy = 0, pawns = 0
  for (let s = 0; s < 128; s++) {
    if (s & 0x88) { s += 7; continue }
    const piece = sq[s]
    if (!piece) continue
    const kind = piece > 0 ? piece : -piece
    if (kind === P) pawns++
    else heavy += VALUE[kind]
    if (piece > 0) { middle += MIDDLE[kind * 128 + s]; late += LATE[kind * 128 + s] }
    else { middle -= MIDDLE[kind * 128 + (s ^ TURNED)]; late -= LATE[kind * 128 + (s ^ TURNED)] }
  }
  if (!pawns && heavy <= 4 * VALUE[B] && dead(b)) return 0
  // A bare king can only be mated with the other king close by.
  if (!pawns && heavy && (b.bare(1) || b.bare(-1))) late += (7 - distance(b.kings[0], b.kings[1])) * (late > 0 ? 12 : -12)
  return (heavy < 2600 ? late : middle) * b.turn
}

/** How close a lone king is to being mated: near the edge, with the other king close by and little room left beside a rook or queen. */
export function chase(b: Board): number {
  if (dead(b)) return 0
  const side = b.bare(-1) ? 1 : -1, [mine, prey] = side === 1 ? b.kings : [b.kings[1], b.kings[0]]
  const file = prey & 7, rank = prey >> 4
  let room = 64
  for (let s = 0; s < 128; s++) {
    if (s & 0x88) { s += 7; continue }
    const kind = b.sq[s] * side
    if (kind !== R && kind !== Q) continue
    const f = s & 7, r = s >> 4
    room = Math.min(room, (f < file ? 7 - f : f > file ? f : 8) * (r < rank ? 7 - r : r > rank ? r : 8))
  }
  const off = Math.max(3 - file, file - 4) + Math.max(3 - rank, rank - 4), apart = Math.abs(file - (mine & 7)) + Math.abs(rank - (mine >> 4))
  return (off * 10 + (14 - apart) * 6 + (64 - room) * 4) * side * b.turn
}

export interface HouseLevel {
  /** Moves looked ahead, before following captures to the end. */
  depth: number
  /** Follow captures past the search depth. Without it a bot misjudges trades. */
  quiesce: boolean
  /** Random error added to each move's score, in hundredths of a pawn. */
  noise: number
  /** Chance of playing any legal move at all. */
  blunder: number
  /** What the bot tends to overlook, with the chance of it on each move. */
  misses?: Partial<Record<Blind, number>>
  /** Positions to look at before it stops looking deeper, not counting the first look, one move ahead. The same on every computer, so a bot is as strong on a slow one. */
  nodes?: number
  /** Time to stop looking deeper, for very slow computers and short clocks. The first look may take up to four times this, so that every move gets a real score. */
  timeMs: number
  /** Uses the faster search and the better informed judgment. */
  strong?: boolean
  /** What the bot likes to do when moves are about equally good. */
  style?: Style
  /** The most that liking can add to a move's score, in hundredths of a pawn. */
  taste?: number
}

/** pawns: pushes pawns. grab: takes things, or goes after them. attack: goes for the king. trade: swaps equal pieces. defend: keeps its king safe and its pieces protected.
 *  queen: brings the queen out. knights: moves its knights and keeps them. bishops: gives its bishops long diagonals and keeps them. squeeze: leaves the other side fewer moves. active: gives its own pieces more moves.
 *  develop: gets its pieces out fast and does not stop for pawns. closed: locks the pawns and leaves them locked. files: puts its rooks on open files. */
export type Style = 'pawns' | 'grab' | 'attack' | 'trade' | 'defend' | 'queen' | 'knights' | 'bishops' | 'squeeze' | 'active' | 'develop' | 'closed' | 'files'

/** Answers that a player can fail to see. reply: any at all. knights: knight moves. lines: a bishop, rook or queen coming from far away. back: a piece that moves backward. pawns: pawn moves. checks: checks. */
export type Blind = 'reply' | 'knights' | 'lines' | 'back' | 'pawns' | 'checks'

const distance = (a: number, b: number) => Math.max(Math.abs((a & 7) - (b & 7)), Math.abs((a >> 4) - (b >> 4)))
const alike = (a: number, b: number) => a !== K && b !== K && Math.abs(VALUE[a] - VALUE[b]) <= 10

/** Own pieces, not counting pawns and the king, that nothing protects. */
function loose(b: Board, side: number): number {
  let n = 0
  for (let s = 0; s < 128; s++) if (!(s & 0x88) && b.sq[s] * side > P && b.sq[s] * side < K && !b.attacked(s, side)) n++
  return n
}

/** How many moves a side has. Taking in passing counts only for the side to move. */
function room(b: Board, side: number): number {
  const { turn, ep } = b
  if (side !== turn) { b.turn = side; b.ep = -1 }
  const n = b.pseudo().length
  b.turn = turn; b.ep = ep
  return n
}

/** Whether a bot with this blind spot fails to see a move that was just made on the board. */
function unseen(b: Board, m: Move, what: Blind): boolean {
  if (what === 'reply') return true
  if (what === 'checks') return b.inCheck()
  const side = -b.turn, kind = m.promo ? P : b.sq[m.to] * side
  if (what === 'knights') return kind === N
  if (what === 'pawns') return kind === P
  if (kind === P || kind === K) return false
  if (what === 'lines') return kind !== N && distance(m.from, m.to) >= 4
  return ((m.to >> 4) - (m.from >> 4)) * side < 0
}

/** Whether taking there gives up more than it gets, if the other side takes back. */
const greedy = (b: Board, m: Move, kind: number) => VALUE[Math.abs(m.captured)] < VALUE[kind] - 10 && b.attacked(m.to, -b.turn)

/** How much a style likes a legal move, from -1 to 1. A `careful` bot, one that follows trades to the end, does not grab what costs more than it wins. */
export function liking(b: Board, m: Move, style: Style, careful = false): number {
  const me = b.turn
  const kind = b.sq[m.from] * me
  const taken = Math.abs(m.captured)
  if (style === 'pawns') return kind === P ? 1 : 0
  if (style === 'grab' && taken) return careful && greedy(b, m, kind) ? 0 : 0.6 + (0.4 * VALUE[taken]) / VALUE[Q]
  if (style === 'queen') return kind === Q ? 1 : 0
  // Giving the favorite piece for one of another kind. Winning something with it is fine.
  const swaps = taken > P && taken !== kind && VALUE[taken] <= VALUE[kind] + 10 && b.attacked(m.to, -me)
  if (style === 'knights') return kind === N ? (taken ? (swaps ? -0.4 : 0) : 0.5 + 0.5 * Number(distance(m.to, b.kings[me === 1 ? 1 : 0]) < distance(m.from, b.kings[me === 1 ? 1 : 0]))) : 0
  if (style === 'bishops') {
    if (kind !== B) return 0
    if (taken) return swaps ? -0.4 : 0
    const reach = (s: number) => b.pseudo(false, s, s).length
    const before = reach(m.from)
    const undo = b.make(m)
    b.turn = me
    const after = reach(m.to)
    b.turn = -me
    b.unmake(m, undo)
    return Math.max(-1, Math.min(1, (after - before) / 6))
  }
  if (style === 'develop') {
    if (m.flag === Flag.Castle) return 1
    const home = me === 1 ? 0 : 7, center = (m.to & 7) === 3 || (m.to & 7) === 4
    if (kind === N || kind === B) return m.from >> 4 === home && m.to >> 4 !== home ? 1 : 0
    if (kind === P) return taken ? 0 : center ? 0.4 : -0.2
    return taken === P ? -0.4 : 0
  }
  if (style === 'closed') {
    if (kind !== P) return 0
    if (taken) return -1
    const ahead = m.to + 16 * me
    return !(ahead & 0x88) && b.sq[ahead] === -me * P ? 1 : 0
  }
  if (style === 'files') {
    if (kind !== R || (taken && greedy(b, m, kind))) return 0
    const file = (s: number) => { let own = 0, foe = 0; for (let t = s & 7; t < 128; t += 16) { if (b.sq[t] === P * me) own++; else if (b.sq[t] === -P * me) foe++ } return own ? 0 : foe ? 0.6 : 1 }
    return Math.max(-1, Math.min(1, file(m.to) - file(m.from) + (m.to >> 4 === (me === 1 ? 6 : 1) ? 0.5 : 0)))
  }
  const mine = style === 'active' ? room(b, me) : 0, theirs = style === 'squeeze' ? room(b, -me) : 0
  const looseBefore = style === 'defend' ? loose(b, me) : 0
  const king = b.kings[me === 1 ? 0 : 1]
  const foe = b.kings[me === 1 ? 1 : 0]
  const u = b.make(m)
  try {
    if (style === 'grab') {
      // Going after something: the moved piece now hits one that is worth more or that nothing protects.
      if (kind === K) return 0
      b.turn = me
      const hits = b.pseudo(true, m.to, m.to).some((x) => x.captured && Math.abs(x.captured) !== K && (VALUE[Math.abs(x.captured)] > VALUE[kind] + 10 || !b.attacked(x.to, -me)))
      b.turn = -me
      return hits ? 0.5 : 0
    }
    if (style === 'attack') {
      if (b.inCheck()) return 1
      if (kind === K) return 0
      const near = distance(m.to, foe)
      return (distance(m.from, foe) - near) * 0.15 + (near <= 2 ? 0.3 : 0)
    }
    if (style === 'squeeze') return Math.max(-1, Math.min(1, (theirs - room(b, -me)) / 8))
    if (style === 'active') return Math.max(-1, Math.min(1, (room(b, me) - mine) / 8))
    if (style === 'trade') {
      if (taken) return alike(kind, taken) ? 1 : 0
      // Offering a trade: the moved piece now faces one of the same worth that could take it.
      if (kind === P || kind === K) return 0
      return b.pseudo(true).some((x) => x.to === m.to && alike(Math.abs(b.sq[x.from]), kind)) ? 0.5 : 0
    }
    if (m.flag === Flag.Castle) return 1
    let v = (looseBefore - loose(b, me)) * 0.4
    if (kind === K && u.castling & (me === 1 ? 3 : 12)) v -= 0.7
    if (kind === P && distance(m.from, king) === 1) v -= 0.5
    return Math.max(-1, Math.min(1, v))
  } finally {
    b.unmake(m, u)
  }
}

class OutOfTime extends Error {}
/** Half-moves after which a search stops, whatever is still hanging. */
const DEEPEST = 30

/** Brings the most promising move that is left to place `i`. Most of the time one of the first few is enough, so sorting all of them is wasted. */
export function nextBest(moves: Move[], worth: number[], i: number): Move {
  let top = i
  for (let j = i + 1; j < moves.length; j++) if (worth[j] > worth[top]) top = j
  const m = moves[top], w = worth[top]
  moves[top] = moves[i]; worth[top] = worth[i]
  moves[i] = m; worth[i] = w
  return m
}

/** `seen` holds the position keys of the game so far, so that a bot that is winning does not repeat itself into a draw. */
export function chooseMove(fen: string, level: HouseLevel, random: () => number = Math.random, seen: string[] = []): string | null {
  const b = new Board(fen)
  const root = b.legal()
  if (!root.length) return null
  const any = () => root[Math.floor(random() * root.length)]
  // Against a lone king there is one thing to do, and anybody who looks ahead at all goes about it with care.
  const hunting = level.depth >= 2 && level.blunder < 0.1 && b.bare(-b.turn) && b.officers(b.turn)
  // Weaker players know what to do, but not how to go about it.
  const cornering = hunting && level.depth >= 3
  const { style, taste } = hunting ? { style: undefined, taste: 0 } : { taste: 0, ...level }, noise = hunting ? level.noise / 6 : level.noise
  if (!hunting && random() < level.blunder) {
    // A random move still leans toward the bot's style: the better liked of two.
    const [x, y] = [any(), any()]
    return moveToUci(style && liking(b, y, style) > liking(b, x, style) ? y : x)
  }
  const likes = new Map(root.map((m) => [m, style ? liking(b, m, style, level.quiesce) * taste : 0]))
  const spread = Math.max(...likes.values()) - Math.min(...likes.values())

  // Positions of the game so far, this one included. Coming back to one counts as a draw, anywhere in the search.
  const past = new Set([...seen.map((k) => new Board(k).key()), b.key()])
  const start = Date.now()
  const clock: Clock = { until: start + 4 * level.timeMs, left: Infinity, past }
  const blind = hunting ? [] : (Object.entries(level.misses ?? {}) as [Blind, number][]).filter(([, chance]) => random() < chance).map(([what]) => what)
  let mine: Move
  // Nobody forgets that the piece they just took with can be taken back.
  if (blind.length) clock.unseen = (m) => blind.some((what) => unseen(b, m, what)) && (blind.includes('reply') || !(mine.captured && m.to === mine.to))
  const worthOf = cornering ? (x: Board) => evaluate(x) + chase(x) : evaluate
  const path: number[] = []
  let nodes = 0
  // Quiet moves that refuted something before are tried first. The order changes how long a search takes, not what it finds.
  const killers = new Int32Array(2 * (DEEPEST + 1)), history = new Int32Array(128 * 128)
  const code = (m: Move) => m.from * 128 + m.to

  const plain = (depth: number, alpha: number, beta: number, ply: number): number => {
    if (--clock.left < 0 || ((++nodes & 1023) === 0 && Date.now() > clock.until)) throw new OutOfTime()
    const check = b.inCheck()
    if (b.half >= 100 && (!check || b.hasMove())) return 0
    const key = b.key()
    if (b.half >= 4) {
      if (past.has(key)) return 0
      for (let i = path.length - 2; i >= 0 && i >= path.length - b.half; i -= 2) if (path[i] === key) return 0
    }
    const quiet = depth <= 0 && !check
    if (quiet) {
      if (!b.hasMove()) return 0
      const stand = worthOf(b)
      if (!level.quiesce || stand >= beta) return stand
      if (stand > alpha) alpha = stand
    }
    if (ply > DEEPEST) return b.hasMove() ? worthOf(b) : check ? -MATE + ply : 0
    const me = b.turn
    let any = false, missed = false
    const moves = b.pseudo(quiet)
    const worth = moves.map((m) => m.captured || m.promo ? 1e8 + VALUE[Math.abs(m.captured)] * 10 - VALUE[Math.abs(b.sq[m.from])] + VALUE[m.promo] * 10
      : code(m) === killers[ply * 2] ? 9e7 : code(m) === killers[ply * 2 + 1] ? 8e7 : history[code(m)])
    path.push(key)
    try {
      for (let i = 0; i < moves.length; i++) {
        const m = nextBest(moves, worth, i)
        const u = b.make(m)
        if (b.inCheck(me)) { b.unmake(m, u); continue }
        any = true
        if (ply === 1 && clock.unseen?.(m)) { b.unmake(m, u); missed = true; continue }
        let v: number
        try {
          v = -plain(depth - 1, -beta, -alpha, ply + 1)
        } finally {
          b.unmake(m, u)
        }
        if (v >= beta) {
          if (!m.captured && !m.promo) {
            if (killers[ply * 2] !== code(m)) { killers[ply * 2 + 1] = killers[ply * 2]; killers[ply * 2] = code(m) }
            if (depth > 0) history[code(m)] += depth * depth
          }
          return v
        }
        if (v > alpha) alpha = v
      }
    } finally { path.pop() }
    if (!any && !quiet) return check ? -MATE + ply : 0
    // Whatever was missed, the other side is not expected to be worse off for it.
    return missed ? Math.max(alpha, worthOf(b)) : alpha
  }

  const search = level.strong ? deepSearch(b, clock, cornering ? (x) => judge(x) + chase(x) : judge) : plain

  let scores = root.map((m) => ({ m, v: 0 }))
  try {
    for (let d = 1; d <= level.depth; d++) {
      if (d > 1) {
        if (d === 2) clock.left = level.nodes ?? Infinity
        clock.until = start + level.timeMs
        if (Date.now() > clock.until) break
      }
      const next: typeof scores = []
      let best = -Infinity
      for (const { m } of scores) {
        mine = m
        const u = b.make(m)
        try {
          // A window as wide as the noise and the style keeps near-best moves comparable.
          const floor = best - noise * 2 - spread - 1
          let v: number
          if (past.has(b.key())) v = 0
          else {
            try { v = -search(d - 1, -Infinity, floor === -Infinity ? Infinity : -floor, 1) } catch (e) {
              // Only a very slow computer gets here. The remaining moves are scored without a search.
              if (d > 1 || !(e instanceof OutOfTime || e instanceof Halt)) throw e
              v = -worthOf(b)
            }
          }
          next.push({ m, v })
          best = Math.max(best, v)
        } finally {
          b.unmake(m, u)
        }
      }
      scores = next.sort((x, y) => y.v - x.v)
      if (Math.abs(scores[0].v) > MATE - 100) break
    }
  } catch (e) {
    if (!(e instanceof OutOfTime || e instanceof Halt)) throw e
  }
  const ranked = scores.map(({ m, v }) => ({ m, v: v + (Math.abs(v) > MATE - 100 ? 0 : (random() * 2 - 1) * noise + likes.get(m)!) + random() * 0.01 }))
  ranked.sort((x, y) => y.v - x.v)
  return moveToUci(ranked[0].m)
}
