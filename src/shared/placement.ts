// A short placement for new people: a few questions about the rules, then puzzles that adapt.
import { z } from 'zod'
import type { Course, Lesson } from './content'

export const PlacementSchema = z.object({
  at: z.string(),
  /** Absent when the person skipped the placement. */
  rating: z.number().int().min(100).max(3000).optional(),
  puzzleRating: z.number().int().min(100).max(3000).optional(),
  /** Lessons whose questions were answered right, and those with a wrong answer. */
  known: z.array(z.string()).default([]),
  missed: z.array(z.string()).default([])
})
export type Placement = z.infer<typeof PlacementSchema>
export function readPlacement(saved: string | undefined): Placement | null {
  if (!saved) return null
  try { return PlacementSchema.parse(JSON.parse(saved)) } catch { return null }
}

export interface Question { lesson: string; prompt: string; fen: string; view?: 'white' | 'black'; options: string[]; answer: number }
export const QUESTIONS: Question[] = [
  { lesson: 'fm-lines', prompt: 'Where can the bishop on c1 go in one move?', fen: '4k3/8/8/8/8/8/3P4/2B1K3 w - - 0 1', options: ['g5', 'a3', 'c4'], answer: 1 },
  { lesson: 'fm-knight-pawn', prompt: 'Which of these can White play as a first move?', fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', options: ['Rook from a1 to a3', 'Bishop from c1 to e3', 'Knight from b1 to c3'], answer: 2 },
  { lesson: 'fm-knight-pawn', prompt: 'What can the white pawn take?', fen: '4k3/8/8/3pn3/4P3/8/8/4K3 w - - 0 1', options: ['The pawn on d5', 'The knight on e5', 'Either one'], answer: 0 },
  { lesson: 'fm-check', prompt: 'White is in check from the rook. Which move is allowed?', fen: '4r1k1/8/8/8/8/8/3P1P2/R2BK3 w Q - 0 1', options: ['Castle', 'Pawn from d2 to d4', 'Bishop from d1 to e2'], answer: 2 },
  { lesson: 'fm-mate', prompt: 'It is Black’s turn. What is the result?', fen: '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1', view: 'white', options: ['White wins by checkmate', 'A draw by stalemate', 'Nothing yet, Black can still move'], answer: 1 },
  { lesson: 'fm-special', prompt: 'Nobody has moved a king or rook. Can White castle now?', fen: '4k3/8/b7/8/8/8/5PPP/4K2R w K - 0 1', options: ['Yes', 'No, the king would pass through an attacked square', 'No, there must be a piece between them'], answer: 1 },
  { lesson: 'fm-special', prompt: 'Black just moved the pawn from d7 to d5. Can the white pawn take it?', fen: '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2', options: ['Yes, by moving to d6', 'Yes, by moving to d5', 'No'], answer: 0 }
]

export const EXPERIENCE = [
  { id: 'new', label: 'I am new to chess', about: 'Start from how the pieces move.', puzzle: 400 },
  { id: 'rules', label: 'I know how the pieces move', about: 'I have played a little.', puzzle: 700 },
  { id: 'casual', label: 'I play now and then', about: 'I know some tactics, such as forks and pins.', puzzle: 1100 },
  { id: 'regular', label: 'I play often or study chess', about: 'I play in a club or online.', puzzle: 1600 }
] as const
export type Experience = (typeof EXPERIENCE)[number]['id']

const clamp = (n: number, low: number, high: number) => Math.round(Math.max(low, Math.min(high, n)))
/** Lichess ratings run higher than Chess.com ones for most people. A rough correction. */
export const fromSite = (rating: number, site: 'chesscom' | 'lichess') => clamp(site === 'lichess' ? rating - 250 : rating, 100, 3000)
/** Puzzle ratings run higher than playing ratings by about this much. */
const PUZZLE_GAP = 200
/** Steps shrink, so that early answers place and later ones adjust. */
export const STEPS = [250, 200, 150, 120, 100, 80]
export const firstLevel = (experience: Experience, stated: number | null) => clamp(stated !== null ? stated + PUZZLE_GAP : EXPERIENCE.find((e) => e.id === experience)!.puzzle, 400, 2200)
export const nextLevel = (level: number, answered: number, ok: boolean) => clamp(level + (ok ? 1 : -1) * STEPS[answered], 400, 2200)

/** With fewer right than this, puzzles would only frustrate. */
export const enoughBasics = (answers: boolean[]) => answers.filter(Boolean).length >= 5

export function placeResult(r: { at: string; answers: boolean[]; stated: number | null; puzzleLevel: number | null }): Placement {
  const lessons = [...new Set(QUESTIONS.map((q) => q.lesson))]
  const allRight = (id: string) => QUESTIONS.every((q, i) => q.lesson !== id || r.answers[i])
  const known = r.answers.length ? lessons.filter(allRight) : []
  const missed = r.answers.length ? lessons.filter((id) => !allRight(id)) : []
  if (enoughBasics(r.answers)) known.push('fm-goal')
  if (r.puzzleLevel === null) return { at: r.at, rating: r.answers.filter(Boolean).length >= 3 ? 400 : 250, puzzleRating: 400, known, missed }
  const shown = r.puzzleLevel - PUZZLE_GAP
  // A rating from real games says as much as a handful of puzzles.
  return { at: r.at, rating: clamp(r.stated === null ? shown : (shown + r.stated) / 2, 250, 2400), puzzleRating: r.puzzleLevel, known, missed }
}

/** Whether the placement showed that a lesson can be skipped. It is only a suggestion; nothing is locked. */
export function knows(p: Placement | null, course: Course, lesson: Lesson): boolean {
  if (!p?.rating || p.missed.includes(lesson.id)) return false
  return p.known.includes(lesson.id) || (lesson.rating ?? course.rating)[1] <= p.rating
}
