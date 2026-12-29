import { Chess } from 'chess.js'
import { z } from 'zod'

const id = z.string().regex(/^[a-z0-9-]+$/)
const sideName = z.enum(['white', 'black'])
export const SPOT_KINDS = { trap: 'Trap', tactic: 'Tactic', idea: 'Key move', danger: 'Careful' }
/** What comes after an opening: plans, and positions to solve. Moves are in SAN. */
export const IdeasSchema = z.object({
  plans: z.array(z.string()).min(2), theirs: z.string(),
  spots: z.array(z.object({
    name: z.string(), kind: z.enum(['trap', 'tactic', 'idea', 'danger']), /** The moves up to the question. */ play: z.string(),
    /** The learner's move, then replies and further moves in turn. */ find: z.string(), /** The tempting mistake of a danger. */ wrong: z.string().optional(), why: z.string()
  })).min(1)
})
export type Spot = z.infer<typeof IdeasSchema>['spots'][number]
export const OpeningSchema = z.object({
  id, name: z.string(), side: sideName,
  /** Playing rating the opening suits from. */
  level: z.number().int(),
  idea: z.string(),
  /** Kept in opening-ideas.yaml. */
  ideas: IdeasSchema.optional(),
  /** Moves in SAN, each optionally followed by a {note}. */
  lines: z.array(z.object({ name: z.string(), pgn: z.string(), /** Set on the person's own lines, which can be deleted. */ id: z.string().optional() })).min(1)
})
export const PositionSchema = z.object({
  id, title: z.string(), kind: z.enum(['endgame', 'middlegame']), side: sideName, level: z.number().int(),
  goal: z.enum(['win', 'draw', 'play']),
  brief: z.string(),
  /** Shown on request, while playing. */
  plan: z.array(z.string()).min(1),
  fen: z.string().optional(),
  /** Moves from the usual starting position, in SAN, in place of a FEN. */
  moves: z.string().optional()
}).refine((p) => !!p.fen !== !!p.moves, 'give either fen or moves')
export type OpeningCourse = z.infer<typeof OpeningSchema>
export type PracticePosition = z.infer<typeof PositionSchema>
export interface PracticeContent { openings: OpeningCourse[]; positions: PracticePosition[] }

export interface LineMove { san: string; uci: string; before: string; after: string; note?: string }
/** Reads a line's moves and notes. Throws on an illegal move. */
export function readLine(pgn: string): LineMove[] {
  const game = new Chess()
  const out: LineMove[] = []
  for (const [token] of pgn.matchAll(/\{[^}]*\}|[^\s{}]+/g)) {
    if (token.startsWith('{')) { out[out.length - 1].note = token.slice(1, -1).trim(); continue }
    const m = game.move(token)
    out.push({ san: m.san, uci: m.lan, before: m.before, after: m.after })
  }
  return out
}

/** Where a practice position starts: a FEN, and the moves already played from it. */
export function setUp(p: Pick<PracticePosition, 'fen' | 'moves'>): { startFen: string; moves: string[]; fen: string } {
  const game = new Chess(p.fen)
  const startFen = game.fen()
  const moves = p.moves ? p.moves.split(/\s+/).filter(Boolean).map((m) => game.move(m).lan) : []
  return { startFen, moves, fen: game.fen() }
}

/** Chess mistakes in the practice files. Empty when they are sound. */
export function checkPractice(c: PracticeContent): string[] {
  const errors: string[] = []
  const all = [...c.openings, ...c.positions].map((x) => x.id)
  for (const x of new Set(all.filter((v, i) => all.indexOf(v) !== i))) errors.push(`practice id used twice: ${x}`)
  for (const o of c.openings)
    for (const l of o.lines)
      try {
        const n = readLine(l.pgn).length
        if ((n % 2 === 1) !== (o.side === 'white')) errors.push(`${o.id}/${l.name}: must end with the learner's move`)
      } catch (e) { errors.push(`${o.id}/${l.name}: ${(e as Error).message}`) }
  for (const p of c.positions)
    try {
      const g = new Chess(setUp(p).fen)
      if (g.isGameOver()) errors.push(`${p.id}: the game is already over`)
      const waiting = g.turn() === 'w' ? 'b' : 'w'
      if (g.isAttacked(g.findPiece({ type: 'k', color: waiting })[0], g.turn())) errors.push(`${p.id}: the side not to move is in check`)
    } catch (e) { errors.push(`${p.id}: ${(e as Error).message}`) }
  return errors
}

/** A line the person added to the opening trainer. */
export const OwnLineSchema = z.object({ id: z.string().regex(/^[\w-]{1,60}$/), opening: z.string().trim().min(1).max(60), side: sideName, name: z.string().trim().min(1).max(80), pgn: z.string().max(20000) })
export type OwnLine = z.infer<typeof OwnLineSchema>
export const LONGEST_LINE = 60

/** Why a line cannot be practiced, or null when it can. */
export function lineProblem(l: Pick<OwnLine, 'side' | 'pgn'>): string | null {
  let n: number
  try { n = readLine(l.pgn).length } catch { return 'That line has a move that is not legal.' }
  if (n > LONGEST_LINE) return `That line is longer than ${LONGEST_LINE / 2} moves.`
  return (n % 2 === 1) === (l.side === 'white') && n > 0 ? null : 'A line has to end with your own move.'
}
/** The person's lines as openings, one for each name and side. */
export function ownCourses(lines: OwnLine[]): OpeningCourse[] {
  const out = new Map<string, OpeningCourse>()
  for (const l of lines) {
    const id = `own-${l.side}-${l.opening.toLowerCase()}`
    const c = out.get(id) ?? out.set(id, { id, name: l.opening, side: l.side, level: 0, idea: 'Lines you added yourself.', lines: [] }).get(id)!
    c.lines.push({ name: l.name, pgn: l.pgn, id: l.id })
  }
  return [...out.values()]
}
export const spotOf = (s: Spot) => { const all = readLine(`${s.play} ${s.find}`), at = s.play.split(' ').length; return { setup: all.slice(0, at), moves: all.slice(at) } }
export const spotCard = (o: OpeningCourse, s: Spot) => `opening:spot:${o.id}:${s.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
/** The card that remembers how well a line is known. */
export const lineCard = (o: OpeningCourse, i: number) => (o.lines[i].id ? cardId.own(o.lines[i].id!) : cardId.opening(o.id, i))

export const cardId = {
  own: (lineId: string) => `opening:own:${lineId}`,
  /** A position of the repertoire, given as its key. */
  repertoire: (side: string, key: string) => `opening:rep:${side}:${key}`,
  /** A move outside the repertoire that the person was asked to answer. Counted, but never due. */
  surprise: (side: string, key: string, uci: string) => `opening:odd:${side}:${key}:${uci}`,
  mistake: (gameId: string, ply: number) => `game:${gameId}:${ply}`,
  opening: (openingId: string, line: number) => `opening:${openingId}:${line}`
}
