// How the opponents in the gauntlet choose a move. Maia says what people of a rating play, and a short search says what those moves are
// worth. A bot is careful about moves that lose something, except where its own failing gets in the way. So its mistakes are ones that
// people make, and one kind of them comes up much more often than the others.
import { Chess } from 'chess.js'
import { Board, chooseMove, liking, moveToUci, positionKey, type HouseLevel, type Move, type Style } from './engine'
import { phaseOf } from './insights'
import { motifsOf, type Motif } from './motifs'
import { winChance } from './review'
import { deepSearch, Halt, type Clock } from './strong'

/** Tactics it does not see coming. lines: along rows, columns and diagonals. mate: a forced checkmate. */
type Blindness = 'hanging' | 'fork' | 'lines' | 'mate'
export const KINDS: Record<Blindness, Motif[]> = { hanging: ['hanging'], fork: ['fork'], lines: ['pin', 'skewer', 'discovered'], mate: ['backRank', 'smothered'] }
/** Situations it handles badly. ahead: with a won game. endgame: once few pieces are left. behind: in a worse position. */
type Mood = 'ahead' | 'endgame' | 'behind'
/** king: it leaves its king in the center. */
export type Failing = Blindness | Mood | 'king'

export interface HumanLevel {
  /** The rating that Maia is asked for, from 600 to 2400. */
  ask: number
  /** How much it avoids a move that costs winning chances. At 0.1, a move that costs 10 points is chosen 2.7 times less often. */
  care: number
  /** The chance it gives the best move of the search when Maia would hardly think of it. */
  sees: number
  depth: number
  /** Positions to look at before it stops looking deeper. */
  nodes: number
  failing: Failing
  /** For tactics: how strongly a move that walks into one draws it, times the square root of how likely Maia finds it. In a bad situation: how much of its care is left. Below 0, bad moves even draw it in. Moves that come to mind less also get more likely then. */
  much: number
  style?: Style
  /** How strongly it leans toward its style: a move it likes is chosen up to e^taste times as often. */
  taste?: number
}
/** Openings for one color, as lines of moves. */
export interface Repertoire { w: OwnOpening[]; b: OwnOpening[] }
export interface OwnOpening { name: string; lines: string[] }

/** Below these winning chances it is behind, and from those it is ahead. */
export const BEHIND = 45, AHEAD = 75
/** Winning chances a move has to cost before it counts as a mistake, the same as in a review. */
export const COSTLY = 10
const inMood = (failing: Failing, fen: string, chance: number) => (failing === 'ahead' ? chance >= AHEAD : failing === 'behind' ? chance <= BEHIND : failing === 'endgame' && phaseOf(fen) === 'endgame')

const isBlind = (f: Failing): f is Blindness => f in KINDS
/** Goes up by one when the rules below change how a bot plays. The scripts that measure bots then start over. */
export const RULES = 4
/** Moves that Maia finds less likely than this are never played. */
const RARE = 0.005
const MOST = 12
/** The same for a bot that does not see some tactic coming, which needs more moves to find one that walks into it. */
const BLIND_RARE = 0.0005
const BLIND_MOST = 30
/** How many half-moves of the punishment are worked out, to see what kind it is. */
const PUNISHMENT = 5
const INF = 1e6

const books = new Map<Repertoire, Record<'w' | 'b', Map<string, Set<string>>>>()
/** The next move of its own openings, or null. Positions are compared, so another order of moves leads back into a line. */
export function ownMove(own: Repertoire, fen: string, random: () => number = Math.random): string | null {
  let book = books.get(own)
  if (!book) {
    book = { w: new Map(), b: new Map() }
    for (const color of ['w', 'b'] as const) for (const line of own[color].flatMap((o) => o.lines)) {
      const g = new Chess()
      for (const san of line.split(' ')) {
        const key = positionKey(g.fen()), mine = g.turn() === color, uci = g.move(san).lan
        if (mine) (book[color].get(key) ?? book[color].set(key, new Set()).get(key)!).add(uci)
      }
    }
    books.set(own, book)
  }
  const moves = [...(book[fen.split(' ')[1] as 'w' | 'b'].get(positionKey(fen)) ?? [])]
  return moves.length ? moves[Math.floor(random() * moves.length)] : null
}

export interface Thought { uci: string; /** How likely Maia finds it. */ p: number; /** Winning chances after it, 0 to 100. */ chance: number; loss: number; /** The kinds of tactic it walks into. */ into: Motif[]; /** Whether that is the kind this bot does not see. */ falls: boolean; weight: number }

/** Every move it thinks about, with how likely it is to be chosen. `fens` holds the positions of the game so far, the current one last. */
export function weigh(policy: { uci: string; p: number }[], fens: string[], level: HumanLevel, timeMs = 4000): Thought[] {
  const fen = fens.at(-1)!, b = new Board(fen), legal = new Map(b.legal().map((m) => [moveToUci(m), m]))
  const past = new Set(fens.map((f) => new Board(f).key()))
  const clock: Clock = { until: Date.now() + timeMs, left: Infinity, past }
  const search = deepSearch(b, clock)
  /** What a move is worth for the side that makes it. */
  const look = (m: Move, depth: number, alpha = -INF): number => {
    const u = b.make(m)
    try { return past.has(b.key()) ? 0 : -search(depth - 1, -INF, -alpha, 1) } finally { b.unmake(m, u) }
  }
  /** The best of all moves and its value, looking a little deeper each time. When it runs out of positions, what it found so far counts. */
  const best = (depth: number): { m: Move; v: number } | null => {
    let order = b.legal(), found: { m: Move; v: number } | null = null
    try {
      for (let d = 1; d <= depth && order.length; d++) {
        let top = -INF
        const worth = new Map<Move, number>()
        for (const m of order) { const v = look(m, d, top === -INF ? -INF : top - 1); worth.set(m, v); top = Math.max(top, v) }
        order = [...order].sort((x, y) => worth.get(y)! - worth.get(x)!)
        found = { m: order[0], v: worth.get(order[0])! }
      }
    } catch (e) { if (!(e instanceof Halt)) throw e }
    return found
  }

  const failing = level.failing, blind = isBlind(failing) ? failing : null
  const likely = policy.filter((m) => m.p >= (blind ? BLIND_RARE : RARE) && legal.has(m.uci)).slice(0, blind ? BLIND_MOST : MOST)
  let scores = new Map<string, number>()
  try {
    // The first look has no limit, so that every move gets a score.
    for (let d = 1; d <= level.depth; d++) {
      if (d === 2) clock.left = level.nodes
      const next = new Map<string, number>()
      for (const { uci } of likely) next.set(uci, look(legal.get(uci)!, d))
      scores = next
    }
  } catch (e) { if (!(e instanceof Halt)) throw e }
  clock.left = level.nodes
  const seen = level.sees ? best(level.depth) : null
  if (seen) {
    const uci = moveToUci(seen.m), at = likely.findIndex((m) => m.uci === uci)
    if (at < 0) { likely.push({ uci, p: level.sees }); scores.set(uci, seen.v) }
    else if (likely[at].p < level.sees) likely[at] = { uci, p: level.sees }
  }

  const known = likely.filter((m) => scores.has(m.uci))
  // With no time to look at anything, it plays what comes to mind.
  if (!known.length) return likely.map(({ uci, p }) => ({ uci, p, chance: 50, loss: 0, into: [], falls: false, weight: p }))
  const chances = known.map((m) => winChance({ cp: scores.get(m.uci)!, best: null })), top = Math.max(...chances)
  const upset = level.much !== 1 && inMood(level.failing, fen, top), care = level.care * (upset ? level.much : 1)
  return known.map(({ uci, p }, i) => {
    const m = legal.get(uci)!, loss = top - chances[i]
    let into: Motif[] = [], mated = false
    if (blind && loss >= COSTLY) {
      const move = new Chess(fen).move(uci), line: string[] = [], made: [Move, ReturnType<Board['make']>][] = [[m, b.make(m)]]
      while (line.length < PUNISHMENT) {
        clock.left = level.nodes / PUNISHMENT
        const r = best(level.depth - 1)?.m
        if (!r) break
        line.push(moveToUci(r))
        made.push([r, b.make(r)])
      }
      mated = line.length % 2 === 1 && b.inCheck() && !b.legal().length
      for (const [x, u] of made.reverse()) b.unmake(x, u)
      into = motifsOf(move.after, line, { to: move.to, captured: !!move.captured })
    }
    const falls = !!blind && (into.some((k) => KINDS[blind].includes(k)) || (blind === 'mate' && mated))
    let weight = falls ? level.much * Math.sqrt(p) : (upset ? Math.sqrt(p) : p) * Math.exp(-care * loss)
    if (level.style) weight *= Math.exp((level.taste ?? 0) * liking(b, m, level.style, true))
    if (level.failing === 'king' && castles(m, b)) weight *= level.much
    return { uci, p, chance: chances[i], loss, into, falls, weight }
  })
}
const castles = (m: Move, b: Board) => Math.abs(b.sq[m.from]) === 6 && Math.abs(m.from - m.to) === 2

/** Mating a lone king is a thing of its own: people who know how do it the same way every time, and Maia wanders. */
const HUNT: HouseLevel = { depth: 3, quiesce: true, noise: 60, blunder: 0, nodes: 80000, timeMs: 3000 }
export function huntMove(fens: string[], random: () => number = Math.random): string | null {
  const b = new Board(fens.at(-1)!)
  return b.bare(-b.turn) && b.officers(b.turn) ? chooseMove(fens.at(-1)!, HUNT, random, fens.slice(0, -1).map(positionKey)) : null
}

export function pickHuman(thoughts: Thought[], random: () => number = Math.random): string {
  if (!thoughts.length) throw new Error('There is no move to choose from.')
  let r = random() * thoughts.reduce((a, t) => a + t.weight, 0)
  return (thoughts.find((t) => (r -= t.weight) <= 0) ?? thoughts[0]).uci
}
