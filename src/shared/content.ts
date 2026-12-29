import { Chess } from 'chess.js'
import { z } from 'zod'
import { holds, SHOWN_BY, Structure } from './structure.ts'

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

/** What a master game may stop to ask, and the heading of each question. */
export const STOP_KINDS = {
  move: 'What would you play?',
  threat: 'What is the opponent threatening?',
  piece: 'Which piece is poorly placed?',
  tension: 'Exchange, or keep the tension?',
  plan: 'What is the right plan?',
  why: 'Why this move?'
} as const
const StopSchema = z.object({
  /** The move in the game, such as "15. Qh3" or "10... Nxc3". The question comes before it is played, or right after it for "why". */
  at: z.string().regex(/^\d+\.(\.\.)? \S+$/),
  ask: z.enum(Object.keys(STOP_KINDS) as [keyof typeof STOP_KINDS, ...(keyof typeof STOP_KINDS)[]]),
  prompt: z.string(),
  arrows: diagram.arrows,
  highlight: diagram.highlight,
  /** Answers to pick from. A "move" question has none: it is answered on the board. */
  options: z.array(z.string()).default([]),
  answer: z.number().int().nonnegative().default(0),
  hint: z.string().optional(),
  /** Other moves that are as good as the one in the game. */
  accept: z.array(z.string()).default([]),
  /** No other move is nearly as good. Checked by scripts/check-lessons.mjs. */
  only: z.boolean().default(false),
  /** The move in the game was not the best one. Without this, scripts/check-lessons.mjs reports it. */
  human: z.boolean().default(false),
  wrong: z.record(z.string(), z.string()).default({}),
  explain: z.string()
})

export const StepSchema = z.preprocess(resolveAfter, z.discriminatedUnion('type', [
  z.object({ type: z.literal('text'), title: z.string().optional(), md: z.string(), ...diagram, shows: z.array(z.string()).default([]) }),
  z.object({
    type: z.literal('move'),
    prompt: z.string(),
    ...diagram,
    fen: z.string(),
    /** Learner's move, reply, learner's move... in SAN. */
    line: z.array(z.string()).min(1),
    /** Other first moves with the same idea, such as castling to the other side. They finish the step. */
    accept: z.array(z.string()).default([]),
    /** First moves that are good, but not what the step teaches. The learner hears so, and looks again. */
    good: z.array(z.string()).default([]),
    /** What to say after each of the learner's moves except the last. */
    notes: z.array(z.string()).default([]),
    /** No other move is nearly as good. Checked by scripts/check-lessons.mjs. */
    only: z.boolean().default(false),
    hint: z.string(),
    /** Specific replies to likely wrong first moves. */
    wrong: z.record(z.string(), z.string()).default({}),
    /** What is true of the position before the first move, such as "isolated d5". Checked by checkCourse; see structure.ts for the words. */
    shows: z.array(z.string()).default([]),
    /** What is true once the line has been played. */
    leads: z.array(z.string()).default([]),
    explain: z.string()
  }),
  z.object({ type: z.literal('choice'), prompt: z.string(), ...diagram, options: z.array(z.string()).min(2), answer: z.number().int().nonnegative(), shows: z.array(z.string()).default([]), explain: z.string() }),
  z.object({ type: z.literal('play'), prompt: z.string(), fen: z.string(), goal: z.enum(['mate', 'promote', 'draw']),
    /** For a draw: how many moves the learner has to hold out. */
    moves: z.number().int().positive().default(12),
    hint: z.string() }),
  /** A whole game to play through, which stops to ask questions. */
  z.object({
    type: z.literal('game'),
    white: z.string(),
    black: z.string(),
    event: z.string(),
    result: z.enum(['1-0', '0-1', '1/2-1/2']),
    /** How it ended, such as "Black resigned." */
    ending: z.string(),
    view: z.enum(['white', 'black']),
    intro: z.string(),
    /** Every move from the start, with comments in braces after the move they are about. */
    moves: z.string(),
    stops: z.array(StopSchema).min(1)
  }),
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
  /** What the learner can do afterward: "Decide when to push ...". Its positions have to show it. */
  objective: z.string().optional(),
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

export type GameStep = Extract<Step, { type: 'game' }>
export interface GameMove { san: string; uci: string; before: string; after: string; note?: string }
export interface GameStop extends z.infer<typeof StopSchema> { ply: number; played: GameMove }

/** The moves of a master game with their comments, and where it stops. Throws if either makes no sense. */
export function readGame(step: Pick<GameStep, 'moves' | 'stops'>): { moves: GameMove[]; stops: GameStop[] } {
  const g = new Chess()
  const moves: GameMove[] = []
  for (const [, note, word] of step.moves.matchAll(/\{([^}]*)\}|(\S+)/g)) {
    if (note !== undefined) {
      if (!moves.length) throw new Error('a comment comes before the first move')
      moves[moves.length - 1].note = note.replace(/\s+/g, ' ').trim()
    } else if (/^\d+\.+$/.test(word)) {
      if (parseInt(word) !== Math.floor(moves.length / 2) + 1) throw new Error(`move number ${word} is out of place`)
    } else {
      const m = g.move(word)
      moves.push({ san: m.san, uci: m.lan, before: m.before, after: m.after })
    }
  }
  const stops = step.stops.map((s) => {
    const [n, san] = s.at.split(' ')
    const i = (parseInt(n) - 1) * 2 + Number(n.endsWith('...'))
    if (moves[i]?.san !== san) throw new Error(`${s.at} is not in the game`)
    return { ...s, played: moves[i], ply: s.ask === 'why' ? i + 1 : i }
  })
  return { moves, stops }
}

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

/** Every position the learner sees in a lesson, including those after each move of an answer. */
export function positionsIn(lesson: Lesson): string[] {
  return lesson.steps.flatMap((s) => {
    try {
      if (s.type === 'game') return readGame(s).moves.map((m) => m.after)
      if (s.type === 'video' || !s.fen) return []
      const g = new Chess(s.fen)
      return [s.fen, ...(s.type === 'move' ? s.line.map((m) => { g.move(m); return g.fen() }) : [])]
    } catch { return [] } // Reported by checkCourse.
  })
}

/** Text that seems to call the position on the board a checkmate or a stalemate. */
const ENDED = /\b(this|that|it|here) is (\*\*)?(checkmate|stalemate)|\b(is|are) (checkmated|stalemated)\b|\b(checkmate|stalemate|mate)\b[^.]*\b(on the board|you (can )?see|shown)\b|\b(on the board|you (can )?see|the board shows)\b[^.]*\b(checkmate|stalemate|mate)\b/i
/** Whether a lesson does what it says: it shows its themes, and one with an objective has exercises that are about it. */
export function checkObjective(lesson: Lesson): string[] {
  const errors: string[] = []
  const seen = positionsIn(lesson)
  if (seen.length) for (const t of lesson.themes) if (SHOWN_BY[t] && !seen.some((f) => SHOWN_BY[t](new Structure(f)))) errors.push(`no position shows its theme ${t}`)
  if (!lesson.objective) return errors
  const moves = lesson.steps.filter((s) => s.type === 'move')
  if (moves.length < 2) errors.push('an objective needs at least two moves to find')
  if (!moves.some((s) => s.shows.length || s.leads.length)) errors.push('no exercise says what its position shows (shows or leads)')
  if (!moves.some((s) => Object.keys(s.wrong).length)) errors.push('no exercise answers a natural wrong move')
  return errors
}

/** Chess mistakes in a course: illegal positions, moves or replies. Empty when it is sound. */
export function checkCourse(course: Course): string[] {
  const errors: string[] = []
  for (const lesson of course.lessons) errors.push(...checkObjective(lesson).map((e) => `${course.id}/${lesson.id}: ${e}`))
  for (const lesson of course.lessons)
    lesson.steps.forEach((s, i) => {
      const at = `${course.id}/${lesson.id} step ${i + 1}`
      const attempt = (what: string, fn: () => void) => {
        try { fn() } catch (e) { errors.push(`${at}: ${what}: ${(e as Error).message}`) }
      }
      if (s.type === 'video') { if (!youtubeId(s.url)) errors.push(`${at}: not a YouTube watch link`); return }
      if (s.type === 'game') {
        attempt('game', () => {
          const { stops } = readGame(s)
          stops.forEach((q, n) => {
            const bad = (why: string) => errors.push(`${at}, question at ${q.at}: ${why}`)
            if (n && q.ply < stops[n - 1].ply) bad('comes after a later one')
            if (n && q.ply === stops[n - 1].ply && stops[n - 1].ask === 'move') bad('comes after the move was asked for')
            // The comment on the move would give the answer away, or say it twice.
            if ((q.ask === 'move' || q.ask === 'why') && q.played.note) bad('the move also has a comment')
            if (q.ask === 'move') {
              if (q.options.length) bad('is answered on the board and needs no options')
              if (!q.hint) bad('has no hint')
              for (const m of [...q.accept, ...Object.keys(q.wrong)]) attempt(`question at ${q.at}`, () => new Chess(q.played.before).move(m))
            } else if (q.options.length < 2 || q.answer >= q.options.length) bad('needs options and an answer among them')
          })
        })
        return
      }
      if (s.fen) attempt('position', () => {
        const g = new Chess(s.fen), waiting = g.turn() === 'w' ? 'b' : 'w'
        // Engines refuse such a position, and it cannot come up in a game.
        if (g.isAttacked(g.findPiece({ type: 'k', color: waiting })[0], g.turn())) throw new Error('the side not to move is in check')
      })
      if (s.type !== 'play') for (const claim of s.shows) attempt('shows', () => {
        if (!s.fen) throw new Error(`"${claim}" needs a position`)
        if (!holds(s.fen, claim)) throw new Error(`the position does not have "${claim}"`)
      })
      if ((s.type === 'text' || s.type === 'choice') && s.fen && ENDED.test(s.type === 'text' ? s.md : `${s.prompt}\n${s.explain}`) && !s.shows.some((c) => /\b(check|stale)mate$/.test(c)))
        errors.push(`${at}: it speaks of a checkmate or stalemate on the board, so it needs shows: [checkmate], [stalemate] or the same with "not"`)
      if (s.type === 'move' && s.leads.length) attempt('leads', () => {
        const g = new Chess(s.fen)
        s.line.forEach((m) => g.move(m))
        for (const claim of s.leads) if (!holds(g.fen(), claim)) throw new Error(`the line does not end with "${claim}"`)
      })
      // [Trade it, even for a bishop] without quotes is two answers in YAML.
      if (s.type === 'choice' && /^["'(]*[A-Z]/.test(s.options[0])) for (const o of s.options) if (/^[a-z]/.test(o) && !/^[a-h][1-8x]/.test(o)) errors.push(`${at}: "${o}" looks like the rest of the answer before it. Put answers with a comma in quotes`)
      if (s.type === 'choice' && s.answer >= s.options.length) errors.push(`${at}: answer is out of range`)
      if (s.type === 'move') {
        if (s.notes.length > (s.line.length - 1) / 2) errors.push(`${at}: more notes than moves`)
        if (s.line.length % 2 === 0) errors.push(`${at}: the line must end with the learner's move`)
        attempt('line', () => { const g = new Chess(s.fen); s.line.forEach((m) => g.move(m)) })
        for (const m of [...s.accept, ...s.good, ...Object.keys(s.wrong)]) attempt(`move ${m}`, () => new Chess(s.fen).move(m))
        for (const m of s.good) if (m === s.line[0] || s.accept.includes(m) || m in s.wrong) errors.push(`${at}: ${m} is listed as good and as something else`)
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
