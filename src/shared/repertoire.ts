// A repertoire is a set of moves, each kept with the position it is played from. Lines that reach the same position by
// another order of moves meet there by themselves, so an answer has to be learned only once.
import { Chess } from 'chess.js'
import { z } from 'zod'
import { positionKey } from './engine'
import type { OwnLine } from './practice'
import { splitPgn } from './pgn'
import { START_FEN } from './position'
import { readTree, type Tree } from './tree'

export type Side = 'white' | 'black'
export const RepMoveSchema = z.object({
  side: z.enum(['white', 'black']),
  /** The position the move is played from, and the one it leads to. */
  key: z.string().max(100), to: z.string().max(100),
  uci: z.string().regex(/^[a-h][1-8][a-h][1-8][qrbn]?$/), san: z.string().max(12),
  note: z.string().max(2000),
  /** Marked by the person as hard to remember. */
  hard: z.boolean(),
  /** The lowest number in a position is the main move there. */
  ord: z.number().int().min(0)
})
export type RepMove = z.infer<typeof RepMoveSchema>
export type RepRef = Pick<RepMove, 'side' | 'key' | 'uci'>
export interface RepChange { put: RepMove[]; drop: RepRef[] }

export const START_KEY = positionKey(START_FEN)
/** Moves on each side. Enough for a serious player, and still quick to draw. */
export const MOST_MOVES = 5000
/** Half-moves kept of any line. */
export const DEEPEST = 60
export const refOf = (m: RepRef) => `${m.side} ${m.key} ${m.uci}`
export const isMine = (m: Pick<RepMove, 'side' | 'key'>) => (m.key.split(' ')[1] === 'w') === (m.side === 'white')
/** A position as a full FEN. The clocks are not part of a position, so they are made up. */
export const fenOf = (key: string, ply = 0) => `${key} 0 ${Math.floor(ply / 2) + 1}`

/** The moves from each position, the main one first. */
export function movesFrom(moves: RepMove[]): Map<string, RepMove[]> {
  const out = new Map<string, RepMove[]>()
  for (const m of moves) { const at = out.get(m.key); if (at) at.push(m); else out.set(m.key, [m]) }
  for (const at of out.values()) at.sort((a, b) => a.ord - b.ord)
  return out
}

/** Every position that can be reached from the start. */
function reached(moves: RepMove[]): Set<string> {
  const from = movesFrom(moves)
  const seen = new Set([START_KEY])
  for (const key of seen) for (const m of from.get(key) ?? []) seen.add(m.to)
  return seen
}

/** The positions of each side that its moves lead to, as "side key". */
export const reachable = (all: RepMove[]): Set<string> => new Set((['white', 'black'] as const).flatMap((side) => [...reached(all.filter((m) => m.side === side)).keys()].map((k) => `${side} ${k}`)))

/** Why these moves cannot be saved, or null. `all` is what the side would have afterwards. */
export function repertoireProblem(added: RepMove[], all: RepMove[]): string | null {
  for (const side of ['white', 'black']) if (all.filter((m) => m.side === side).length > MOST_MOVES) return `A repertoire can have at most ${MOST_MOVES} moves for each color.`
  for (const m of added) {
    try {
      const g = new Chess(fenOf(m.key))
      const move = g.move(m.uci)
      if (positionKey(move.before) !== m.key || positionKey(g.fen()) !== m.to || move.san !== m.san || move.lan !== m.uci) return 'That repertoire has a move that does not fit its position.'
    } catch { return 'That repertoire has a move that is not legal.' }
  }
  for (const side of ['white', 'black']) {
    const mine = all.filter((m) => m.side === side)
    const seen = reached(mine)
    if (mine.some((m) => !seen.has(m.key))) return 'That repertoire has moves that no line leads to.'
  }
  return null
}

/** The moves of a game tree. It has to begin at the usual starting position. */
export function movesOfTree(tree: Tree, side: Side): RepMove[] {
  if (tree.nodes[0].fen !== START_FEN) throw new Error('A repertoire has to begin at the normal starting position.')
  const out: RepMove[] = []
  const walk = (id: number, ply: number) => {
    if (ply >= DEEPEST) return
    const key = positionKey(tree.nodes[id].fen)
    tree.nodes[id].children.forEach((c, ord) => {
      const n = tree.nodes[c]
      out.push({ side, key, to: positionKey(n.fen), uci: n.uci, san: n.san, note: (n.note ?? '').slice(0, 2000), hard: false, ord })
      walk(c, ply + 1)
    })
  }
  walk(0, 0)
  return out
}

/** What to save so that these moves join a repertoire. Moves that are there already keep their place, and their note if they have one. */
export function joined(all: RepMove[], added: RepMove[]): { put: RepMove[]; fresh: number } {
  const known = new Map(all.map((m) => [refOf(m), m]))
  const last = new Map<string, number>()
  for (const m of all) last.set(`${m.side} ${m.key}`, Math.max(last.get(`${m.side} ${m.key}`) ?? -1, m.ord))
  const put = new Map<string, RepMove>()
  let fresh = 0
  for (const m of added) {
    const ref = refOf(m), old = known.get(ref)
    if (old) {
      if (!old.note && m.note) { const better = { ...old, note: m.note }; known.set(ref, better); put.set(ref, better) }
      continue
    }
    const at = `${m.side} ${m.key}`
    const ord = (last.get(at) ?? -1) + 1
    last.set(at, ord)
    const mine = { ...m, ord }
    known.set(ref, mine)
    put.set(ref, mine)
    fresh++
  }
  return { put: [...put.values()], fresh }
}

/** Reads PGN text, which may hold several games with variations and comments. */
export function movesOfPgn(text: string, side: Side): RepMove[] {
  const all: RepMove[] = []
  for (const pgn of splitPgn(text)) {
    let tree: Tree
    try { tree = readTree(pgn) } catch { throw new Error('There is a move in that PGN that is not legal, or it is not a PGN.') }
    all.push(...movesOfTree(tree, side))
  }
  if (!all.length) throw new Error('There are no moves in that.')
  return joined([], all).put
}
/** The lines people saved before there was a repertoire. */
export const movesOfLines = (lines: Pick<OwnLine, 'side' | 'pgn'>[]): RepMove[] => joined([], lines.flatMap((l) => movesOfTree(readTree(l.pgn), l.side))).put

/** What has to go when a move is deleted: the move, and everything that only it leads to. */
export function dropped(all: RepMove[], ref: RepRef): RepMove[] {
  const mine = all.filter((m) => m.side === ref.side)
  const left = mine.filter((m) => refOf(m) !== refOf(ref))
  const seen = reached(left)
  return mine.filter((m) => refOf(m) === refOf(ref) || !seen.has(m.key))
}

/** Makes a move the main one in its position. */
export function asMain(all: RepMove[], ref: RepRef): RepMove[] {
  const at = all.filter((m) => m.side === ref.side && m.key === ref.key).sort((a, b) => a.ord - b.ord)
  return [...at.filter((m) => m.uci === ref.uci), ...at.filter((m) => m.uci !== ref.uci)].map((m, ord) => ({ ...m, ord }))
}

export interface RepTree {
  tree: Tree
  /** The move that leads to each entry of the tree. */
  moves: Map<number, RepMove>
  /** Entries that reach a position whose moves are written out elsewhere, and where. */
  joins: Map<number, number>
}
/** One side's repertoire written out as a tree. A position that several lines reach is written out once. */
export function treeOfMoves(all: RepMove[], side: Side): RepTree {
  const from = movesFrom(all.filter((m) => m.side === side))
  const tree: Tree = { nodes: { 0: { id: 0, parent: -1, uci: '', san: '', fen: START_FEN, children: [] } }, next: 1 }
  const moves = new Map<number, RepMove>(), joins = new Map<number, number>()
  const written = new Map<string, number>()
  const walk = (id: number, key: string, ply: number) => {
    const there = written.get(key)
    if (there !== undefined) { if (from.has(key)) joins.set(id, there); return }
    written.set(key, id)
    for (const m of from.get(key) ?? []) {
      const child = tree.next++
      tree.nodes[id].children.push(child)
      tree.nodes[child] = { id: child, parent: id, uci: m.uci, san: m.san, fen: fenOf(m.to, ply + 1), children: [], ...(m.note ? { note: m.note } : {}) }
      moves.set(child, m)
      walk(child, m.to, ply + 1)
    }
  }
  walk(0, START_KEY, 0)
  return { tree, moves, joins }
}

/** Entries where it is the person's turn and they have no move yet. */
export function unanswered({ tree, moves, joins }: RepTree): number[] {
  const seen = new Set<string>()
  return [...moves].filter(([id, m]) => !isMine(m) && !tree.nodes[id].children.length && !joins.has(id) && !seen.has(m.to) && seen.add(m.to)).map(([id]) => id)
}
