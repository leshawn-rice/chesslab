// Recognizes the features of a position that lessons talk about, so that a check can tell whether a position shows what the lesson says.
import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js'

type Piece = { type: PieceSymbol; color: Color; square: Square; f: number; r: number }
const FILES = 'abcdefgh'
const other = (c: Color): Color => (c === 'w' ? 'b' : 'w')
const at = (f: number, r: number) => (FILES[f] + (r + 1)) as Square
const light = (f: number, r: number) => (f + r) % 2 === 1

export class Structure {
  readonly game: Chess
  private readonly all: Piece[]
  constructor(fen: string) {
    this.game = new Chess(fen)
    this.all = this.game.board().flat().flatMap((p) => (p ? [{ ...p, f: FILES.indexOf(p.square[0]), r: Number(p.square[1]) - 1 }] : []))
  }
  private of(color: Color, type: PieceSymbol) { return this.all.filter((p) => p.color === color && p.type === type) }
  private pawn(square: string) { return this.all.find((p) => p.square === square && p.type === 'p') }
  /** Rows a pawn has gone, seen from its own side. */
  private far(color: Color, r: number) { return color === 'w' ? r : 7 - r }
  private onFile(color: Color, f: number) { return this.of(color, 'p').filter((p) => p.f === f) }

  isolated(sq: string) { const p = this.pawn(sq); return !!p && !this.onFile(p.color, p.f - 1).length && !this.onFile(p.color, p.f + 1).length }
  doubled(sq: string) { const p = this.pawn(sq); return !!p && this.onFile(p.color, p.f).length > 1 }
  passed(sq: string) {
    const p = this.pawn(sq)
    return !!p && !this.of(other(p.color), 'p').some((q) => Math.abs(q.f - p.f) <= 1 && this.far(p.color, q.r) > this.far(p.color, p.r))
  }
  /** Its neighbors have gone past it, it has an open road behind it for an enemy rook, and an enemy pawn covers the square in front. */
  backward(sq: string) {
    const p = this.pawn(sq)
    if (!p || this.isolated(sq)) return false
    const near = [...this.onFile(p.color, p.f - 1), ...this.onFile(p.color, p.f + 1)], step = p.color === 'w' ? 1 : -1
    return near.every((q) => this.far(p.color, q.r) > this.far(p.color, p.r)) && !this.onFile(other(p.color), p.f).length
      && this.of(other(p.color), 'p').some((q) => Math.abs(q.f - p.f) === 1 && q.r === p.r + 2 * step)
  }
  /** Two pawns side by side with no neighbors on either side, both on open roads. */
  hanging(a: string, b: string) {
    const [p, q] = [this.pawn(a), this.pawn(b)].sort((x, y) => (x?.f ?? 0) - (y?.f ?? 0))
    return !!p && !!q && p.color === q.color && q.f - p.f === 1 && Math.abs(p.r - q.r) <= 1 && this.far(p.color, p.r) >= 3
      && !this.onFile(p.color, p.f - 1).length && !this.onFile(p.color, q.f + 1).length && ![p, q].some((x) => this.onFile(other(p.color), x.f).length)
  }
  /** The first pawn protects the second, and so on, and an enemy pawn stops the last one. */
  chain(...squares: string[]) {
    const ps = squares.map((s) => this.pawn(s))
    if (ps.length < 2 || ps.some((p) => !p || p.color !== ps[0]!.color)) return false
    const step = ps[0]!.color === 'w' ? 1 : -1, head = ps.at(-1)!
    const front = this.pawn(at(head.f, head.r + step))
    return ps.every((p, i) => !i || (Math.abs(p!.f - ps[i - 1]!.f) === 1 && p!.r === ps[i - 1]!.r + step)) && !!front && front.color !== head.color
  }
  private side(color: Color, wing: string) { const files = wing === 'queenside' ? [0, 1, 2] : wing === 'kingside' ? [5, 6, 7] : [3, 4]; return this.of(color, 'p').filter((p) => files.includes(p.f)).length }
  majority(color: Color, wing: string) { return this.side(color, wing) > this.side(other(color), wing) }

  /** No enemy pawn can ever attack the square, and it lies in the enemy half or the center. */
  outpost(sq: string, color: Color) {
    const f = FILES.indexOf(sq[0]), r = Number(sq[1]) - 1
    return this.far(color, r) >= 3 && !this.of(other(color), 'p').some((p) => Math.abs(p.f - f) === 1 && this.far(color, p.r) > this.far(color, r))
  }
  open(file: string) { const f = FILES.indexOf(file); return !this.onFile('w', f).length && !this.onFile('b', f).length }
  halfOpen(file: string, color: Color) { const f = FILES.indexOf(file); return !this.onFile(color, f).length && !!this.onFile(other(color), f).length }
  /** At least two of its own pawns in the center files stand on its color and are stopped, or most of all pawns stand on its color. */
  badBishop(sq: string) {
    const b = this.all.find((p) => p.square === sq && p.type === 'b')
    if (!b) return false
    const own = this.of(b.color, 'p'), same = own.filter((p) => light(p.f, p.r) === light(b.f, b.r)), step = b.color === 'w' ? 1 : -1
    return same.length > own.length / 2 && same.some((p) => p.f >= 2 && p.f <= 5 && this.game.get(at(p.f, p.r + step)))
  }
  bishopPair(color: Color) { const n = (c: Color) => new Set(this.of(c, 'b').map((b) => light(b.f, b.r))).size; return n(color) === 2 && n(other(color)) < 2 }
  oppositeBishops() { const [w, b] = [this.of('w', 'b'), this.of('b', 'b')]; return w.length === 1 && b.length === 1 && light(w[0].f, w[0].r) !== light(b[0].f, b[0].r) }
  oppositeCastling() { const [w, b] = [this.of('w', 'k')[0], this.of('b', 'k')[0]]; return (w.f <= 2 && b.f >= 5) || (b.f <= 2 && w.f >= 5) }
  /** Both center files are blocked by pawns that face each other. */
  lockedCenter() { return [3, 4].every((f) => this.onFile('w', f).some((p) => { const x = this.game.get(at(f, p.r + 1)); return x?.type === 'p' && x.color === 'b' })) || (this.chainStops('w') && this.chainStops('b')) }
  private chainStops(color: Color) { const step = color === 'w' ? 1 : -1; return this.of(color, 'p').some((p) => (p.f === 3 || p.f === 4) && this.pawn(at(p.f, p.r + step)) && this.of(color, 'p').some((q) => Math.abs(q.f - p.f) === 1 && q.r === p.r - step)) }
  /** The king's pawns have moved off this color, and the bishop that would cover for them is gone. */
  weakColor(shade: 'light' | 'dark', color: Color) {
    const k = this.of(color, 'k')[0], home = color === 'w' ? 1 : 6
    if (this.of(color, 'b').some((b) => light(b.f, b.r) === (shade === 'light'))) return false
    const near = [k.f - 1, k.f, k.f + 1].filter((f) => f >= 0 && f <= 7)
    return near.filter((f) => light(f, home) === (shade === 'light') || light(f, home + (color === 'w' ? 1 : -1)) === (shade === 'light')).filter((f) => !this.pawn(at(f, home)) ).length >= 1
  }
  /** Pawns that could take each other, and have not. */
  tension(a: string, b: string) { const [p, q] = [this.pawn(a), this.pawn(b)]; return !!p && !!q && p.color !== q.color && Math.abs(p.f - q.f) === 1 && Math.abs(p.r - q.r) === 1 && (p.color === 'w' ? q.r > p.r : p.r > q.r) }
  /** Points of the pieces, with a pawn as 1. */
  material(color: Color) { const v = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }; return this.all.filter((p) => p.color === color).reduce((n, p) => n + v[p.type], 0) }
}

const side = (s: string): Color => { if (s !== 'white' && s !== 'black') throw new Error(`"${s}" should be white or black`); return s === 'white' ? 'w' : 'b' }
const FEATURES: Record<string, (s: Structure, a: string[]) => boolean> = {
  isolated: (s, [q]) => s.isolated(q), doubled: (s, [q]) => s.doubled(q), passed: (s, [q]) => s.passed(q), backward: (s, [q]) => s.backward(q),
  hanging: (s, [a, b]) => s.hanging(a, b), chain: (s, a) => s.chain(...a), majority: (s, [c, w]) => s.majority(side(c), w),
  outpost: (s, [q, c]) => s.outpost(q, side(c)), 'open-file': (s, [f]) => s.open(f), 'half-open-file': (s, [f, c]) => s.halfOpen(f, side(c)),
  'bad-bishop': (s, [q]) => s.badBishop(q), 'bishop-pair': (s, [c]) => s.bishopPair(side(c)), 'opposite-bishops': (s) => s.oppositeBishops(),
  'opposite-castling': (s) => s.oppositeCastling(), 'locked-center': (s) => s.lockedCenter(), 'weak-color': (s, [x, c]) => s.weakColor(x as 'light', side(c)),
  tension: (s, [a, b]) => s.tension(a, b), check: (s) => s.game.inCheck(), checkmate: (s) => s.game.isCheckmate(), stalemate: (s) => s.game.isStalemate(),
  'no-queens': (s) => !s.game.board().flat().some((p) => p?.type === 'q'),
  /** "ahead white 2": more points on the board. "level": the same. */
  ahead: (s, [c, n]) => s.material(side(c)) - s.material(side(c) === 'w' ? 'b' : 'w') >= Number(n ?? 1), level: (s) => s.material('w') === s.material('b'),
  /** "piece n d5 white": where something stands. */
  piece: (s, [t, q, c]) => { const p = s.game.get(q as Square); return p?.type === t && p.color === side(c) }
}
/** Whether a claim such as "isolated d4" or "not passed e6" is true of a position. Throws on a claim it does not know. */
export function holds(fen: string, claim: string): boolean {
  const words = claim.split(/\s+/), no = words[0] === 'not'
  const [name, ...args] = no ? words.slice(1) : words
  const test = FEATURES[name]
  if (!test) throw new Error(`nothing knows how to check "${claim}"`)
  return test(new Structure(fen), args) !== no
}

const SQUARES = [...FILES].flatMap((f) => [1, 2, 3, 4, 5, 6, 7, 8].map((r) => `${f}${r}`))
const some = (test: (s: Structure, q: string) => boolean) => (s: Structure) => SQUARES.some((q) => test(s, q))
/** What at least one position of a lesson must show when the lesson has this theme. */
export const SHOWN_BY: Record<string, (s: Structure) => boolean> = {
  isolatedPawn: some((s, q) => s.isolated(q)), passedPawn: some((s, q) => s.passed(q)), doubledPawns: some((s, q) => s.doubled(q)), backwardPawn: some((s, q) => s.backward(q)),
  hangingPawns: (s) => SQUARES.some((q) => { const n = String.fromCharCode(q.charCodeAt(0) + 1); return [-1, 0, 1].some((d) => s.hanging(q, `${n}${Number(q[1]) + d}`)) }),
  pawnChain: (s) => SQUARES.some((q) => [-1, 1].some((x) => [-1, 1].some((y) => s.chain(q, `${String.fromCharCode(q.charCodeAt(0) + x)}${Number(q[1]) + y}`)))),
  pawnMajority: (s) => (['w', 'b'] as const).some((c) => ['queenside', 'kingside'].some((w) => s.majority(c, w))),
  openFile: (s) => [...FILES].some((f) => s.open(f)), badBishop: some((s, q) => s.badBishop(q)), bishopPair: (s) => s.bishopPair('w') || s.bishopPair('b'),
  outpost: (s) => SQUARES.some((q) => (['w', 'b'] as const).some((c) => s.outpost(q, c) && s.game.get(q as Square)?.type === 'n' && s.game.get(q as Square)?.color === c)),
  oppositeBishops: (s) => s.oppositeBishops(), closedCenter: (s) => s.lockedCenter(), weakSquares: (s) => SQUARES.some((q) => s.outpost(q, 'w') || s.outpost(q, 'b')), oppositeCastling: (s) => s.oppositeCastling(),
  rookEndgame: (s) => !s.game.board().flat().some((p) => p && 'qbn'.includes(p.type)) && s.game.board().flat().some((p) => p?.type === 'r'),
  pawnEndgame: (s) => s.game.board().flat().every((p) => !p || 'kp'.includes(p.type)),
  tension: (s) => SQUARES.some((q) => SQUARES.some((x) => s.tension(q, x)))
}
