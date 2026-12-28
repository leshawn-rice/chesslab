// Plans practice runs through a repertoire: which line to play, and where the opponent leaves it.
import { Chess } from 'chess.js'
import { cardId } from './practice'
import { fenOf, isMine, movesFrom, START_KEY, type RepMove, type Side } from './repertoire'

export interface RepCards { due: Set<string>; seen: Set<string> }
export interface Run {
  /** The moves of the line, in order. */
  line: RepMove[]
  /** After this many moves of the line, the opponent plays something else. Null when they keep to it. */
  leaveAt: number | null
}
/** How much a position wants practice: due first, then new ones and those marked as difficult. */
export function urgency(side: Side, key: string, answers: RepMove[], cards: RepCards): number {
  const card = cardId.repertoire(side, key)
  return (cards.due.has(card) ? 8 : cards.seen.has(card) ? 0 : 4) + (answers.some((m) => m.hard) ? 3 : 0)
}

/** Positions of one side where the person has an answer, with how many wait for practice. */
export function practiceState(all: RepMove[], side: Side, cards: RepCards): { positions: number; due: number; fresh: number } {
  const mine = new Set(all.filter((m) => m.side === side && isMine(m)).map((m) => m.key))
  const ids = [...mine].map((k) => cardId.repertoire(side, k))
  return { positions: ids.length, due: ids.filter((c) => cards.due.has(c)).length, fresh: ids.filter((c) => !cards.seen.has(c)).length }
}

/** The shortest way to every position. */
function ways(from: Map<string, RepMove[]>): Map<string, RepMove[]> {
  const way = new Map<string, RepMove[]>([[START_KEY, []]])
  for (const [key, path] of way) for (const m of from.get(key) ?? []) if (!way.has(m.to)) way.set(m.to, [...path, m])
  return way
}

const written = (sans: string[]) => sans.map((s, i) => (i % 2 ? s : `${i / 2 + 1}. ${s}`)).join(' ')
export interface Trouble { ref: string; /** The moves up to the question, in words. */ line: string; moves: string[]; asked: number; missed: number }
/** Positions the person missed, the worst first. Ones no longer in the repertoire are left out. */
export function troubles(all: RepMove[], side: Side, results: { ref: string; asked: number; missed: number }[]): Trouble[] {
  const way = ways(movesFrom(all.filter((m) => m.side === side)))
  return results.flatMap(({ ref, asked, missed }) => {
    const [, kind, whose, key, uci] = ref.split(':')
    const path = way.get(key)
    if (!missed || whose !== side || !path) return []
    const sans = path.map((m) => m.san)
    if (kind === 'odd') try { sans.push(new Chess(fenOf(key)).move(uci).san) } catch { return [] }
    return [{ ref, line: sans.length ? `After ${written(sans)}` : 'Your first move', moves: path.map((m) => m.uci), asked, missed }]
  }).sort((a, b) => (b.missed + 1) / (b.asked + 2) - (a.missed + 1) / (a.asked + 2) || b.missed - a.missed)
}

/** Picks a line through the position that most needs practice, on to its end. `skip` holds positions already asked in this session. */
export function planRun(all: RepMove[], side: Side, cards: RepCards, { deviate, skip = new Set(), random = Math.random }: { deviate: boolean; skip?: Set<string>; random?: () => number }): Run | null {
  const from = movesFrom(all.filter((m) => m.side === side))
  const way = ways(from)
  const need = (key: string) => { const at = from.get(key); return at?.length && isMine(at[0]) && !skip.has(key) ? urgency(side, key, at, cards) + 0.1 : 0 }
  const asked = [...way.keys()].filter((k) => { const at = from.get(k); return !!at?.length && isMine(at[0]) })
  if (!asked.length) return null
  const most = Math.max(...asked.map(need))
  const top = asked.filter((k) => need(k) === most)
  const target = top[Math.floor(random() * top.length)]
  const line = [...way.get(target)!]
  const seen = new Set([START_KEY, ...line.map((m) => m.to)])
  /** The most urgent position a move leads to within the next few moves. */
  const ahead = (key: string, depth: number): number => (depth ? Math.max(need(key), ...(from.get(key) ?? []).map((m) => ahead(m.to, depth - 1))) : 0)
  for (let key = target; ;) {
    const next = (from.get(key) ?? []).filter((m) => !seen.has(m.to))
    if (!next.length) break
    // The person's main move, and an opponent who heads for what needs practice.
    const pick = isMine(next[0]) ? next[0] : (() => { const w = next.map((m) => 0.5 + ahead(m.to, 4)); let r = random() * w.reduce((a, b) => a + b); return next.find((_, i) => (r -= w[i]) < 0) ?? next[0] })()
    line.push(pick)
    seen.add(pick.to)
    key = pick.to
  }
  // A line that ends with the opponent's move has nothing to ask after it.
  while (line.length && !isMine(line.at(-1)!)) line.pop()
  // Someone who leaves on move one is playing another opening, so wait for the second move.
  const places = line.flatMap((m, i) => (!isMine(m) && i >= 2 ? [i] : []))
  return { line, leaveAt: deviate && places.length ? places[Math.floor(random() * places.length)] : null }
}
