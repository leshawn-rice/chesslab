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

/** Lets a step say `after: 1. e4 e5 2. Nf3` instead of spelling out the position. */
function resolveAfter(raw: unknown, ctx: z.RefinementCtx): unknown {
  if (!raw || typeof raw !== 'object' || !('after' in raw)) return raw
  const { after, ...step } = raw as { after: unknown; fen?: string }
  try {
    const g = new Chess(step.fen)
    for (const m of String(after).split(/\s+/).filter((t) => t && !/^\d+\.+$/.test(t))) g.move(m)
    return { ...step, fen: g.fen() }
  } catch (e) {
    ctx.addIssue({ code: 'custom', message: `after: ${(e as Error).message}` })
    return z.NEVER
  }
}

export const StepSchema = z.preprocess(resolveAfter, z.discriminatedUnion('type', [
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
    /** What to say after each of the learner's moves except the last. */
    notes: z.array(z.string()).default([]),
    /** No other move is nearly as good. Checked by scripts/check-lessons.mjs. */
    only: z.boolean().default(false),
    hint: z.string(),
    /** Specific replies to likely wrong first moves. */
    wrong: z.record(z.string(), z.string()).default({}),
    explain: z.string()
  }),
  z.object({ type: z.literal('choice'), prompt: z.string(), ...diagram, options: z.array(z.string()).min(2), answer: z.number().int().nonnegative(), explain: z.string() }),
  z.object({ type: z.literal('play'), prompt: z.string(), fen: z.string(), goal: z.enum(['mate', 'promote', 'draw']),
    /** For a draw: how many moves the learner has to hold out. */
    moves: z.number().int().positive().default(12),
    hint: z.string() }),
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
]))

export const AREAS = ['basics', 'tactics', 'openings', 'middlegame', 'strategy', 'endgames'] as const
const rating = z.tuple([z.number(), z.number()])
export const LessonSchema = z.object({
  id,
  title: z.string(),
  summary: z.string(),
  minutes: z.number().int().positive(),
  /** Puzzle theme to practice afterward. */
  practice: z.string().optional(),
  /** Everything else the lesson trains, such as rookEndgame or outpost. */
  themes: z.array(z.string()).default([]),
  /** Id of a position in content/practice to play out against the computer afterward. */
  playOut: id.optional(),
  /** Ratings the lesson suits, when narrower than the course. */
  rating: rating.optional(),
  steps: z.array(StepSchema).min(1)
})
export const CourseSchema = z.object({
  id,
  title: z.string(),
  kind: z.enum(['interactive', 'video']),
  order: z.number(),
  level: z.string(),
  area: z.enum(AREAS),
  /** Ratings the course suits. */
  rating,
  summary: z.string(),
  lessons: z.array(LessonSchema).min(1)
})
export type Step = z.infer<typeof StepSchema>
export type Lesson = z.infer<typeof LessonSchema>
export type Course = z.infer<typeof CourseSchema>

/** Unfinished lessons first, then the closest in level, for a weak theme (a puzzle theme or a lesson theme) or a whole area. */
export function recommendLessons(courses: Course[], want: { theme?: string; area?: Course['area']; rating: number }, done: (lessonId: string) => boolean = () => false): { course: Course; lesson: Lesson }[] {
  const distance = ([min, max]: [number, number]) => Math.max(min - want.rating, want.rating - max, 0)
  return courses
    .filter((c) => !want.area || c.area === want.area)
    .flatMap((course) => course.lessons.map((lesson) => ({ course, lesson })))
    .filter(({ lesson }) => !want.theme || lesson.practice === want.theme || lesson.themes.includes(want.theme))
    .sort((a, b) => Number(done(a.lesson.id)) - Number(done(b.lesson.id)) || distance(a.lesson.rating ?? a.course.rating) - distance(b.lesson.rating ?? b.course.rating) || a.course.order - b.course.order)
}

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
        if (s.notes.length > (s.line.length - 1) / 2) errors.push(`${at}: more notes than moves`)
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
