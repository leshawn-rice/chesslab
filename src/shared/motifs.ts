// Names the tactical idea in a line of moves. Works from positions alone, so reviews, practice and the coach can share it.
// A name is only given when the line itself shows the idea at work. scripts/check-motifs.mjs measures how often that is right.
import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js'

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

const VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 }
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
  return !c.attackers(square, p.color).length || by.some((s) => VALUE[c.get(s)!.type] < VALUE[p.type])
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

/** Whether a move mates, promotes, or wins a piece for less than it is worth. */
const gains = ({ move, before, after }: Step) => after.isCheckmate() || !!move.promotion ||
  (!!move.captured && VALUE[move.captured] >= 3 && (VALUE[move.captured] > VALUE[move.piece] || !before.attackers(move.to, other(move.color)).length))
interface Step { move: Move; before: Chess; after: Chess }

/**
 * The ideas in a line that starts with the side that profits from it. `last` is the move before the line, when there was one:
 * without it, a plain recapture can look like a piece left hanging. In-between moves and removed defenders are not named, because
 * telling them from ordinary exchanges went wrong more often than not.
 */
export function motifsOf(fen: string, line: string[], last?: { to: string; captured: boolean }): Motif[] {
  const steps: Step[] = []
  let c = new Chess(fen)
  for (const uci of line) {
    const before = c
    c = new Chess(before.fen())
    let move: Move
    try { move = c.move(uci) } catch { break }
    steps.push({ move, before, after: c })
  }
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

  // A piece that could simply be taken.
  const first = steps[0].move
  if (first.captured && first.captured !== 'p' && !(last?.captured && last.to === first.to) && !steps[0].before.attackers(first.to, them).length && !steps[0].before.isCheck()) found.add('hanging')

  mine.forEach(({ move, after }, i) => {
    const reply = replies[i]
    const next = mine[i + 1]
    // Attacked at once: worth more than the attacker, or not protected.
    if (move.piece !== 'k' && next && !loose(after, move.to)) {
      const type = after.get(move.to)!.type
      const targets = pieces(after, them).filter((p) => p.type !== 'p' && attacks(after, move.to, p.square, me) && (VALUE[p.type] > VALUE[type] || (!after.attackers(p.square, them).length && p.type !== 'k')))
      if (targets.length > 1 && next.move.from === move.to && targets.some((t) => t.square === next.move.to)) found.add('fork')
    }
    if (!reply || !next) return
    // The piece that left the way let another one through.
    if (next.move.from !== move.to && next.move.captured && VALUE[next.move.captured] > 1) {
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
      if (way?.includes(reply.move.from) && VALUE[front] >= VALUE[next.move.captured] && (VALUE[next.move.captured] > VALUE[next.move.piece] || !next.before.attackers(next.move.to, them).length) && attacks(after, move.to, reply.move.from, me)) found.add('skewer')
    }
    // A protector had to leave.
    if (reply.move.piece !== 'k' || reply.move.captured) {
      const was = reply.move.from, target = next.move.to
      const guarded = attacks(after, was, target, them)
      const still = next.before.attackers(target, them).includes(reply.move.to)
      const forced = after.isCheck() || reply.move.to === move.to
      if (guarded && !still && forced && target !== reply.move.to && reply.move.from !== target && gains(next) && !(move.captured && VALUE[move.captured] >= VALUE[move.piece])) found.add('deflection')
    }
    // A piece with nowhere to go.
    if (next.move.captured && VALUE[next.move.captured] >= 3 && !after.isCheck()) {
      const target = reply.move.to === next.move.to ? reply.move.from : next.move.to
      const p = after.get(target)
      if (p && p.color === them && VALUE[p.type] >= 3 && loose(after, target) && !pinnedBy(after, target)) {
        const out = after.moves({ square: target, verbose: true })
        if (out.every((m) => (!m.captured || VALUE[m.captured] < VALUE[p.type]) && loose(new Chess(m.after), m.to))) found.add('trapped')
      }
    }
  })

  // A pinned piece could not take back, or could not leave.
  mine.forEach(({ move, after }, i) => {
    for (const p of pieces(after, them)) {
      const by = pinnedBy(after, p.square)
      if (!by) continue
      const line = between(after.findPiece({ type: 'k', color: them })[0], by)!
      if (p.square !== move.to && attacks(after, p.square, move.to, them) && !line.includes(move.to) && move.to !== by && (move.captured || after.isCheck()) && !after.moves({ verbose: true }).some((m) => m.to === move.to)) found.add('pin')
      const next = mine[i + 1]
      if (next && next.move.to === p.square && next.move.captured === p.type && p.type !== 'p' && (next.move.from !== by || VALUE[p.type] > VALUE[next.move.piece]) && attacks(after, next.move.from, p.square, me)) found.add('pin')
    }
  })
  return [...found]
}
