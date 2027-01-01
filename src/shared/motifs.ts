// Names the tactical idea in a line of moves, from the positions alone.
// A name is only given when the line shows the idea. scripts/check-motifs.mjs measures how often that is right.
import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js'
import { WORTH_IN_ATTACK } from './worth'

export const MOTIFS = {
  fork: { label: 'Forks', theme: 'fork' },
  pin: { label: 'Pins', theme: 'pin' },
  skewer: { label: 'Skewers', theme: 'skewer' },
  discovered: { label: 'Discovered attacks', theme: 'discoveredAttack' },
  deflection: { label: 'Overloaded and deflected defenders', theme: 'deflection' },
  hanging: { label: 'Pieces left hanging', theme: 'hangingPiece' },
  trapped: { label: 'Trapped pieces', theme: 'trappedPiece' },
  backRank: { label: 'Back-rank checkmates', theme: 'backRankMate' },
  smothered: { label: 'Smothered checkmates', theme: 'smotheredMate' }
} as const
export type Motif = keyof typeof MOTIFS

const other = (c: Color): Color => (c === 'w' ? 'b' : 'w')
const file = (s: string) => s.charCodeAt(0) - 97
const rank = (s: string) => Number(s[1]) - 1
const name = (f: number, r: number) => ('abcdefgh'[f] + (r + 1)) as Square

/** The squares strictly between two squares on one line, or null when they share no line. */
function between(a: string, b: string): Square[] | null {
  const df = file(b) - file(a), dr = rank(b) - rank(a)
  if ((df && dr && Math.abs(df) !== Math.abs(dr)) || (!df && !dr)) return null
  const n = Math.max(Math.abs(df), Math.abs(dr))
  return Array.from({ length: n - 1 }, (_, i) => name(file(a) + Math.sign(df) * (i + 1), rank(a) + Math.sign(dr) * (i + 1)))
}
const slides = (t: PieceSymbol, a: string, b: string) => {
  const straight = file(a) === file(b) || rank(a) === rank(b)
  return t === 'q' || (t === 'r' && straight) || (t === 'b' && !straight)
}
const pieces = (c: Chess, color: Color) => c.board().flat().flatMap((p) => (p && p.color === color ? [p] : []))
const attacks = (c: Chess, from: Square, to: Square, color: Color) => c.attackers(to, color).includes(from)
/** Whether a piece can be taken there at a profit, on the first exchanges alone. */
function loose(c: Chess, square: Square): boolean {
  const p = c.get(square)!
  const by = c.attackers(square, other(p.color))
  if (!by.length) return false
  return !c.attackers(square, p.color).length || by.some((s) => WORTH_IN_ATTACK[c.get(s)!.type] < WORTH_IN_ATTACK[p.type])
}
/** The square of the piece that pins this one to its king, or null. */
export function pinnedBy(c: Chess, square: Square): Square | null {
  const p = c.get(square)
  if (!p || p.type === 'k') return null
  const king = c.findPiece({ type: 'k', color: p.color })[0]
  const inside = king && between(king, square)
  if (!inside || inside.some((s) => c.get(s))) return null
  const [df, dr] = [Math.sign(file(square) - file(king)), Math.sign(rank(square) - rank(king))]
  for (let f = file(square) + df, r = rank(square) + dr; f >= 0 && f < 8 && r >= 0 && r < 8; f += df, r += dr) {
    const q = c.get(name(f, r))
    if (q) return q.color !== p.color && slides(q.type, name(f, r), king) && q.type !== 'n' && q.type !== 'p' && q.type !== 'k' ? name(f, r) : null
  }
  return null
}

interface Step { move: Move; before: Chess; after: Chess }

function stepsOf(fen: string, line: string[]): Step[] {
  const steps: Step[] = []
  let c = new Chess(fen)
  for (const uci of line) {
    const before = c
    c = new Chess(before.fen())
    let move: Move
    try { move = c.move(uci) } catch { break }
    steps.push({ move, before, after: c })
  }
  return steps
}

/** What the side that starts has won by the end of these moves. */
const material = (steps: Step[]) => steps.reduce((sum, { move }, i) => sum + (i % 2 ? -1 : 1) * ((move.captured ? WORTH_IN_ATTACK[move.captured] : 0) + (move.promotion ? WORTH_IN_ATTACK[move.promotion] - 1 : 0)), 0)

/** What `color` wins by taking on a square, when both sides take there with their cheapest piece for as long as it pays. */
function exchange(c: Chess, to: Square, color: Color): number {
  const target = c.get(to)
  // A piece pinned to its king can only take along the line of the pin.
  const free = (s: Square) => { const by = pinnedBy(c, s); return !by || by === to || !!between(c.findPiece({ type: 'k', color })[0], by)?.includes(to) }
  const from = c.attackers(to, color).filter(free).sort((a, b) => WORTH_IN_ATTACK[c.get(a)!.type] - WORTH_IN_ATTACK[c.get(b)!.type])[0]
  if (!target || !from) return 0
  const piece = c.get(from)!
  c.remove(from); c.remove(to); c.put(piece, to)
  const won = WORTH_IN_ATTACK[target.type] - exchange(c, to, other(color))
  c.remove(to); c.put(target, to); c.put(piece, from)
  return Math.max(0, won)
}
/** What a move wins on its square after the exchanges there, or 100 for checkmate, if it were played in this position. */
function worth(c: Chess, move: Move): number {
  const them = other(move.color), taken = c.get(move.to)
  if (c.get(move.from)?.type !== move.piece || taken?.color === move.color) return 0
  const way = move.piece === 'n' ? [] : between(move.from, move.to)
  if (!way || way.some((s) => c.get(s))) return 0
  const board = new Chess(c.fen())
  board.remove(move.from); board.remove(move.to)
  board.put({ type: move.promotion ?? move.piece, color: move.color }, move.to)
  const fen = board.fen().split(' ')
  // A check that was there before the move would make it look like checkmate.
  const checked = c.attackers(c.findPiece({ type: 'k', color: them })[0], move.color).length > 0
  fen[1] = them; fen[2] = '-'; fen[3] = '-'
  if (!checked) try { if (new Chess(fen.join(' ')).isCheckmate()) return 100 } catch { return 0 }
  return (taken ? WORTH_IN_ATTACK[taken.type] : 0) + (move.promotion ? WORTH_IN_ATTACK[move.promotion] - 1 : 0) - exchange(board, move.to, them)
}
/**
 * Whether the reply took a defender away from a square it was needed for: lured by a capture, needed against a check, or driven off. The
 * move that profits must win at least two points more than it would with the defender still there, and more than luring it cost.
 */
function leftItsPost({ move, after }: Step, reply: Step, next: Step): boolean {
  const them = other(move.color), was = reply.move.from, target = next.move.to
  if (target === was || target === reply.move.to || !attacks(after, was, target, them) || next.before.attackers(target, them).includes(reply.move.to)) return false
  const lured = reply.move.to === move.to
  // One piece that attacks the defender and what it protects is a double attack.
  const driven = !after.isCheck() && next.move.from !== move.to && attacks(after, move.to, was, move.color) && loose(after, was)
  // A king that steps out of check is a double attack, not a defender with two jobs.
  if (!lured && !driven && (!after.isCheck() || reply.move.piece === 'k')) return false
  const cost = (lured ? WORTH_IN_ATTACK[move.piece] : 0) - (move.captured ? WORTH_IN_ATTACK[move.captured] : 0)
  // The first move already won something by itself.
  if (cost < 0) return false
  const now = worth(next.before, next.move)
  if (now < 2 || now <= cost) return false
  // The same position with the defender back at home.
  const home = new Chess(next.before.fen()), piece = home.remove(reply.move.to)!
  home.put(piece, was)
  return now - worth(home, next.move) >= 2
}

/** The first defender in a line that had to leave its post: where it stood, where it went, and how many moves of the line come before the one that profits. */
function defenderOf(steps: Step[]): { was: Square; now: Square; at: number } | null {
  // Once the line has won something, what follows is not the idea.
  for (let i = 0; i + 2 < steps.length && material(steps.slice(0, i)) < 2; i += 2) if (leftItsPost(steps[i], steps[i + 1], steps[i + 2])) return { was: steps[i + 1].move.from, now: steps[i + 1].move.to, at: i + 2 }
  return null
}
export const defenderIn = (fen: string, line: string[]) => defenderOf(stepsOf(fen, line))

/**
 * The ideas in a line that starts with the side that profits from it. `last` is the move before the line, when there was one:
 * without it, a plain recapture can look like a piece left hanging. In-between moves and removed defenders are not named, because
 * telling them from ordinary exchanges went wrong more often than not.
 */
export function motifsOf(fen: string, line: string[], last?: { to: string; captured: boolean }): Motif[] {
  const steps = stepsOf(fen, line)
  if (!steps.length) return []
  const me = steps[0].move.color
  const them = other(me)
  const mine = steps.filter((_, i) => i % 2 === 0)
  const replies = steps.filter((_, i) => i % 2 === 1)
  const found = new Set<Motif>()
  const end = steps.at(-1)!
  const mate = end.move.color === me && end.after.isCheckmate()

  if (mate) {
    const king = end.after.findPiece({ type: 'k', color: them })[0]
    const home = them === 'w' ? 0 : 7
    const checkers = end.after.attackers(king, me)
    const around = [-1, 0, 1].flatMap((df) => [-1, 0, 1].map((dr) => [file(king) + df, rank(king) + dr])).filter(([f, r]) => (f !== file(king) || r !== rank(king)) && f >= 0 && f < 8 && r >= 0 && r < 8).map(([f, r]) => name(f, r))
    if (checkers.length === 1 && end.after.get(checkers[0])!.type === 'n' && around.every((s) => end.after.get(s)?.color === them)) found.add('smothered')
    const ahead = around.filter((s) => rank(s) === (them === 'w' ? 1 : 6))
    if (rank(king) === home && checkers.some((s) => rank(s) === home && 'rq'.includes(end.after.get(s)!.type)) && ahead.every((s) => end.after.get(s)?.color === them)) found.add('backRank')
  }

  const first = steps[0].move
  if (first.captured && first.captured !== 'p' && !(last?.captured && last.to === first.to) && !steps[0].before.attackers(first.to, them).length && !steps[0].before.isCheck()) found.add('hanging')

  mine.forEach(({ move, after }, i) => {
    const reply = replies[i]
    const next = mine[i + 1]
    // Attacked at once: worth more than the attacker, or not protected.
    if (move.piece !== 'k' && next && !loose(after, move.to)) {
      const type = after.get(move.to)!.type
      const targets = pieces(after, them).filter((p) => p.type !== 'p' && attacks(after, move.to, p.square, me) && (WORTH_IN_ATTACK[p.type] > WORTH_IN_ATTACK[type] || (!after.attackers(p.square, them).length && p.type !== 'k')))
      if (targets.length > 1 && next.move.from === move.to && targets.some((t) => t.square === next.move.to)) found.add('fork')
    }
    if (!reply || !next) return
    // The piece that left the way let another one through.
    if (next.move.from !== move.to && next.move.captured && WORTH_IN_ATTACK[next.move.captured] > 1) {
      const way = between(next.move.from, next.move.to)
      if (way?.includes(move.from) && slides(next.move.piece, next.move.from, next.move.to) && reply.move.to !== next.move.to) found.add('discovered')
    }
    if (after.isCheck()) {
      const king = after.findPiece({ type: 'k', color: them })[0]
      if (after.attackers(king, me).some((s) => s !== move.to) && move.flags.indexOf('k') < 0 && move.flags.indexOf('q') < 0) found.add('discovered')
    }
    // What stood in front had to move, and what stood behind it is taken.
    if (next.move.captured && next.move.from === move.to && 'rbq'.includes(next.move.piece) && reply.move.to !== next.move.to) {
      const way = between(next.move.from, next.move.to)
      const front = reply.move.piece
      if (way?.includes(reply.move.from) && WORTH_IN_ATTACK[front] >= WORTH_IN_ATTACK[next.move.captured] && (WORTH_IN_ATTACK[next.move.captured] > WORTH_IN_ATTACK[next.move.piece] || !next.before.attackers(next.move.to, them).length) && attacks(after, move.to, reply.move.from, me)) found.add('skewer')
    }
    // A piece with nowhere to go.
    if (next.move.captured && WORTH_IN_ATTACK[next.move.captured] >= 3 && !after.isCheck()) {
      const target = reply.move.to === next.move.to ? reply.move.from : next.move.to
      const p = after.get(target)
      if (p && p.color === them && WORTH_IN_ATTACK[p.type] >= 3 && loose(after, target) && !pinnedBy(after, target)) {
        const out = after.moves({ square: target, verbose: true })
        if (out.every((m) => (!m.captured || WORTH_IN_ATTACK[m.captured] < WORTH_IN_ATTACK[p.type]) && loose(new Chess(m.after), m.to))) found.add('trapped')
      }
    }
  })

  if (defenderOf(steps)) found.add('deflection')

  // A pinned piece could not take back, or could not leave.
  mine.forEach(({ move, after }, i) => {
    for (const p of pieces(after, them)) {
      const by = pinnedBy(after, p.square)
      if (!by) continue
      const line = between(after.findPiece({ type: 'k', color: them })[0], by)!
      if (p.square !== move.to && attacks(after, p.square, move.to, them) && !line.includes(move.to) && move.to !== by && (move.captured || after.isCheck()) && !after.moves({ verbose: true }).some((m) => m.to === move.to)) found.add('pin')
      const next = mine[i + 1]
      if (next && next.move.to === p.square && next.move.captured === p.type && p.type !== 'p' && (next.move.from !== by || WORTH_IN_ATTACK[p.type] > WORTH_IN_ATTACK[next.move.piece]) && attacks(after, next.move.from, p.square, me)) found.add('pin')
    }
  })
  return [...found]
}
