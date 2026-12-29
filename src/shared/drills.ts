// Questions for the short drills. Every answer is worked out from the rules of chess, never written by hand.
import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js'

import { pinnedBy } from './motifs'
import type { Pieces } from './position'

export type DrillKind = 'threats' | 'pins' | 'visualize'
export interface DrillQuestion {
  /** The position on show. */
  fen: string
  view: 'white' | 'black'
  prompt: string
  /** Moves to follow without seeing them, as written in a game. */
  line?: string
  answer:
    | { kind: 'square'; square: string }
    | { kind: 'choice'; options: string[]; right: number }
    /** Any checkmate by the side to move is right. */
    | { kind: 'mate' }
  /** What to show once it is answered. */
  after: { fen: string; arrows: Array<{ from: string; to: string }>; says: string }
}
interface Source { fen: string; moves: string[] }

const NAMES: Record<PieceSymbol, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' }
const SIDE = { w: 'White', b: 'Black' } as const
const other = (c: Color): Color => (c === 'w' ? 'b' : 'w')
const view = (c: Color) => (c === 'w' ? 'white' : 'black') as 'white' | 'black'
const pieces = (c: Chess, color: Color) => c.board().flat().flatMap((p) => (p && p.color === color ? [p] : []))
const kingOf = (c: Chess, color: Color) => c.findPiece({ type: 'k', color })[0]
const choose = <T>(all: T[], random: () => number): T | undefined => all[Math.floor(random() * all.length)]

/** Whether a piece of this side is pinned to its king. What it attacks or protects is then open to argument. */
function pinned(fen: string, color: Color): boolean {
  const c = new Chess(fen)
  const king = kingOf(c, color)
  const before = c.attackers(king, other(color)).length
  return pieces(c, color).some((p) => {
    if (p.type === 'k') return false
    c.remove(p.square)
    const open = c.attackers(king, other(color)).length > before
    c.put(p, p.square)
    return open
  })
}

/** The one piece or pawn that the side to move can take without losing anything on that square. */
export function freePiece(fen: string): { square: string; type: PieceSymbol; by: string } | null {
  const c = new Chess(fen)
  const free = new Map<string, Move>()
  for (const m of c.moves({ verbose: true })) {
    if (!m.captured || free.has(m.to)) continue
    // Taken in passing, a pawn is not on the square the other pawn goes to.
    if (m.isEnPassant()) return null
    if (!new Chess(m.after).moves({ verbose: true }).some((r) => r.to === m.to)) free.set(m.to, m)
  }
  const [only, ...rest] = [...free.values()]
  return only && !rest.length ? { square: only.to, type: only.captured!, by: only.from } : null
}
/** The one piece, apart from pawns and the king, that nothing of its own side protects. */
export function loosePiece(fen: string, color: Color): { square: string; type: PieceSymbol } | null {
  if (pinned(fen, color)) return null
  const c = new Chess(fen)
  const all = pieces(c, color).filter((p) => p.type !== 'p' && p.type !== 'k')
  const loose = all.filter((p) => !c.attackers(p.square, color).length)
  return loose.length === 1 && all.length > 2 ? { square: loose[0].square, type: loose[0].type } : null
}

/** A question about what the side to move threatens, seen by the side that has to notice. */
export function threatQuestion(p: Source, random: () => number): DrillQuestion | null {
  const c = new Chess(p.fen)
  c.move(p.moves[0])
  const fen = c.fen()
  const them = c.turn(), you = other(them)
  if (c.isCheck() || c.isGameOver()) return null
  const says = `You are ${SIDE[you]}, and it is ${SIDE[them]}'s move.`
  const makers: Array<() => DrillQuestion | null> = [
    () => {
      const mate = c.moves({ verbose: true }).find((m) => m.san.endsWith('#'))
      return mate ? { fen, view: view(you), prompt: `${says} Play the checkmate they are threatening.`, answer: { kind: 'mate' }, after: { fen, arrows: [{ from: mate.from, to: mate.to }], says: `${mate.san} is checkmate.` } } : null
    },
    () => {
      const free = freePiece(fen)
      return free && { fen, view: view(you), prompt: `${says} One of your pieces or pawns can be taken, and you could not take back. Click it.`, answer: { kind: 'square', square: free.square }, after: { fen, arrows: [{ from: free.by, to: free.square }], says: `The ${NAMES[free.type]} on ${free.square} can be taken for nothing.` } }
    },
    () => {
      const loose = loosePiece(fen, you)
      return loose && { fen, view: view(you), prompt: `You are ${SIDE[you]}. Which one of your pieces does nothing protect? Pawns and the king do not count.`, answer: { kind: 'square', square: loose.square }, after: { fen, arrows: [], says: `Nothing protects the ${NAMES[loose.type]} on ${loose.square}. Loose pieces are easy targets.` } }
    }
  ]
  const first = Math.floor(random() * makers.length)
  for (let i = 0; i < makers.length; i++) { const q = makers[(first + i) % makers.length](); if (q) return q }
  return null
}

const WORTH: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 }
export interface Pin { square: Square; type: PieceSymbol; by: Square; king: Square }
/** The pieces and pawns of a side that are pinned to their king. */
export function pinsOf(fen: string, color: Color): Pin[] {
  const c = new Chess(fen), king = kingOf(c, color)
  return pieces(c, color).flatMap((p) => { const by = pinnedBy(c, p.square); return by ? [{ square: p.square, type: p.type, by, king }] : [] })
}
export interface Discovery { /** The piece in the way. */ square: Square; type: PieceSymbol; /** The piece behind it. */ by: Square; target: Square }
/**
 * What the side to move could attack by moving another piece out of the way: the king, or a piece worth more than the attacker.
 * Nothing attacks the target yet, and only one piece can open an attack on it, however weak the attack would be.
 */
export function discoveriesOf(fen: string): Discovery[] {
  const c = new Chess(fen), me = c.turn(), out: Discovery[] = []
  const leaving = c.moves({ verbose: true })
  const targets = pieces(c, other(me)).filter((p) => WORTH[p.type] >= 5 && !c.attackers(p.square, me).length)
  for (const target of targets) {
    // By the piece that opens it: what would attack the target. Pieces in the way that cannot leave count too, and so does castling.
    const opened = new Map<Square, Set<Square>>()
    const add = (from: Square, by: Square[]) => { if (by.length) opened.set(from, new Set([...(opened.get(from) ?? []), ...by])) }
    for (const p of pieces(c, me)) {
      c.remove(p.square)
      add(p.square, c.attackers(target.square, me))
      c.put(p, p.square)
    }
    const after = leaving.filter((m) => m.to !== target.square).map((m) => ({ m, by: new Chess(m.after).attackers(target.square, me).filter((s) => s !== m.to) }))
    for (const { m, by } of after) add(m.from, by)
    const [only, ...rest] = opened
    if (!only || rest.length || only[1].size !== 1) continue
    const [square, [by]] = [only[0], [...only[1]]], behind = c.get(by)
    // The piece has to be able to leave the line, not only to move along it.
    if (behind && WORTH[behind.type] < WORTH[target.type] && !pinnedBy(c, by) && after.some((x) => x.m.from === square && x.by.includes(by))) out.push({ square, type: c.get(square)!.type, by, target: target.square })
  }
  return out
}

/** A question about a pin that is on the board, or about a discovered attack that is possible. */
export function pinQuestion(p: Source, discovery: boolean, random: () => number): DrillQuestion | null {
  const c = new Chess(p.fen)
  c.move(p.moves[0])
  const fen = c.fen(), you = c.turn()
  if (c.isCheck() || c.isGameOver()) return null
  const base = { fen, view: view(you) }
  const at = (s: Square) => `${NAMES[c.get(s)!.type]} on ${s}`
  const pins = (['w', 'b'] as const).flatMap((color) => { const all = pinsOf(fen, color); return all.length === 1 ? [{ ...all[0], color }] : [] })
  const pin = choose(pins, random)
  const pinSays = pin && `The ${at(pin.by)} pins the ${at(pin.square)} to the king on ${pin.king}.`
  const pinArrow = pin ? [{ from: pin.by, to: pin.king }] : []
  const found = choose(discoveriesOf(fen).filter((d) => d.type !== 'k'), random)
  const foundSays = found && `When the ${at(found.square)} moves away, the ${at(found.by)} attacks the ${at(found.target)}.`
  const foundArrow = found ? [{ from: found.by, to: found.target }] : []
  const pinMakers: Array<() => DrillQuestion | null> = [
    () => (pin ? { ...base, prompt: `One of ${SIDE[pin.color]}'s pieces or pawns is pinned to its king. Click it.`, answer: { kind: 'square', square: pin.square }, after: { fen, arrows: pinArrow, says: pinSays! } } : null),
    () => (pin ? { ...base, prompt: `${SIDE[pin.color]}'s ${at(pin.square)} is pinned to its king. Click the piece that pins it.`, answer: { kind: 'square', square: pin.by }, after: { fen, arrows: pinArrow, says: pinSays! } } : null),
    () => {
      const mine = pins.find((x) => x.color === you)
      if (!mine) return null
      const moves = c.moves({ square: mine.square, verbose: true })
      return { ...base, prompt: `You are ${SIDE[you]}. Your ${at(mine.square)} is pinned to your king. Does it have any legal move?`, answer: { kind: 'choice', options: ['Yes', 'No'], right: moves.length ? 0 : 1 },
        after: { fen, arrows: [{ from: mine.by, to: mine.king }], says: moves.length ? `It can still move along the line of the pin, for example ${moves[0].san}.` : 'It has no legal move.' } }
    }
  ]
  const discoveryMakers: Array<() => DrillQuestion | null> = [
    () => (found ? { ...base, prompt: `You are ${SIDE[you]}. Which of your pieces or pawns could move away and open an attack on the ${at(found.target)}? Click it.`, answer: { kind: 'square', square: found.square }, after: { fen, arrows: foundArrow, says: foundSays! } } : null),
    () => (found ? { ...base, prompt: `You are ${SIDE[you]}. If your ${at(found.square)} moves out of the way, which piece attacks the ${at(found.target)}? Click it.`, answer: { kind: 'square', square: found.by }, after: { fen, arrows: foundArrow, says: foundSays! } } : null)
  ]
  const makers = discovery ? discoveryMakers : pinMakers
  const first = Math.floor(random() * makers.length)
  for (let i = 0; i < makers.length; i++) { const q = makers[(first + i) % makers.length](); if (q) return q }
  return null
}

/** Writes moves with their numbers, as in a game. */
function written(fen: string, sans: string[]): string {
  const [, turn, , , , n] = fen.split(' ')
  const offset = turn === 'b' ? 1 : 0
  return sans.map((san, i) => {
    const at = i + offset
    return at % 2 === 0 ? `${Number(n) + at / 2}. ${san}` : i === 0 ? `${n}... ${san}` : san
  }).join(' ')
}

/** A question about the position after a few moves that are only written down. */
export function visualizeQuestion(p: Source, length: number, random: () => number): DrillQuestion | null {
  if (p.moves.length < length) return null
  const c = new Chess(p.fen)
  const start = c.fen()
  const played = p.moves.slice(0, length).map((m) => c.move(m))
  const end = c.fen()
  const base = { fen: start, view: view(played[0].color), line: written(start, played.map((m) => m.san)) }
  const after = (says: string, arrows: DrillQuestion['after']['arrows'] = []) => ({ fen: end, arrows, says })
  const makers: Array<() => DrillQuestion | null> = [
    () => {
      // Follows each piece from its first square to its last.
      const from = new Map<string, string>()
      for (const m of played) {
        const origin = from.get(m.from) ?? m.from
        from.delete(m.from)
        from.set(m.to, origin)
      }
      // The last move gives its piece away, so another one is asked for where there is one. Castled rooks and new queens are left out.
      const moved = [...from].filter(([to, origin]) => to !== played.at(-1)!.to && c.get(to as Square)?.type === new Chess(start).get(origin as Square)?.type)
      const pick = choose(moved, random)
      if (!pick) return null
      const piece = c.get(pick[0] as Square)!
      return { ...base, prompt: `Where is the ${NAMES[piece.type]} from ${pick[1]} now? Click the square.`, answer: { kind: 'square', square: pick[0] }, after: after(`It went from ${pick[1]} to ${pick[0]}.`) }
    },
    () => {
      const square = choose([...new Set(played.flatMap((m) => [m.from, m.to]))], random)!
      const label = (x: { color: Color; type: PieceSymbol } | undefined) => (x ? `A ${SIDE[x.color].toLowerCase()} ${NAMES[x.type]}` : 'Nothing')
      const right = label(c.get(square))
      const near = [label(new Chess(start).get(square)), ...played.map((m) => label({ color: m.color, type: m.piece })), 'Nothing', 'A white pawn', 'A black pawn', 'A white knight']
      const options = [right, ...[...new Set(near)].filter((x) => x !== right)].slice(0, 3).sort()
      return { ...base, prompt: `What is on ${square} now?`, answer: { kind: 'choice', options, right: options.indexOf(right) }, after: after(`${right} is on ${square}.`) }
    },
    () => {
      const by = choose<Color>(['w', 'b'], random)!
      if (pinned(end, by)) return null
      const want = random() < 0.5
      const squares = [...new Set([...played.map((m) => m.to), ...pieces(c, other(by)).map((x) => x.square)])].filter((s) => c.get(s)?.color !== by)
      const square = choose(squares.filter((s) => !!c.attackers(s, by).length === want), random)
      if (!square) return null
      const from = c.attackers(square, by)
      return { ...base, prompt: `Does ${SIDE[by]} attack ${square} now?`, answer: { kind: 'choice', options: ['Yes', 'No'], right: want ? 0 : 1 }, after: after(want ? `${SIDE[by]} attacks ${square}.` : `Nothing of ${SIDE[by]}'s attacks ${square}.`, from.map((f) => ({ from: f, to: square }))) }
    },
    () => {
      const all = c.moves({ verbose: true })
      const mates = all.filter((m) => m.san.endsWith('#'))
      if (mates.length !== 1) return null
      const rest = all.filter((m) => !m.san.endsWith('#'))
      // Checks make good wrong answers.
      const wrong = [...rest.filter((m) => m.san.endsWith('+')), ...rest.filter((m) => m.captured && !m.san.endsWith('+')), ...rest].filter((m, i, l) => l.indexOf(m) === i).slice(0, 2)
      if (wrong.length < 2) return null
      const bare = (m: Move) => m.san.replace(/[+#]$/, '')
      const options = [mates[0], ...wrong].map(bare).sort()
      return { ...base, prompt: `${SIDE[c.turn()]} is to move. Which move is checkmate now?`, answer: { kind: 'choice', options, right: options.indexOf(bare(mates[0])) }, after: after(`${mates[0].san} is checkmate.`, [{ from: mates[0].from, to: mates[0].to }]) }
    }
  ]
  const first = Math.floor(random() * makers.length)
  for (let i = 0; i < makers.length; i++) { const q = makers[(first + i) % makers.length](); if (q) return q }
  return null
}

/** Whether a puzzle is tagged as a discovered attack. */
export const isDiscovery = (p: { themes?: string[] }): boolean => !!p.themes?.some((t) => t === 'discoveredAttack' || t === 'discoveredCheck')
/** A question from the puzzles nearest to a rating. */
export function drillQuestion(kind: DrillKind, puzzles: Array<Source & { rating: number; themes?: string[] }>, rating: number, length: number, random: () => number = Math.random): DrillQuestion {
  // Discovered attacks are rare, so half of the questions look for one where it is likely.
  const discovery = kind === 'pins' && random() < 0.5
  const fits = (p: { moves: string[]; themes?: string[] }) => (kind === 'visualize' ? p.moves.length >= length : !discovery || isDiscovery(p))
  const pool = puzzles.filter(fits).sort((a, b) => Math.abs(a.rating - rating) - Math.abs(b.rating - rating)).slice(0, 400)
  for (let i = 0; i < 200 && pool.length; i++) {
    const p = pool[Math.floor(random() * pool.length)]
    const q = kind === 'threats' ? threatQuestion(p, random) : kind === 'pins' ? pinQuestion(p, discovery, random) : visualizeQuestion(p, length, random)
    if (q) return q
  }
  throw new Error('There are no positions for this drill.')
}

/** Moves to follow at each point: two right in a row make it longer, and a miss makes it shorter. */
export const SHORTEST = 2
export const LONGEST = 8
export function nextLength(length: number, run: number, ok: boolean): { length: number; run: number } {
  if (!ok) return { length: Math.max(SHORTEST, length - 1), run: 0 }
  return run === 1 ? { length: Math.min(LONGEST, length + 1), run: 0 } : { length, run: run + 1 }
}

const HOPS = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]]
export function knightHops(square: string): string[] {
  const x = square.charCodeAt(0) - 97, y = Number(square[1])
  return HOPS.map(([dx, dy]) => [x + dx, y + dy]).filter(([a, b]) => a >= 0 && a < 8 && b >= 1 && b <= 8).map(([a, b]) => 'abcdefgh'[a] + b)
}
/** One of the shortest ways, without the square it starts on. Empty when there is none. */
export function shortest(from: string, to: string, reach: (at: string) => string[]): string[] {
  const came = new Map<string, string>([[from, '']])
  for (const at of came.keys()) {
    if (at === to) break
    for (const next of reach(at)) if (!came.has(next)) came.set(next, at)
  }
  if (!came.has(to)) return []
  const route: string[] = []
  for (let at = to; at !== from; at = came.get(at)!) route.unshift(at)
  return route
}
/** For a knight on an empty board. */
export const knightRoute = (from: string, to: string): string[] => shortest(from, to, knightHops)
const anySquare = (random: () => number) => 'abcdefgh'[Math.floor(random() * 8)] + (1 + Math.floor(random() * 8))

export interface RouteTask { from: string; to: string; moves: number; /** Pawns in the way, which cannot be taken. */ pawns: string[] }
/** Two squares that a knight needs two to four moves between. */
export function knightTask(random: () => number = Math.random): RouteTask {
  const square = () => anySquare(random)
  for (;;) {
    const from = square(), to = square()
    const moves = from === to ? 0 : knightRoute(from, to).length
    if (moves >= 2 && moves <= 4) return { from, to, moves, pawns: [] }
  }
}

const DIAGONALS = [[1, 1], [1, -1], [-1, 1], [-1, -1]], STRAIGHT = [[1, 0], [-1, 0], [0, 1], [0, -1]]
/** Squares along these lines, up to and including the first piece. */
function along(from: string, lines: number[][], taken: (square: string) => boolean, far = 7): string[] {
  const x = from.charCodeAt(0) - 97, y = Number(from[1]), out: string[] = []
  for (const [dx, dy] of lines) for (let i = 1; i <= far; i++) {
    const [a, b] = [x + dx * i, y + dy * i]
    if (a < 0 || a > 7 || b < 1 || b > 8) break
    const s = 'abcdefgh'[a] + b
    out.push(s)
    if (taken(s)) break
  }
  return out
}
/** Every square a piece attacks, with those of pieces it could take or protects. */
export function attackedBy(pieces: Pieces, from: string): string[] {
  const [color, type] = pieces[from], taken = (s: string) => s in pieces
  switch (type) {
    case 'N': return knightHops(from)
    case 'P': return along(from, [[1, color === 'w' ? 1 : -1], [-1, color === 'w' ? 1 : -1]], taken, 1)
    case 'K': return along(from, [...DIAGONALS, ...STRAIGHT], taken, 1)
    default: return along(from, [...(type !== 'R' ? DIAGONALS : []), ...(type !== 'B' ? STRAIGHT : [])], taken)
  }
}

export const bishopHops = (pawns: string[]) => (at: string): string[] => along(at, DIAGONALS, (s) => pawns.includes(s)).filter((s) => !pawns.includes(s))
/** A bishop that needs two to four moves, because its own pawns are in the way. */
export function bishopTask(random: () => number = Math.random): RouteTask {
  const want = 2 + Math.floor(random() * 3)
  for (let i = 0; ; i++) {
    const from = anySquare(random)
    const pawns = [...new Set(Array.from({ length: 8 }, () => anySquare(random)))].filter((s) => s !== from && s[1] !== '1' && s[1] !== '8')
    const to = anySquare(random), moves = from === to || pawns.includes(to) ? 0 : shortest(from, to, bishopHops(pawns)).length
    // Four moves are rare, so after some tries any route will do.
    if (moves === want || (i > 400 && moves >= 2 && moves <= 4)) return { from, to, moves, pawns }
  }
}

/** How the attacked squares get harder: more pieces, and then pieces that are only named. */
export const ATTACK_LEVELS = [{ others: 1, hidden: false }, { others: 3, hidden: false }, { others: 5, hidden: false }, { others: 0, hidden: true }, { others: 1, hidden: true }, { others: 2, hidden: true }, { others: 3, hidden: true }]
export interface AttackQuestion { pieces: Pieces; from: string; squares: string[]; hidden: boolean }
/** More clicks than this would be tedious. */
const MOST_SQUARES = 14
export function attackQuestion(level: number, random: () => number = Math.random): AttackQuestion {
  const { others, hidden } = ATTACK_LEVELS[Math.min(level, ATTACK_LEVELS.length - 1)]
  const put = (pieces: Pieces, square: string, type: string) => { if (!pieces[square] && !(type === 'P' && /[18]/.test(square))) pieces[square] = (random() < 0.5 ? 'w' : 'b') + type }
  for (;;) {
    const from = anySquare(random), pieces: Pieces = {}
    put(pieces, from, choose([...'BBRRNNQPK'], random)!)
    if (!pieces[from]) continue
    // Most of the others stand on its lines, where they matter.
    for (let i = 0; i < 30 && Object.keys(pieces).length <= others; i++) put(pieces, random() < 0.75 ? choose(attackedBy(pieces, from), random)! : anySquare(random), choose([...'PPPNBR'], random)!)
    const squares = attackedBy(pieces, from)
    if (Object.keys(pieces).length === others + 1 && squares.length && squares.length <= MOST_SQUARES) return { pieces, from, squares, hidden }
  }
}

/** Fewest and most pieces to remember. */
export const FEWEST_PIECES = 3
export const MOST_PIECES = 20
/** Seconds to look at a position before it is hidden. */
export const lookFor = (pieces: number) => 4 + 2 * pieces
export interface Rebuilt { right: number; /** Squares where the right piece is missing. */ missing: string[]; /** Squares that should be empty. */ extra: string[] }
export function compareBoards(want: Pieces, got: Pieces): Rebuilt {
  const missing = Object.keys(want).filter((s) => want[s] !== got[s])
  return { right: Object.keys(want).length - missing.length, missing, extra: Object.keys(got).filter((s) => !want[s]) }
}
/** One more piece after a perfect board, one fewer when more than a third was wrong. */
export function nextPieces(pieces: number, r: Rebuilt): number {
  const wrong = r.missing.length + r.extra.length
  return Math.min(MOST_PIECES, Math.max(FEWEST_PIECES, pieces + (wrong === 0 ? 1 : wrong > pieces / 3 ? -1 : 0)))
}
export const pieceName = (piece: string): string => `${SIDE[piece[0] as Color].toLowerCase()} ${NAMES[piece[1].toLowerCase() as PieceSymbol]}`
