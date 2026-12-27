import { Chess } from 'chess.js'
import { z } from 'zod'

const id = z.string().regex(/^[a-z0-9-]+$/)
const square = z.string().regex(/^[a-h][1-8]$/)
const diagram = {
  fen: z.string().optional(),
  arrows: z.array(z.string().regex(/^([a-h][1-8]){2}$/)).default([]),
  highlight: z.array(square).default([]),
  /** Side at the bottom of the board. Defaults to the side to move. */
  view: z.enum(['white', 'black']).optional()
}

export const StepSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('text'), title: z.string().optional(), md: z.string(), ...diagram }),
  z.object({
    type: z.literal('move'),
    prompt: z.string(),
    ...diagram,
    fen: z.string(),
    /** Learner's move, reply, learner's move... in SAN. */
    line: z.array(z.string()).min(1),
    /** Other first moves that are just as good. */
    accept: z.array(z.string()).default([]),
    hint: z.string(),
    /** Specific replies to likely wrong first moves. */
    wrong: z.record(z.string(), z.string()).default({}),
    explain: z.string()
  }),
  z.object({ type: z.literal('choice'), prompt: z.string(), ...diagram, options: z.array(z.string()).min(2), answer: z.number().int().nonnegative(), explain: z.string() }),
  z.object({ type: z.literal('play'), prompt: z.string(), fen: z.string(), goal: z.enum(['mate', 'promote']), hint: z.string() }),
  z.object({
    type: z.literal('video'),
    title: z.string(),
    creator: z.string(),
    url: z.string().url(),
    start: z.number().nonnegative().optional(),
    description: z.string(),
    /** What to look for while watching. */
    watchFor: z.array(z.string()).default([]),
    /** Date the link was last checked. */
    verified: z.string()
  })
])
export const LessonSchema = z.object({
  id,
  title: z.string(),
  summary: z.string(),
  minutes: z.number().int().positive(),
  /** Puzzle theme to practice afterward. */
  practice: z.string().optional(),
  steps: z.array(StepSchema).min(1)
})
export const CourseSchema = z.object({
  id,
  title: z.string(),
  kind: z.enum(['interactive', 'video']),
  order: z.number(),
  level: z.string(),
  summary: z.string(),
  lessons: z.array(LessonSchema).min(1)
})
export type Step = z.infer<typeof StepSchema>
export type Lesson = z.infer<typeof LessonSchema>
export type Course = z.infer<typeof CourseSchema>

export function youtubeId(url: string): string | null {
  const u = new URL(url)
  return u.hostname.endsWith('youtube.com') ? u.searchParams.get('v') : null
}

/** Chess mistakes in a course: illegal positions, moves or replies. Empty when it is sound. */
export function checkCourse(course: Course): string[] {
  const errors: string[] = []
  for (const lesson of course.lessons)
    lesson.steps.forEach((s, i) => {
      const at = `${course.id}/${lesson.id} step ${i + 1}`
      const attempt = (what: string, fn: () => void) => {
        try { fn() } catch (e) { errors.push(`${at}: ${what}: ${(e as Error).message}`) }
      }
      if (s.type === 'video') { if (!youtubeId(s.url)) errors.push(`${at}: not a YouTube watch link`); return }
      if (s.fen) attempt('position', () => new Chess(s.fen))
      if (s.type === 'choice' && s.answer >= s.options.length) errors.push(`${at}: answer is out of range`)
      if (s.type === 'move') {
        if (s.line.length % 2 === 0) errors.push(`${at}: the line must end with the learner's move`)
        attempt('line', () => { const g = new Chess(s.fen); s.line.forEach((m) => g.move(m)) })
        for (const m of [...s.accept, ...Object.keys(s.wrong)]) attempt(`move ${m}`, () => new Chess(s.fen).move(m))
        const last = s.line[s.line.length - 1]
        attempt('mate sign', () => {
          const g = new Chess(s.fen)
          s.line.forEach((m) => g.move(m))
          if (g.isCheckmate() !== last.endsWith('#')) throw new Error(`${last} should ${g.isCheckmate() ? '' : 'not '}end with #`)
        })
      }
    })
  return errors
}
