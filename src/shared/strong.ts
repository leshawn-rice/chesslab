// A faster search with a better evaluation, for the strongest house bots. It remembers positions it has seen,
// tries likely moves first and skips hopeless ones, so it looks further in the same time.
import { dead, nextBest, type Board, type Move } from './engine'

// The same numbers as in engine.ts, which imports this file.
const P = 1, N = 2, B = 3, R = 4, K = 6
const MATE = 100000
const SIZE = 1 << 18
const EXACT = 1, AT_LEAST = 2, AT_MOST = 3
const VALUE = [0, 100, 320, 335, 500, 950, 0]
const KNIGHT = [-33, -31, -18, -14, 14, 18, 31, 33]
const DIAG = [-17, -15, 15, 17]
const ORTHO = [-16, -1, 1, 16]
const PASSED = [0, 5, 10, 20, 40, 70, 110, 0]

// Used again for every position, because making new ones took a good part of the time.
const count = [new Int8Array(10), new Int8Array(10)]
const back = [new Int8Array(10), new Int8Array(10)]

/** Material, activity, pawn structure and king safety, from the mover's side. */
export function judge(b: Board): number {
  const { sq } = b
  // Pawns on each file, and how far back the last one is, for both sides.
  for (const c of count) c.fill(0)
  for (const r of back) r.fill(8)
  let heavy = 0
  let pawns = 0
  const bishops = [0, 0]
  const force = [0, 0]
  for (let s = 0; s < 128; s++) {
    if (s & 0x88) { s += 7; continue }
    const p = sq[s]
    if (!p) continue
    const i = p > 0 ? 0 : 1
    const kind = p > 0 ? p : -p
    if (kind === P) {
      pawns++
      const f = (s & 7) + 1, r = i ? 7 - (s >> 4) : s >> 4
      count[i][f]++
      if (r < back[i][f]) back[i][f] = r
    } else if (kind !== K) { heavy += VALUE[kind]; force[i] += VALUE[kind]; if (kind === B) bishops[i]++ }
  }
  if (!pawns && heavy <= 4 * VALUE[B] && dead(b)) return 0
  const mid = Math.min(1, heavy / 6000)
  const end = 1 - mid
  // A bare king is driven to the edge, with the other king close by.
  let hunt = 0
  if (!pawns && (!force[0] || !force[1])) {
    const [x, y] = b.kings
    hunt = (7 - Math.max(Math.abs((x & 7) - (y & 7)), Math.abs((x >> 4) - (y >> 4)))) * (force[0] ? 12 : -12)
  }
  let score = hunt + ((bishops[0] > 1 ? 1 : 0) - (bishops[1] > 1 ? 1 : 0)) * 35
  for (let s = 0; s < 128; s++) {
    if (s & 0x88) { s += 7; continue }
    const p = sq[s]
    if (!p) continue
    const side = p > 0 ? 1 : -1
    const i = side === 1 ? 0 : 1
    const kind = p * side
    const file = s & 7, f = file + 1
    const rank = i ? 7 - (s >> 4) : s >> 4
    const center = 3.5 - Math.max(Math.abs(file - 3.5), Math.abs((s >> 4) - 3.5))
    let v = VALUE[kind]
    if (kind === P) {
      v += mid * (file === 3 || file === 4 ? (rank < 4 ? rank * 11 : 38) : file === 2 || file === 5 ? rank * 5 : rank * 1.5) + end * rank * 7
      if (count[i][f] > 1) v -= 12
      if (!count[i][f - 1] && !count[i][f + 1]) v -= 14
      const foe = 1 - i
      let free = true
      for (let x = f - 1; x <= f + 1; x++) if (x > 0 && x < 9 && 7 - back[foe][x] > rank) free = false
      if (free) v += PASSED[rank] * (0.5 + end)
    } else if (kind === K) {
      if (mid > 0.25) {
        let shield = 0
        for (const d of [15, 16, 17]) { const t = s + d * side; if (!(t & 0x88) && sq[t] === side * P) shield++ }
        v += mid * (rank === 0 ? (file <= 2 || file >= 6 ? 25 : -5) + shield * 12 : -rank * 25)
      }
      v += end * center * 14
    } else {
      let reach = 0
      if (kind === N) { for (const d of KNIGHT) if (!((s + d) & 0x88) && sq[s + d] * side <= 0) reach++ }
      else for (let line = 0; line < 2; line++) {
        if ((line === 0 && kind === R) || (line === 1 && kind === B)) continue
        for (const d of line ? ORTHO : DIAG) for (let t = s + d; !(t & 0x88); t += d) { if (sq[t] * side > 0) break; reach++; if (sq[t]) break }
      }
      if (kind === N) v += center * 8 + (reach - 4) * 4 - (rank === 0 ? 10 : 0)
      else if (kind === B) v += (reach - 6) * 5 - (rank === 0 ? 10 : 0)
      else if (kind === R) v += (reach - 7) * 2.5 + (count[i][f] ? 0 : count[1 - i][f] ? 12 : 24) + (rank === 6 ? 18 : 0)
      else v += (reach - 13) * 1.2 + end * center * 6 - (rank > 0 && mid > 0.8 ? 10 : 0)
    }
    score += v * side
  }
  return Math.round(score * b.turn) + 10
}

export class Halt extends Error {}
const DEEPEST = 40

/** When to stop, by the clock and by the number of positions left to look at, the positions of the game so far, by key, and the answers to its own move that the bot fails to see. */
export interface Clock { until: number; left: number; past: ReadonlySet<number>; /** Asked after the answer was made on the board. */ unseen?: (m: Move) => boolean }
/** Searches below the root. */
export function deepSearch(b: Board, clock: Clock, value: (b: Board) => number = judge): (depth: number, alpha: number, beta: number, ply: number) => number {
  const keys = new Float64Array(SIZE)
  const facts = new Int32Array(SIZE * 3) // score, move, depth * 4 + kind
  const killers = new Int32Array(2 * (DEEPEST + 1))
  const history = new Int32Array(128 * 128)
  const path: number[] = []
  let nodes = 0
  const code = (m: Move) => m.from | (m.to << 7) | (m.promo << 14)

  const search = (depth: number, alpha: number, beta: number, ply: number, skip = false): number => {
    if (--clock.left < 0 || ((++nodes & 1023) === 0 && Date.now() > clock.until)) throw new Halt()
    const check = b.inCheck()
    if (b.half >= 100 && (!check || b.hasMove())) return 0
    const key = b.key()
    if (b.half >= 4 && clock.past.has(key)) return 0
    if (b.half >= 4) for (let i = path.length - 2; i >= 0 && i >= path.length - b.half; i -= 2) if (path[i] === key) return 0
    if (check) depth = Math.max(1, depth + 1)
    if (ply > DEEPEST) return value(b)
    const quiet = depth <= 0
    let stand = 0
    if (quiet) {
      stand = value(b)
      if (stand >= beta) return b.hasMove() ? stand : 0
      if (stand > alpha) alpha = stand
    }
    const slot = b.low & (SIZE - 1)
    let known = 0
    if (keys[slot] === key) {
      known = facts[slot * 3 + 1]
      const packed = facts[slot * 3 + 2], kind = packed & 3
      if (packed >> 2 >= depth && !quiet) {
        let v = facts[slot * 3]
        if (v > MATE - 200) v -= ply
        else if (v < 200 - MATE) v += ply
        if (kind === EXACT || (kind === AT_LEAST && v >= beta) || (kind === AT_MOST && v <= alpha)) return v
      }
    }
    // Passing the turn: if even that is good enough, a real move is too. Not safe with only pawns left.
    if (!quiet && !check && !skip && depth >= 3 && beta < MATE - 200 && b.officers(b.turn) && value(b) >= beta) {
      const ep = b.pass()
      let v: number
      try { v = -search(depth - 3, -beta, 1 - beta, ply + 1, true) } finally { b.unpass(ep) }
      if (v >= beta) return v > MATE - 200 ? beta : v
    }
    const me = b.turn
    const moves = b.pseudo(quiet)
    const worth = moves.map((m) => {
      const c = code(m)
      if (c === known) return 1e9
      if (m.captured || m.promo) return 1e8 + Math.abs(m.captured) * 100 - Math.abs(b.sq[m.from]) + m.promo * 50
      return c === killers[ply * 2] ? 9e7 : c === killers[ply * 2 + 1] ? 8e7 : history[m.from * 128 + m.to]
    })
    const from = alpha
    let best = quiet ? stand : -Infinity
    let bestMove = 0
    let tried = 0, missed = false
    path.push(key)
    try {
      for (let i = 0; i < moves.length; i++) {
        const m = nextBest(moves, worth, i), w = worth[i]
        // A capture that cannot bring the score back up is not worth following.
        if (quiet && !m.promo && stand + VALUE[Math.abs(m.captured)] + 150 < alpha) { best = Math.max(best, stand + VALUE[Math.abs(m.captured)] + 150); continue }
        const u = b.make(m)
        if (b.inCheck(me)) { b.unmake(m, u); continue }
        if (ply === 1 && clock.unseen?.(m)) { b.unmake(m, u); missed = true; continue }
        tried++
        let v: number
        try {
          if (quiet || tried === 1) v = -search(depth - 1, -beta, -alpha, ply + 1)
          else {
            const less = depth >= 3 && tried > 4 && w < 7e7 && !check ? (tried > 12 ? 2 : 1) : 0
            v = -search(depth - 1 - less, -alpha - 1, -alpha, ply + 1)
            if (v > alpha && (less || v < beta)) v = -search(depth - 1, -beta, -alpha, ply + 1)
          }
        } finally { b.unmake(m, u) }
        if (v > best) { best = v; bestMove = code(m) }
        if (v > alpha) alpha = v
        if (alpha >= beta) {
          if (!m.captured && !m.promo) {
            if (killers[ply * 2] !== code(m)) { killers[ply * 2 + 1] = killers[ply * 2]; killers[ply * 2] = code(m) }
            history[m.from * 128 + m.to] += depth * depth
          }
          break
        }
      }
    } finally { path.pop() }
    // Whatever was missed, the other side is not expected to be worse off for it.
    if (missed) return Math.max(best, value(b))
    if (!tried) {
      if (!quiet) return check ? ply - MATE : 0
      return b.hasMove() ? best : 0
    }
    if (!quiet) {
      keys[slot] = key
      facts[slot * 3] = best > MATE - 200 ? best + ply : best < 200 - MATE ? best - ply : best
      facts[slot * 3 + 1] = bestMove
      facts[slot * 3 + 2] = Math.max(0, depth) * 4 + (best >= beta ? AT_LEAST : best > from ? EXACT : AT_MOST)
    }
    return best
  }
  return search
}
