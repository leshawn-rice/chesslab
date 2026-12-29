// The training plan for one week: one thing to work on, the reason, and a few things to do that ChessLab already has.
// It works on the same thing as the advice on the Statistics page. What is done is always counted from saved activity.
import { z } from 'zod'
import { recommendLessons, type Course, type Lesson } from './content'
import { AREAS, type Area, type Attempt } from './insights'
import { knows, type Placement } from './placement'
import { compareRates, differsOf, FEWEST_GAMES, FEWEST_TO_COMPARE, type Compared, type Part, type Stats } from './stats'
import type { PlayedGame } from './results'
import { rateChange, rateOf } from './rates'
import { describeDetail, movesIn, type DetailKey } from './weakness'

/** What the person would like to work on. By default their results decide. */
export const GOALS = { auto: 'What my results show', tactics: 'Spotting tactics', safety: 'Keeping pieces safe', mates: 'Finding checkmate', opening: 'Openings', middlegame: 'Middlegames', endgame: 'Endgames' } as const
export type WeekGoal = keyof typeof GOALS
/** Minutes in a week. */
export const BUDGETS: [number, string][] = [[30, '30 min'], [60, '1 hour'], [120, '2 hours'], [240, '4 hours']]
/** The days of a week as a plan counts them, from Monday. */
export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const
/** Minutes that "Add a little more" adds. */
export const MORE = 30

const Kind = z.enum(['practice', 'positions', 'lines', 'lesson', 'game', 'mistakes', 'due'])
const ItemSchema = z.object({ id: z.string().max(100), kind: Kind, title: z.string().max(200), why: z.string().max(300), to: z.string().regex(/^\/(practice|lesson|play|learn)/).max(200), target: z.number().int().min(1).max(200), minutes: z.number().min(0).max(1000) })
const MOST_WEEKS = 104
const PastSchema = z.object({ from: z.iso.datetime(), until: z.iso.datetime(), key: z.string().max(60), title: z.string().max(200), done: z.number(), of: z.number() })
export const WeekSchema = z.object({
  /** What was done from here on counts. The plan ends before `until`. */
  from: z.iso.datetime(), until: z.iso.datetime(),
  minutes: z.number().int().min(30).max(2000),
  goal: z.enum(Object.keys(GOALS) as [WeekGoal, ...WeekGoal[]]),
  focus: z.object({ key: z.string().max(60), title: z.string().max(200), why: z.string().max(600), /** The week before worked on the same thing. */ again: z.boolean().default(false), /** The numbers behind it. */ facts: z.array(z.string().max(400)).max(8).default([]) }),
  /** Days without practice, from 0 for Monday. */
  rest: z.array(z.number().int().min(0).max(6)).max(6).default([]),
  /** What earlier weeks worked on, oldest first. */
  history: z.array(PastSchema).max(MOST_WEEKS).default([]),
  /** When new results changed what this plan works on. */
  changed: z.iso.datetime().optional(),
  items: z.array(ItemSchema).max(40),
  last: z.object({ done: z.number(), of: z.number() }).optional()
})
export type WeekPlan = z.infer<typeof WeekSchema>
export type WeekItem = z.infer<typeof ItemSchema>
export function readWeek(saved: string | undefined): WeekPlan | null {
  if (!saved) return null
  try { return WeekSchema.parse(JSON.parse(saved)) } catch { return null }
}

/** Today's part of the week. */
export interface Today { rest: boolean; /** Minutes for today, rounded to five. */ minutes: number; /** How many of them are left. */ left: number; /** The next training day after today, when this plan has one. */ next: string | null }
export interface WeekView extends Omit<WeekPlan, 'items' | 'history'> {
  items: (WeekItem & { done: number; /** What the results so far changed. */ note?: string })[]
  /** About how long the rest takes. */
  left: number
  today: Today
  cycles: Cycle[]
}
export interface WeekChange { minutes?: number; goal?: WeekGoal; more?: true; rest?: number[] }

export interface WeekFacts {
  now: Date
  /** The Statistics page's numbers for 30 days, and for all time in case those are too few. */
  recent: Stats
  all: () => Stats
  placement: Placement | null
  courses: Course[]
  lessons: Record<string, { done: boolean }>
  attempts: Attempt[]
  /** Finished games played here, and practice positions with their area. */
  games: { id: string; at: string; drill: string | null; /** The person went through its review. */ reviewed: boolean }[]
  /** Every whole game with its findings, oldest first. Only needed to compare the weeks. */
  studied?: PlayedGame[]
  mistakesDue: number
  linesDue: number
}

const DAY = 86400000
export function monday(d: Date): Date { return new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)) }
const nextMonday = (d: Date, weeks = 1) => { const m = monday(d); return new Date(m.getFullYear(), m.getMonth(), m.getDate() + 7 * weeks) }

/** Lessons still to do, in course order. Those the placement showed to be known come last. */
export function lessonsAhead(courses: Course[], done: (id: string) => boolean, placement: Placement | null): { course: Course; lesson: Lesson }[] {
  const undone = courses.filter((c) => c.kind === 'interactive').flatMap((course) => course.lessons.map((lesson) => ({ course, lesson }))).filter(({ lesson }) => !done(lesson.id))
  const known = (x: { course: Course; lesson: Lesson }) => knows(placement, x.course, x.lesson)
  return [...undone.filter((x) => !known(x)), ...undone.filter(known)]
}

const TITLES: Partial<Record<string, string>> = { lead: 'Winning endgames when you are ahead' }
const titleOf = (key: string): string => TITLES[key] ?? (key.startsWith('detail:') ? describeDetail(key.slice(7) as DetailKey).label : AREAS[key.slice(5) as Area].label)

/**
 * What stands out most: from the last 30 days, or from all games when those are too few. Statistics, Practice and the plan for the
 * week all name this first. Null `advice.focus` means that nothing stands out, and null altogether that there are too few games.
 */
export function standsOut(recent: Stats, all: () => Stats): { stats: Stats; older: boolean } | null {
  if (recent.reviewed >= FEWEST_GAMES) return { stats: recent, older: false }
  const stats = all()
  return stats.reviewed >= FEWEST_GAMES ? { stats, older: true } : null
}
/** The same for the Practice page. */
export interface First { key: string; title: string; text: string; /** The numbers behind it. */ why: string[]; action: { label: string; to: string } | null }
export function firstOf(recent: Stats, all: () => Stats): First | null {
  const { stats, older } = standsOut(recent, all) ?? {}
  const a = stats?.advice
  return a?.focus ? { key: a.focus, title: titleOf(a.focus), text: a.text + (older ? OLDER : ''), why: a.why, action: a.action } : null
}
const OLDER = ' There are few games from the last 30 days, so this looks at all of them.'

/** What to work on, and the reason. */
export function focusOf(f: WeekFacts, goal: WeekGoal): WeekPlan['focus'] {
  if (goal !== 'auto') return { key: `area:${goal}`, title: AREAS[goal].label, why: 'You chose this goal.', again: false, facts: [] }
  const found = standsOut(f.recent, f.all)
  if (found) {
    const s = found.stats, older = found.older ? OLDER : ''
    return s.advice.focus
      ? { key: s.advice.focus, title: titleOf(s.advice.focus), why: s.advice.text + older, again: false, facts: s.advice.why }
      : { key: 'steady', title: 'A bit of everything', why: `No clear weak spot stands out in ${s.reviewed} analyzed games, so this week mixes everything.${older}`, again: false, facts: [] }
  }
  const { reviewed } = f.all()
  const few = `The plan needs at least ${FEWEST_GAMES} analyzed games to see what goes wrong, and there ${reviewed === 1 ? 'is 1' : `are ${reviewed}`} so far.`
  const p = f.placement
  const start = p?.rating ? `Until then it starts from your placement, at about ${p.rating}${p.missed.length ? ', with a few rules to go over' : ''}.` : 'Until then it goes through the lessons in order.'
  return { key: 'start', title: p?.missed.length ? 'The rules you were unsure of' : 'A good start', why: `${few} ${start}`, again: false, facts: [] }
}

const inWeek = (p: Pick<WeekPlan, 'from' | 'until'>) => ({ at }: { at: string }) => at >= p.from && at < p.until
const isPuzzle = (a: Attempt) => a.kind === 'puzzle' || a.kind === 'review'

/** Answers that count toward an item, oldest first. */
function answersFor(item: Pick<WeekItem, 'kind'>, p: Pick<WeekPlan, 'from' | 'until' | 'focus'>, attempts: Attempt[]): Attempt[] {
  const mine = attempts.filter(inWeek(p)).sort((a, b) => a.at.localeCompare(b.at))
  const { key } = p.focus
  if (item.kind === 'practice') {
    if (key.startsWith('detail:')) {
      const { theme } = describeDetail(key.slice(7) as DetailKey)
      // These sessions also bring back the person's own mistakes.
      return mine.filter((a) => a.kind === 'mistake' || (isPuzzle(a) && !!theme && a.themes.includes(theme)))
    }
    if (key.startsWith('area:')) return mine.filter((a) => isPuzzle(a) && a.themes.some((t) => AREAS[key.slice(5) as Area].themes.includes(t)))
    return mine.filter((a) => isPuzzle(a) || a.kind === 'mistake')
  }
  if (item.kind === 'mistakes') return mine.filter((a) => a.kind === 'mistake')
  return mine.filter((a) => a.kind === 'opening')
}

/** Fewer right than this share means the idea needs more time. */
const SHAKY = 0.6
const EXTRA = 5

type Done = Pick<WeekFacts, 'attempts' | 'games' | 'lessons'>
const weekday = (d: Date) => (d.getDay() + 6) % 7
/** Shares what is left out over the training days that are left. What was done today counts toward today. */
function todayOf(p: WeekPlan, f: Done & Pick<WeekFacts, 'now'>, left: number): Today {
  const start = new Date(f.now.getFullYear(), f.now.getMonth(), f.now.getDate()), from = start.toISOString()
  const days: Date[] = []
  for (let d = start; d.toISOString() < p.until; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) if (!p.rest.includes(weekday(d))) days.push(d)
  const rest = p.rest.includes(weekday(start)), next = days.find((d) => d > start)
  // A lesson does not say when it was finished, but its last answer does.
  const now = new Set(f.attempts.filter((a) => a.kind === 'lesson' && a.at >= from).map((a) => a.ref.split(':')[0]))
  const lessons = Object.fromEntries(Object.entries(f.lessons).filter(([id]) => !now.has(id)))
  const morning = leftOf(itemsOf(p, { attempts: f.attempts.filter((a) => a.at < from), games: f.games.filter((g) => g.at < from), lessons }))
  const share = rest || !days.length ? 0 : morning / days.length
  const five = (n: number) => (n < 1 ? 0 : Math.max(5, Math.round(n / 5) * 5))
  return { rest, minutes: five(share), left: rest ? 0 : five(Math.min(left, share - Math.max(0, morning - left))), next: next ? WEEKDAYS[weekday(next)] : null }
}

/** Mistakes of one area out of the person's own moves. How many chances there were for these is not known. */
function areaRates(games: Parameters<typeof compareRates>[0], area: Area, since: string): Compared {
  const base = compareRates(games, [], since), before = games.filter((g) => g.game.createdAt < since).slice(-base.games.before), after = games.filter((g) => g.game.createdAt >= since).slice(-base.games.after)
  const rate = (list: typeof games) => rateOf(list.reduce((n, g) => n + g.found.slips.filter((s) => s.area === area).length, 0), movesIn(list))
  const [b, a] = [base.games.before ? rate(before) : rateOf(0, 0), base.games.after ? rate(after) : rateOf(0, 0)]
  const part: Part = { kind: 'allowed', before: b, after: a, change: base.games.before >= FEWEST_TO_COMPARE && base.games.after >= FEWEST_TO_COMPARE && b.count + a.count >= 6 ? rateChange(b, a, 0.01) : null }
  return { ...base, parts: [part] }
}

/** Weeks in a row that worked on the same thing. */
export interface Cycle { title: string; from: string; until: string; weeks: number; done: number; of: number
  /** How often it went wrong in games before and since. Null when that cannot be counted. */
  games: Compared | null
  differs: string[] }
const MOST_CYCLES = 12
/** What the weeks worked on, newest first, and what the games say about each. */
export function cyclesOf(p: WeekPlan, f: Done & Pick<WeekFacts, 'studied'>): Cycle[] {
  const items = itemsOf(p, f), groups: (typeof p.history)[] = []
  for (const w of [...p.history, { from: p.from, until: p.until, key: p.focus.key, title: p.focus.title, done: items.filter((i) => i.done >= i.target).length, of: items.length }]) {
    const last = groups.at(-1)?.at(-1)
    if (last?.key === w.key && Date.parse(w.from) - Date.parse(last.until) < 8 * DAY) groups.at(-1)!.push(w)
    else groups.push([w])
  }
  const studied = (f.studied ?? []).filter((g): g is Parameters<typeof compareRates>[0][number] => !!g.found)
  return groups.slice(-MOST_CYCLES).reverse().map((g) => {
    const { key, title, from } = g[0], sum = (k: 'done' | 'of') => g.reduce((n, w) => n + w[k], 0)
    const games = !studied.length ? null : key.startsWith('detail:') ? compareRates(studied, [key.slice(7) as DetailKey], from) : key.startsWith('area:') ? areaRates(studied, key.slice(5) as Area, from) : null
    return { title, from, until: g.at(-1)!.until, weeks: g.length, done: sum('done'), of: sum('of'), games, differs: games?.parts.some((x) => x.change) ? differsOf(studied, from) : [] }
  })
}

export function viewWeek({ history, ...p }: WeekPlan, f: Done & Pick<WeekFacts, 'now' | 'studied'>): WeekView {
  const plan = { ...p, history }, items = itemsOf(plan, f), left = leftOf(items)
  return { ...p, items, left: Math.round(left), today: todayOf(plan, f, left), cycles: cyclesOf(plan, f) }
}
const leftOf = (items: WeekView['items']) => items.reduce((n, i) => n + (i.minutes * (i.target - i.done)) / i.target, 0)
function itemsOf(p: WeekPlan, f: Done): WeekView['items'] {
  const games = f.games.filter(inWeek(p))
  return p.items.map((item): WeekView['items'][number] => {
    const each = item.minutes / item.target
    const at = (done: number, more: Partial<WeekItem> & { note?: string } = {}) => { const target = more.target ?? item.target; return { ...item, ...more, minutes: each * target, done: Math.min(done, target) } }
    if (item.kind === 'lesson') return at(f.lessons[item.id.slice(7)]?.done ? 1 : 0)
    if (item.kind === 'game') {
      const whole = games.filter((g) => !g.drill), open = whole.filter((g) => !g.reviewed).sort((a, b) => b.at.localeCompare(a.at)), done = whole.length - open.length
      return at(done, open.length && done < item.target ? { to: `/review/${open[0].id}`, note: open.length === 1 ? 'You played a game that you have not reviewed yet.' : `You played ${open.length} games that you have not reviewed yet.` } : {})
    }
    if (item.kind === 'positions') return at(games.filter((g) => g.drill === (p.focus.key === 'area:middlegame' ? 'middlegame' : 'endgame')).length)
    const answers = answersFor(item, p, f.attempts)
    if (item.kind !== 'practice' || answers.length < item.target) return at(answers.length)
    const right = answers.slice(0, item.target).filter((a) => a.ok).length
    return right / item.target < SHAKY
      ? at(answers.length, { target: item.target + EXTRA, note: `You got ${right} of the first ${item.target} right, so here are ${EXTRA} more.` })
      : at(answers.length, { note: `${right} of the first ${item.target} right.` })
  })
}

type Offer = Omit<WeekItem, 'target' | 'minutes'> & { step: number; minutes: number; most: number }

/** Adds things to do until the time is used up. Taking turns keeps even a short week varied. */
function fill(items: WeekItem[], minutes: number, p: Pick<WeekPlan, 'from' | 'until' | 'focus'>, f: WeekFacts): WeekItem[] {
  const { key } = p.focus
  const out = items.map((i) => ({ ...i }))
  const done = (kind: WeekItem['kind']) => answersFor({ kind }, p, f.attempts).length
  const area = key.startsWith('area:') ? (key.slice(5) as Area) : null, detail = key.startsWith('detail:') ? (key.slice(7) as DetailKey) : null
  const own = detail && !describeDetail(detail).theme

  const practice: Offer =
    key === 'lead' ? { id: 'practice', kind: 'positions', title: 'Win or hold endgame positions', why: 'Played out against Stockfish.', to: '/practice/positions?kind=endgame', step: 2, minutes: 14, most: 8 }
    : area === 'middlegame' ? { id: 'practice', kind: 'positions', title: 'Play out middlegame positions', why: 'Against a bot near your level, with a plan to follow.', to: '/practice/positions?kind=middlegame', step: 1, minutes: 15, most: 4 }
    : area === 'opening' ? { id: 'practice', kind: 'lines', title: 'Practice opening lines', why: 'From the trainer or your own repertoire.', to: '/practice/openings', step: 3, minutes: 9, most: 12 }
    : { id: 'practice', kind: 'practice', step: 10, minutes: 12, most: own ? 10 : 40,
        title: own ? 'Try your own mistakes again' : area || detail ? `Practice: ${p.focus.title}` : 'Solve puzzles at your level',
        why: detail ? 'Your own mistakes first, then puzzles with the same idea.' : area ? 'Puzzles with this idea.' : 'The daily session picks them for you.',
        to: detail ? `/practice/session?mode=weak&detail=${detail}` : area ? `/practice/session?mode=weak&area=${area}` : '/practice/session?mode=daily' }
  const offers: Offer[] = [practice]
  offers.push({ id: 'game', kind: 'game', title: 'Play a game, then review it', why: 'Your games show whether the practice helps.', to: '/play', step: 1, minutes: 20, most: 20 })
  // The sessions for one pattern and the daily one bring mistakes back already.
  const due = Math.min(20, f.mistakesDue + done('mistakes'))
  if (area || key === 'lead') if (due) offers.push({ id: 'mistakes', kind: 'mistakes', title: 'Fix mistakes from your games', why: 'You had a much better move in these.', to: '/practice/session?mode=mistakes', step: Math.min(5, due), minutes: Math.min(5, due) * 1.4, most: due })
  const lines = Math.min(12, f.linesDue + (area === 'opening' ? 0 : done('due')))
  if (area !== 'opening' && lines) offers.push({ id: 'due', kind: 'due', title: 'Repeat opening lines that are due', why: 'So that they stay with you.', to: '/practice/openings', step: Math.min(3, lines), minutes: Math.min(3, lines) * 2, most: lines })

  // A lesson on the subject first, and then the next one in order.
  const isDone = (id: string) => !!f.lessons[id]?.done
  const rating = f.placement?.rating ?? (f.recent.reviewed ? 1000 : 0)
  const near = ({ course, lesson }: { course: Course; lesson: Lesson }) => { const [low, high] = lesson.rating ?? course.rating; return low <= rating + 200 && high >= rating - 200 }
  const interactive = f.courses.filter((c) => c.kind === 'interactive')
  const themes = detail ? [describeDetail(detail).theme].filter((t) => t !== null) : area ? [...AREAS[area].themes, ...(AREAS[area].lessons ?? [])] : []
  const subject = area === 'opening' ? 'openings' : area === 'middlegame' ? 'middlegame' : area === 'endgame' || key === 'lead' ? 'endgames' : undefined
  const about = [...(subject ? recommendLessons(interactive, { area: subject, rating }) : []), ...themes.flatMap((theme) => recommendLessons(interactive, { theme, rating }))]
    .filter((x) => !isDone(x.lesson.id) && near(x)).map(({ lesson }) => ({ lesson, why: `About ${p.focus.title.toLowerCase()}.` }))
  const missed = key === 'start' ? (f.placement?.missed ?? []) : []
  const ahead = lessonsAhead(f.courses, isDone, f.placement).map(({ course, lesson }) => ({ lesson, why: missed.includes(lesson.id) ? 'The placement showed that this is worth a look.' : `Next in ${course.title}.` }))
  const lesson = (): Offer | null => {
    const had = new Set(out.map((i) => i.id)), free = (x: { lesson: Lesson }) => !had.has(`lesson:${x.lesson.id}`)
    const n = out.filter((i) => i.kind === 'lesson').length
    if (n >= 6) return null
    const x = (n % 2 ? undefined : about.find(free)) ?? ahead.filter((a) => missed.includes(a.lesson.id)).find(free) ?? ahead.find(free)
    return x ? { id: `lesson:${x.lesson.id}`, kind: 'lesson', title: x.lesson.title, why: x.why, to: `/lesson/${x.lesson.id}`, step: 1, minutes: Math.max(5, Math.min(15, x.lesson.steps.length)), most: 1 } : null
  }

  let room = minutes
  for (let round = 0; round < 12; round++) {
    let added = false
    // Beginners start with the lesson, and everyone else with the thing to work on.
    const turn = key === 'start' ? [lesson, ...offers] : [offers[0], lesson, ...offers.slice(1)]
    for (const t of turn) {
      const o = typeof t === 'function' ? t() : t
      if (!o) continue
      const had = out.find((i) => i.id === o.id)
      if (o.minutes > room || (had?.target ?? 0) >= o.most) continue
      room -= o.minutes
      added = true
      const step = Math.min(o.step, o.most - (had?.target ?? 0))
      if (had) { had.target += step; had.minutes += o.minutes } else { const { step: _s, most: _m, ...rest } = o; out.push({ ...rest, target: step }) }
    }
    if (!added) break
  }
  return out
}

function build(f: WeekFacts, base: Pick<WeekPlan, 'from' | 'until' | 'minutes' | 'goal' | 'last' | 'changed' | 'rest' | 'history'>, focus: WeekPlan['focus'], before?: WeekPlan): WeekPlan {
  // Lessons already finished this week stay, so that changing the plan never takes work away.
  const kept = (before?.items ?? []).filter((i) => i.kind === 'lesson' && f.lessons[i.id.slice(7)]?.done)
  const plan = { ...base, focus }
  return { ...plan, items: fill(kept, Math.max(0, base.minutes - kept.reduce((n, i) => n + i.minutes, 0)), plan, f) }
}

/** The plan as it should be now: the saved one, one that follows new results, or one for a new week. */
export function planWeek(saved: WeekPlan | null, f: WeekFacts, change: WeekChange = {}): WeekPlan {
  const now = f.now.toISOString()
  // A clock that was set back must not keep a plan from the future.
  let plan = saved && saved.from <= new Date(f.now.getTime() + DAY).toISOString() ? saved : null
  if (!plan || plan.until <= now) {
    const goal = saved?.goal ?? 'auto', minutes = saved?.minutes ?? 60
    const start = monday(f.now), old = plan && { ...plan, items: itemsOf(plan, f) }, lastWeek = !!old && old.until === start.toISOString()
    const count = old && { done: old.items.filter((i) => i.done >= i.target).length, of: old.items.length }
    const focus = focusOf(f, goal)
    // Someone who starts late in a week gets the next one as well.
    const short = nextMonday(f.now).getTime() - f.now.getTime() < 3 * DAY
    plan = build(f, {
      from: plan ? start.toISOString() : now, until: nextMonday(f.now, !plan && short ? 2 : 1).toISOString(), minutes, goal,
      rest: saved?.rest ?? [], history: old ? [...old.history, { from: old.from, until: old.until, key: old.focus.key, title: old.focus.title, ...count! }].slice(-MOST_WEEKS) : (saved?.history ?? []),
      last: lastWeek ? count! : undefined
    }, { ...focus, again: lastWeek && goal === 'auto' && focus.key === old.focus.key && !['steady', 'start'].includes(focus.key) })
  }
  if (change.rest) {
    plan = { ...plan, rest: [...new Set(change.rest)].sort() }
  } else if (change.minutes || change.goal) {
    const goal = change.goal ?? plan.goal, minutes = change.minutes ?? plan.minutes
    const focus = goal === plan.goal ? plan.focus : focusOf(f, goal)
    plan = build(f, { from: plan.from, until: plan.until, minutes, goal, last: plan.last, rest: plan.rest, history: plan.history }, focus, plan)
  } else if (change.more) {
    plan = { ...plan, items: fill(plan.items, MORE, plan, f) }
  } else {
    const focus = focusOf(f, plan.goal), view = viewWeek(plan, f)
    const practice = view.items.find((i) => i.id === 'practice')
    if (focus.key === plan.focus.key) plan = { ...plan, focus: { ...focus, again: plan.focus.again } }
    // New results may change the plan, but not once the person has started on it.
    else if (!practice?.done) plan = build(f, { from: plan.from, until: plan.until, minutes: plan.minutes, goal: plan.goal, last: plan.last, rest: plan.rest, history: plan.history, changed: now }, focus, plan)
  }
  return plan
}
