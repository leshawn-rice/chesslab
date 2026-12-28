// Explains what happened over several moves: a stretch in which one side slowly got the better game without a big mistake by the
// other. Each thing said about it can be seen on the board and lasted to the end of the stretch. When nothing of that kind
// changed, the stretch is left out, because then there is no honest story to tell.
import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js'
import { NAMES } from './bots'
import { capital, list, nameFor, other, standing, type Company } from './facts'
import { winChance, type Evaluation, type ReviewedMove } from './review'
import { Structure } from './structure'

/** From the position before move `from` to the position after move `to - 1`, in half moves. */
export interface Stretch { from: number; to: number; side: Color; facts: Fact[] }
const itsOwn = (has: string) => (has === 'your' ? 'yours' : has === 'my' ? 'mine' : has)
type Kind = 'material' | 'passed' | 'king' | 'file' | 'outpost' | 'weak' | 'development' | 'mobility' | 'pair' | 'activeKing'
interface Fact { kind: Kind; /** The half move that brought it about. */ ply: number; say: (v: Company) => string; /** Material that was won at different moments, which is a slow story by itself. */ slow?: boolean }

/** Winning chances that one side must gain, in percent, for a stretch to be worth a story. */
const GAIN = 16
const SHORTEST = 10
const LONGEST = 40
/** From here on, the text calls it slow. */
const SLOW = 16
/** More than this lost again on the way, and it was a back and forth, not a slow change. */
const DIP = 12
/** Someone who already stood this well was only finishing the job. */
const AHEAD = 62
/** Someone who still stands worse than this at the end did not turn the game. */
const HOPE = 40
/** One move that did more than this part of it was the story by itself. */
const ONE = 0.45
/** A reason has to be there before this part of the gain is still to come. */
const LEFT = 1 / 3
/** Half moves that a thing has to last before it counts. */
const LASTS = 6
const WORTH: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }
const HOME: Record<Color, Square[]> = { w: ['b1', 'c1', 'f1', 'g1'], b: ['b8', 'c8', 'f8', 'g8'] }
const FILES = [...'abcdefgh']
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR'

/** What can be seen in one position. */
class View extends Structure {
  private readonly men: { type: PieceSymbol; color: Color; square: Square; f: number; r: number }[]
  constructor(readonly fen: string, /** Squares that a piece has moved from or to. */ private readonly left: Set<string>) {
    super(fen)
    this.men = this.game.board().flat().flatMap((p) => (p ? [{ ...p, f: FILES.indexOf(p.square[0]), r: Number(p.square[1]) - 1 }] : []))
  }
  on(c: Color, types: string) { return this.men.filter((p) => p.color === c && types.includes(p.type)) }
  up(c: Color, r: number) { return c === 'w' ? r : 7 - r }
  points(c: Color) { return this.on(c, 'pnbrq').reduce((n, p) => n + WORTH[p.type], 0) }
  king(c: Color) { return this.on(c, 'k')[0] }
  /** Knights and bishops that have not left their first square. */
  asleep(c: Color) { return this.on(c, 'nb').filter((p) => HOME[c].includes(p.square) && !this.left.has(p.square)).length }
  /** Pawns that stand right in front of a king on its first two rows, away from the center. */
  cover(c: Color) { const k = this.king(c); return this.on(c, 'p').filter((p) => Math.abs(p.f - k.f) <= 1 && this.up(c, p.r) - this.up(c, k.r) >= 1 && this.up(c, p.r) - this.up(c, k.r) <= 2).length }
  /** Moves of the knights, bishops, rooks and queens. Null in check, when the count says nothing. */
  moves(c: Color): number | null {
    const [board, turn, castle, , half, n] = this.fen.split(' ')
    if (this.game.isCheck()) return null
    try { return new Chess(turn === c ? this.fen : [board, c, castle, '-', half, n].join(' ')).moves({ verbose: true }).filter((m) => 'nbrq'.includes(m.piece)).length } catch { return null }
  }
}

/** The positions of a game, looked at only when needed. */
class Views {
  private readonly seen = new Map<number, View>()
  constructor(private readonly fens: string[], private readonly moves: ReviewedMove[]) {}
  /** Whether the game began in the usual way, so that a piece on its first square may never have moved. */
  get usual() { return this.fens[0].startsWith(START) }
  get last() { return this.fens.length - 1 }
  at(i: number): View { const k = Math.max(0, Math.min(i, this.last)); let v = this.seen.get(k); if (!v) this.seen.set(k, v = new View(this.fens[k], new Set(this.moves.slice(0, k).flatMap((m) => [m.uci.slice(0, 2), m.uci.slice(2, 4)])))); return v }
}

/** Holds in the last position of a stretch, and since when without a break. Null when it already held at the start, or did not last. */
function since(views: Views, from: number, to: number, test: (v: View, i: number) => boolean): number | null {
  if (!test(views.at(to), to) || test(views.at(from), from)) return null
  let i = to, end = to
  while (i > from && test(views.at(i - 1), i - 1)) i--
  // It may go on after the stretch.
  while (end - i < LASTS && end < views.last && test(views.at(end + 1), end + 1)) end++
  return end - i >= LASTS ? i - 1 : null
}

const COUNT = ['no', 'a', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight']
const pieces = (n: number, t: PieceSymbol) => `${COUNT[n] ?? n} ${NAMES[t]}${n > 1 ? 's' : ''}`
/** What a capture takes, in points. */
const worth = (m: ReviewedMove) => WORTH[new Chess(m.fenBefore).get(m.uci.slice(2, 4) as Square)?.type ?? 'p']
/** What changed hands: "a bishop for two pawns". Null when the trades were even. */
function traded(views: Views, moves: ReviewedMove[], from: number, to: number, side: Color, range: boolean): Fact | null {
  const foe = other(side), lead = (i: number) => views.at(i).points(side) - views.at(i).points(foe)
  // Captures are followed until the position is quiet, on both ends.
  const takes = (i: number) => i < moves.length && moves[i].san.includes('x')
  const run = (i: number) => { let k = i; while (takes(k) && k < i + 8) k++; return k }
  // In a story, one quiet move may come between when the side of the story wins something with its next move, as after a fork.
  const quiet = (i: number) => {
    const k = run(i)
    if (range || !takes(k + 1) || mover(moves[k + 1]) !== side || worth(moves[k + 1]) < 3) return k
    const next = run(k + 1)
    return lead(next) > lead(k) ? next : k
  }
  const begin = from > 0 && moves[from - 1].san.includes('x') && moves[from].san.includes('x') ? from - 1 : from, after = quiet(to)
  // A mistake in the middle of the trades belongs to what comes next, and nobody knows how they would have ended without it.
  // Asked about these very moves, the trades before it still count.
  let end = after
  if (moves.slice(to, after).some((m) => m.verdict === 'mistake' || m.verdict === 'blunder')) {
    if (!range) return null
    end = to
    while (end > begin && takes(end)) end--
  }
  if (end <= begin) return null
  const types = ['q', 'r', 'b', 'n', 'p'] as const, count = (i: number, c: Color, t: PieceSymbol) => views.at(i).on(c, t).length
  const net = Object.fromEntries(types.map((t) => [t, count(end, side, t) - count(end, foe, t) - count(begin, side, t) + count(begin, foe, t)])) as Record<(typeof types)[number], number>
  // A pawn that became a queen and lived is told as that.
  const made = moves.slice(begin, end).filter((m) => mover(m) === side && m.san.includes('=')), crowned = Math.min(made.length, Math.max(0, net.q))
  net.q -= crowned
  net.p += crowned
  // A bishop for a knight is an even trade, so only the rest is worth a word.
  const minor = net.b * net.n < 0 ? Math.min(Math.abs(net.b), Math.abs(net.n)) : 0
  if (minor) { const up = Math.sign(net.b); net.b -= up * minor; net.n += up * minor }
  const points = types.reduce((n, t) => n + net[t] * WORTH[t], 0)
  const got = types.filter((t) => net[t] > 0).map((t) => pieces(net[t], t)), gave = types.filter((t) => net[t] < 0).map((t) => pieces(-net[t], t))
  // Several gains at different moments, each of which lasted.
  const levels = Array.from({ length: end - begin + 1 }, (_, i) => Math.min(...Array.from({ length: end - begin - i + 1 }, (__, k) => lead(begin + i + k)))), steps = levels.flatMap((x, i) => (i && x > Math.max(levels[0], lead(begin)) && x > levels[i - 1] ? [begin + i - 1] : []))
  const last = steps.at(-1) ?? to - 1, back = lead(begin) < 0 && lead(end) <= 0 ? ' back' : ''
  const exchange = net.r === 1 && net.b + net.n === -1 && !net.q && !net.p
  const what = !got.length && !gave.length ? '' : exchange ? `won the exchange, a rook for a ${net.b ? 'bishop' : 'knight'}` : !gave.length ? `won${back} ${list(got)}` : !got.length ? `gave up ${list(gave)}` : points > 0 ? `got ${list(got)} for ${list(gave)}` : `gave ${list(gave)} for ${list(got)}`
  if (!what && !crowned) return null
  const parts = [...(crowned ? [`turned a pawn into a queen on move ${numberOf(made[0])}`] : []), ...(what ? [what] : [])]
  return { kind: 'material', ply: last, say: (v) => `${nameFor(side, v).is} ${parts.join(' and ')}`, slow: crowned > 0 || (points >= 2 && steps.length >= 2 && steps.at(-1)! - steps[0] >= LASTS) }
}

function factsOf(views: Views, moves: ReviewedMove[], from: number, to: number, side: Color, chance: (i: number, c: Color) => number, range = false): Fact[] {
  const foe = other(side), a = views.at(from), b = views.at(to), out: Fact[] = []
  const gain = chance(to, side) - chance(from, side)
  // What came after most of the change was not a reason for it.
  const add = (kind: Kind, ply: number, say: Fact['say']) => { if (chance(to, side) - chance(ply, side) >= gain * LEFT) out.push({ kind, ply, say }) }
  const when = (ply: number) => `from move ${Number(moves[ply].fenBefore.split(' ')[5])} on`
  const lead = (v: View) => v.points(side) - v.points(foe)

  const swap = traded(views, moves, from, to, side, range)
  if (swap) out.push(swap)

  // A passed pawn, new or further up the board.
  const runners = (v: View) => v.on(side, 'p').filter((p) => v.passed(p.square) && v.up(side, p.r) >= 3).sort((x, y) => v.up(side, y.r) - v.up(side, x.r))
  const top = runners(b)[0]
  if (top) {
    const start = since(views, from, to, (v) => v.on(side, 'p').some((p) => p.f === top.f && v.passed(p.square) && v.up(side, p.r) >= 3))
    const old = a.on(side, 'p').find((p) => p.f === top.f && a.passed(p.square))
    if (start !== null && !old) add('passed', start, (v) => {
      const born = views.at(start + 1).on(side, 'p').find((p) => p.f === top.f && views.at(start + 1).passed(p.square))!.square, stood = views.at(start).on(side, 'p').some((p) => p.square === born)
      const later = born === top.square ? '' : `, and it went on to ${top.square}`
      return stood ? `${nameFor(side, v).has} pawn on ${born} became a passed pawn on move ${numberOf(moves[start])}${later}` : `${nameFor(side, v).is} got a passed pawn on ${born}${later}`
    })
    else if (old && b.up(side, top.r) - a.up(side, old.r) >= 2) add('passed', moves.findIndex((m, i) => i >= from && m.uci.startsWith(old.square)), (v) => `${nameFor(side, v).has} passed pawn went from ${old.square} to ${top.square}`)
  }

  // One step from a queen is always worth a word, however late it got there.
  if (top && b.up(side, top.r) === 6 && !out.some((f) => f.kind === 'passed') && !(a.on(side, 'p').some((p) => p.square === top.square))) out.push({ kind: 'passed', ply: to - 1, say: (v) => `${nameFor(side, v).has} pawn got to ${top.square}, one step from becoming a queen` })

  const queens = (v: View) => v.on(side, 'q').length > 0
  const [ka, kb] = [a.king(foe), b.king(foe)]
  if (queens(b) && b.points(side) >= 15) {
    const bare = since(views, from, to, (v) => v.cover(foe) <= 1 && v.king(foe).square === kb.square)
    if (bare !== null && ka.square === kb.square && a.cover(foe) - b.cover(foe) >= 1 && kb.f !== 3 && kb.f !== 4 && b.up(foe, kb.r) <= 1) add('king', bare, (v) => `${nameFor(foe, v).has} king lost ${b.cover(foe) ? 'most of' : ''} its pawn cover`.replace('  ', ' '))
    const stuck = to < 20 ? null : since(views, from, to, (v) => { const k = v.king(foe), mine = v.king(side); return (k.f === 3 || k.f === 4) && v.up(foe, k.r) <= 1 && (mine.f >= 6 || mine.f <= 2) && !(foe === 'b' ? /[kq]/ : /[KQ]/).test(v.fen.split(' ')[2]) })
    if (stuck !== null) add('king', stuck, (v) => `${nameFor(foe, v).has} king was still in the center, with castling no longer possible`)
  }

  // A rook on an open file that the other side does not contest, or on its seventh row.
  for (const f of FILES) {
    const has = (v: View) => v.open(f) && v.on(side, 'r').some((p) => p.square[0] === f) && !v.on(foe, 'rq').some((p) => p.square[0] === f)
    const at = since(views, from, to, has)
    if (at !== null && b.on(foe, 'rq').length && b.points('w') + b.points('b') >= 24) { add('file', at, (v) => `${nameFor(side, v).has} rook held the open ${f}-file ${when(at)}`); break }
  }
  const seventh = since(views, from, to, (v) => v.on(side, 'r').some((p) => v.up(side, p.r) === 6) && (v.up(foe, v.king(foe).r) === 0 || (v.up(foe, v.king(foe).r) === 1 && v.on(side, 'r').filter((p) => v.up(side, p.r) === 6).length === 2) || v.on(foe, 'p').filter((p) => v.up(foe, p.r) === 1).length >= 2))
  if (seventh !== null) add('file', seventh, (v) => `${nameFor(side, v).has} rook got to the ${side === 'w' ? 'seventh' : 'second'} row`)

  for (const n of b.on(side, 'n')) {
    const at = since(views, from, to, (v) => v.outpost(n.square, side) && v.up(side, n.r) >= 4 && v.up(side, n.r) <= 5 && n.f > 0 && n.f < 7 && v.on(side, 'n').some((p) => p.square === n.square))
    // Taken at once, it had not settled.
    if (at !== null && b.on(foe, 'p').length >= 3 && !moves.slice(to, to + LASTS).some((m) => m.uci.slice(2, 4) === n.square)) { add('outpost', at, (v) => `${nameFor(side, v).has} knight settled on ${n.square}, where no pawn could chase it away`); break }
  }

  // A pawn of the other side that no pawn can protect, on a file where it can be attacked.
  const target = (v: View, sq: Square) => !v.passed(sq) && (v.isolated(sq) || v.backward(sq)) && v.halfOpen(sq[0], side)
  for (const p of b.on(foe, 'p').sort((x, y) => Math.abs(x.f - 3.5) - Math.abs(y.f - 3.5))) {
    const was = a.on(foe, 'p').filter((x) => x.f === p.f)
    if (was.some((x) => target(a, x.square)) || !b.on(side, 'rq').length) continue
    const at = since(views, from, to, (v) => v.on(foe, 'p').some((x) => x.f === p.f && target(v, x.square)))
    if (at !== null) { add('weak', at, (v) => `${nameFor(foe, v).has} ${p.square[0]}-pawn had no pawns that could protect it ${when(at)}`); break }
  }

  const asleep = views.usual && to <= 32 && b.asleep(side) <= 1 ? since(views, from, to, (v) => v.asleep(foe) - v.asleep(side) >= 2) : null
  if (asleep !== null) add('development', asleep, (v) => `${nameFor(side, v).is} had ${b.asleep(side) ? 'nearly all' : 'all'} knights and bishops out, while ${b.asleep(foe)} of ${itsOwn(nameFor(foe, v).has)} were still at home`)

  // How much the pieces can do, over a few moves, so that one check or capture does not decide it.
  const room = (c: Color, i: number) => { const xs = [i - 2, i - 1, i, i + 1].flatMap((k) => (k >= 0 && k <= views.last ? [views.at(k).moves(c)] : [])).filter((x) => x !== null); return xs.length ? xs.reduce((n, x) => n + x, 0) / xs.length : 0 }
  const [mine, theirs, before, beforeTheirs] = [room(side, to), room(foe, to), room(side, from), room(foe, from)]
  const free = Math.abs(lead(b)) <= 2 && theirs >= 1 && mine >= 15 && mine / theirs >= 1.6 && before / Math.max(1, beforeTheirs) < 1.25 ? since(views, from, to, (_, i) => room(side, i) / Math.max(1, room(foe, i)) >= 1.3) : null
  if (free !== null) add('mobility', free, (v) => `${nameFor(side, v).has} pieces became much more active: they had about ${Math.round(mine)} moves to choose from, and ${nameFor(foe, v).has} had ${Math.round(theirs)}`)

  const pair = since(views, from, to, (v) => v.bishopPair(side))
  if (pair !== null && Math.abs(lead(b)) <= 2) add('pair', pair, (v) => `${nameFor(side, v).is} kept both bishops, and ${nameFor(foe, v).is} did not`)

  const middle = (sq: Square) => Math.max(Math.abs(FILES.indexOf(sq[0]) - 3.5), Math.abs(Number(sq[1]) - 4.5))
  if (!b.on('w', 'q').length && !b.on('b', 'q').length && b.points('w') + b.points('b') <= 32) {
    const [sa, sb] = [a.king(side), b.king(side)]
    if (middle(sa.square) - middle(sb.square) >= 1 && middle(sb.square) <= 1.5 && middle(kb.square) - middle(sb.square) >= 1) add('activeKing', moves.findIndex((m, i) => i >= from && mover(m) === side && m.san.startsWith('K')), (v) => `${nameFor(side, v).has} king walked to ${sb.square}, closer to the center than ${nameFor(foe, v).own === 'their' ? 'the other king' : `${nameFor(foe, v).has} king`} on ${kb.square}`)
  }
  const eaten = moves.slice(from, to).filter((m) => mover(m) === side && m.san.startsWith('Kx') && new Chess(m.fenBefore).get(m.uci.slice(2, 4) as Square)?.type === 'p')
  if (eaten.length >= 2 && !out.some((f) => f.kind === 'activeKing')) add('activeKing', eaten[0].ply, (v) => `${nameFor(side, v).has} king took the pawns on ${list(eaten.map((m) => m.uci.slice(2, 4)))}`)
  return out
}

const viewsOf = (moves: ReviewedMove[]) => { const g = new Chess(moves.at(-1)!.fenBefore); g.move(moves.at(-1)!.san); return new Views([...moves.map((m) => m.fenBefore), g.fen()], moves) }
const mover = (m: ReviewedMove) => m.fenBefore.split(' ')[1] as Color
const numberOf = (m: ReviewedMove) => Number(m.fenBefore.split(' ')[5])

/** The stretches of a game that have a story, in the order they were played. */
export function stretchesOf(moves: ReviewedMove[], evals: Evaluation[], first = 0): Stretch[] {
  if (!moves.length) return []
  const views = viewsOf(moves)
  const white = evals.map(winChance), out: Stretch[] = []
  const chance = (i: number, c: Color) => (c === 'w' ? white[i] : 100 - white[i])
  // A mistake ends a stretch: it has its own explanation, and what follows is because of it.
  const breaks = [first - 1, ...moves.filter((m) => m.ply >= first && (m.verdict === 'mistake' || m.verdict === 'blunder')).map((m) => m.ply), moves.length]
  const search = (lo: number, hi: number) => {
    if (hi - lo < SHORTEST) return
    let best: { from: number; to: number; side: Color; gain: number } | null = null
    for (const side of ['w', 'b'] as const) for (let i = lo; i < hi; i++) {
      if (chance(i, side) > AHEAD) continue
      for (let j = i + 1, high = chance(i, side); j <= Math.min(hi, i + LONGEST) && high - chance(j, side) <= DIP; j++) {
        const gain = chance(j, side) - chance(i, side)
        high = Math.max(high, chance(j, side))
        if (j - i >= SHORTEST && gain >= GAIN && gain > (best?.gain ?? 0)) best = { from: i, to: j, side, gain }
      }
    }
    if (!best || chance(best.to, best.side) < HOPE) return
    search(lo, best.from)
    // When one move did most of it, the change was not a slow one.
    const { from, to, side, gain } = best, facts = Math.max(...moves.slice(from, to).filter((m) => mover(m) !== side).map((m) => m.loss)) > gain * ONE ? [] : factsOf(views, moves, from, to, side, chance)
    // Winning material by itself is a tactic. It belongs to a story only when something else came first.
    if (facts.some((f) => f.kind !== 'material' || f.slow)) out.push({ from: best.from, to: best.to, side: best.side, facts })
    search(best.to, hi)
  }
  breaks.slice(1).forEach((end, i) => search(breaks[i] + 1, end))
  return out
}

const past = (e: Evaluation, v: Company) => standing(e, v).replace(/\b(is|am)\b/, 'was').replace(/\bare\b/, 'were').replace(/\bcan force/, 'could force')
const said = (facts: Fact[], v: Company) => facts.slice(0, 3).sort((a, b) => a.ply - b.ply).map((f) => `${capital(f.say(v))}.`)

/** A stretch in a few sentences. */
export function tellStretch(s: Stretch, moves: ReviewedMove[], evals: Evaluation[], v: Company): string {
  const slip = moves.slice(s.from, s.to).filter((m) => mover(m) !== s.side && m.verdict === 'inaccuracy' && m.bestSan).sort((a, b) => b.loss - a.loss)[0]
  const { own, to } = nameFor(s.side, v)
  return [`From move ${numberOf(moves[s.from])} to move ${numberOf(moves[s.to - 1])}, the game ${s.to - s.from >= SLOW ? 'slowly ' : ''}turned ${own === 'your' ? 'your way' : `toward ${to}`}. At first ${past(evals[s.from], v)}, and at the end ${past(evals[s.to], v)}.`,
    ...said(s.facts, v), slip ? `The move that cost ${nameFor(other(s.side), v).to} the most was ${slip.san} on move ${numberOf(slip)}, where ${slip.bestSan} was better.` : 'No single move decided it.'].join(' ')
}

/** What happened between two moves that the person named, by their numbers. */
export function tellRange(a: number, b: number, moves: ReviewedMove[], evals: Evaluation[], v: Company): string {
  const part = moves.filter((m) => numberOf(m) >= Math.min(a, b) && numberOf(m) <= Math.max(a, b))
  if (!part.length) return `This game did not get to move ${Math.min(a, b)}.`
  const from = part[0].ply, to = part.at(-1)!.ply + 1, change = winChance(evals[to]) - winChance(evals[from]), side: Color = change > 0 ? 'w' : 'b'
  const start = `Before move ${numberOf(part[0])}, ${past(evals[from], v)}. After move ${numberOf(part.at(-1)!)}, ${past(evals[to], v)}.`
  const big = part.filter((m) => m.verdict !== 'best' && m.verdict !== 'good').sort((x, y) => y.loss - x.loss).slice(0, 2).sort((x, y) => x.ply - y.ply)
  const facts = Math.abs(change) >= 8 && part.length >= 6 ? factsOf(viewsOf(moves), moves, from, to, side, (i, c) => (c === 'w' ? winChance(evals[i]) : 100 - winChance(evals[i])), true) : []
  const slips = big.map((m) => `${capital(nameFor(mover(m), v).is)} played ${m.san} on move ${numberOf(m)}, which was ${m.verdict === 'inaccuracy' ? 'an inaccuracy' : `a ${m.verdict}`}${m.bestSan ? `; ${m.bestSan} was better` : ''}.`)
  return [start, ...said(facts, v), ...(slips.length ? slips : ['Neither side made a mistake in those moves.'])].join(' ')
}
