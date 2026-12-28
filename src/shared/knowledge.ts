// What ChessLab knows about chess in general, in short entries that each come from a lesson, and the search that finds the ones
// a question is about. The search only compares words, so the same question always gets the same entries.
import { Chess } from 'chess.js'
import { z } from 'zod'
import { positionsIn, type Course, type Lesson } from './content.ts'
import { holds } from './structure.ts'

export const KnowledgeSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  kind: z.enum(['rule', 'concept', 'tactic', 'mate', 'habit', 'plan', 'opening', 'endgame']),
  title: z.string(),
  /** Words that a question about it contains, in any order: "rook behind passed pawn". */
  asks: z.array(z.string()).min(1),
  /** Names that contain an ask but mean something else, word for word: the King's Indian Attack is not the King's Indian. */
  not: z.array(z.string()).default([]),
  /** One to five sentences, ready to be said. They never speak of a position on the board. */
  says: z.string(),
  /** The lesson it comes from. */
  lesson: z.string(),
  /** How an opening starts. */
  moves: z.string().optional(),
  /** Claims, as in lessons, that a position of the lesson must show. */
  shows: z.array(z.string()).default([])
}).strict()
export type Knowledge = z.infer<typeof KnowledgeSchema>
/** `score` grows with how much of the question an entry covers. Only useful for comparing entries. */
export interface Found { entry: Knowledge; score: number }

/** Different words for the same thing, after `stem`. */
const SAME: Record<string, string> = {
  versus: 'against', vs: 'against', v: 'against', facing: 'against', face: 'against', beat: 'against', counter: 'against', refute: 'against', meet: 'against', respond: 'against', answer: 'against',
  centre: 'center', rank: 'row', column: 'file', mating: 'mate', checkmate: 'mate', swap: 'trade', exchange: 'trade', ending: 'endgame', endgame: 'endgame', colour: 'color', coloured: 'color', colored: 'color',
  protector: 'defender', guard: 'defender', horse: 'knight', defence: 'defense', '2': 'two', '3': 'three', '4': 'four', '7th': 'seventh', '6th': 'sixth', '3rd': 'third', better: 'improve', center: 'center', castled: 'castle', castling: 'castle'
}
function stem(word: string): string {
  const w = SAME[word] ?? word
  if (Object.values(SAME).includes(w) || w.length < 4) return w
  let s = w.replace(/ies$/, 'y').replace(/([^s])s$/, '$1')
  if (s.length > 5) s = s.replace(/(ing|ed)$/, '').replace(/([^sl])\1$/, '$1')
  s = s.replace(/e$/, '')
  return SAME[s] ?? SAME[`${s}e`] ?? s
}
const words = (text: string): string[] => (text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/['’]s\b/g, '').replace(/['’]/g, '').match(/[a-z0-9]+/g) ?? []).map(stem)
/** One letter wrong, missing, added or swapped with its neighbor. */
function nearly(a: string, b: string): boolean {
  if (a === b) return true
  if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1 || a[0] !== b[0]) return false
  let i = 0
  while (a[i] === b[i]) i++
  const [x, y] = [a.slice(i), b.slice(i)]
  return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1) || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2))
}

interface Indexed { entry: Knowledge; asks: string[][]; title: string; not: string[] }
/** Words that say little about the subject. */
const SMALL = new Set(words('what when where how why which who should do does is are the a an of to in on with and or my your i you for it have make find play use good plan'))
const indexes = new WeakMap<Knowledge[], { list: Indexed[]; known: Set<string>; weight: (w: string) => number }>()
function indexOf(entries: Knowledge[]) {
  let index = indexes.get(entries)
  if (!index) {
    const list = entries.map((entry) => ({ entry, asks: [...entry.asks, ...(/\s/.test(entry.title) ? [entry.title] : [])].map(words), title: words(entry.title).join(' '), not: entry.not.map((n) => words(n).join(' ')) }))
    const seen = new Map<string, number>()
    for (const { asks } of list) for (const w of new Set(asks.flat())) seen.set(w, (seen.get(w) ?? 0) + 1)
    // Rare words say more about what is meant: "Lucena" more than "pawn".
    index = { list, known: new Set(seen.keys()), weight: (w) => SMALL.has(w) ? 0.3 : 1 + Math.log(list.length / (seen.get(w) ?? list.length)) }
    indexes.set(entries, index)
  }
  return index
}

/**
 * The entries a question is about, best first. An entry is found when all words of one of its `asks` are in the question, so an
 * empty list means that ChessLab has nothing checked to say. Entries that cover much less of the question than the best are left out.
 */
export function findKnowledge(question: string, entries: Knowledge[], most = 3): Found[] {
  const { list, known, weight } = indexOf(entries)
  // A misspelled word counts as the known word it is closest to.
  const asked = words(question).map((w) => (known.has(w) ? w : [...known].find((k) => nearly(w, k)) ?? w))
  const found = list.flatMap(({ entry, asks, title, not }) => {
    if (not.some((n) => ` ${asked.join(' ')} `.includes(` ${n} `))) return []
    // The bare word "checkmate" is a question too.
    if (asked.join(' ') === title) return [{ entry, score: Infinity, on: [...asked.keys()] }]
    let score = 0, on: number[] = []
    for (const ask of asks) {
      // Where each word stands in the question. "King against king and pawn" needs two kings.
      const at: number[] = []
      for (const w of ask) { const i = asked.findIndex((x, k) => x === w && !at.includes(k)); if (i < 0) break; at.push(i) }
      const n = at.length === ask.length ? ask.reduce((sum, w) => sum + weight(w), 0) : 0
      if (n > score) { score = n; on = at.filter((i) => !SMALL.has(asked[i])) }
    }
    return score ? [{ entry, score, on }] : []
  }).sort((a, b) => b.score - a.score)
  // "Rook and king against king and pawn" is not also about a king and a pawn against a king.
  const kept = found.filter((f) => f.score >= found[0].score * 0.6 && !found.some((o) => o.on.length > f.on.length && f.on.every((i) => o.on.includes(i))))
  return kept.slice(0, most).map(({ entry, score }) => ({ entry, score }))
}

/** Everything a lesson says, for checking entries against it. */
const textOf = (lesson: Lesson) => JSON.stringify(lesson.steps)
const SQUARE = /\b[a-h][1-8]\b/g
/** What is wrong with the entries: a missing lesson, a claim no position shows, or a square the lesson never names. Empty when they are sound. */
export function checkKnowledge(entries: Knowledge[], courses: Course[]): string[] {
  const errors: string[] = [], lessons = new Map(courses.flatMap((c) => c.lessons.map((l) => [l.id, l] as const)))
  const ids = new Set<string>()
  for (const e of entries) {
    const wrong = (what: string) => errors.push(`knowledge ${e.id}: ${what}`)
    if (ids.has(e.id)) wrong('the id is used twice')
    ids.add(e.id)
    const lesson = lessons.get(e.lesson)
    if (!lesson) { wrong(`there is no lesson ${e.lesson}`); continue }
    const text = `${textOf(lesson)} ${e.moves ?? ''}`
    for (const sq of new Set(e.says.match(SQUARE))) if (!text.includes(sq)) wrong(`the lesson never names ${sq}`)
    try {
      const fens = positionsIn(lesson)
      for (const c of e.shows) if (!fens.some((f) => holds(f, c))) wrong(`no position of the lesson shows "${c}"`)
      if (e.moves) { const g = new Chess(); for (const m of e.moves.split(' ')) g.move(m) }
    } catch (x) { wrong((x as Error).message) }
    if (/\b(here|this position)\b/i.test(e.says)) wrong('it speaks of a position the listener cannot see')
  }
  return errors
}
