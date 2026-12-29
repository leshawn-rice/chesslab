import { describe, expect, it } from 'vitest'
import type { Attempt } from '@shared/insights'
import type { Placement } from '@shared/placement'
import type { Stats } from '@shared/stats'
import { firstOf, GOALS, monday, planWeek, readWeek, viewWeek, type WeekFacts, type WeekGoal, type WeekPlan } from '@shared/week'
import { cleared, readBackup, writeBackup } from '../src/main/backup'
import { loadCourses } from '../src/main/content'
import { Trainer } from '../src/main/practice'
import { Store } from '../src/main/store'

const { courses } = loadCourses('content')
const WED = new Date(2026, 11, 23, 10), later = (hours: number) => new Date(WED.getTime() + hours * 3600000)
const stats = (focus: string | null, reviewed = 12) => ({ reviewed, advice: { text: `You need work on ${focus}.`, why: ['Because.'], action: null, focus } }) as Stats
const placed = (rating: number, missed: string[] = []): Placement => ({ at: '2026-12-01T00:00:00Z', rating, puzzleRating: rating + 200, known: [], missed })
const facts = (over: Partial<WeekFacts> = {}): WeekFacts => ({ now: WED, recent: stats('detail:missed:fork'), all: () => stats(null, 0), placement: placed(1000), courses, lessons: {}, attempts: [], games: [], mistakesDue: 0, linesDue: 0, ...over })
const answers = (n: number, ok: (i: number) => boolean, over: Partial<Attempt> = {}): Attempt[] => Array.from({ length: n }, (_, i) => ({ at: new Date(later(1).getTime() + i * 1000).toISOString(), kind: 'puzzle', ref: `p${i}`, themes: ['fork'], ok: ok(i), rating: 1000, mine: 1000, ...over }))
const item = (p: WeekPlan, f: WeekFacts, id: string) => viewWeek(p, f).items.find((i) => i.id === id)!
const total = (p: WeekPlan) => p.items.reduce((n, i) => n + i.minutes, 0)

const game = (days: number, reviewed = true, drill: string | null = null) => ({ id: `g${days}`, at: later(days).toISOString(), drill, reviewed })
describe('a plan for the week', () => {
  it('works on what the statistics say, with a lesson on it, inside the time', () => {
    const p = planWeek(null, facts({ mistakesDue: 7, linesDue: 2 }))
    expect(p.focus).toMatchObject({ key: 'detail:missed:fork', title: 'Missed forks', why: 'You need work on detail:missed:fork.' })
    expect(p.items[0]).toMatchObject({ id: 'practice', to: '/practice/session?mode=weak&detail=missed:fork', target: 20 })
    const first = p.items.find((i) => i.kind === 'lesson')!, lesson = courses.flatMap((c) => c.lessons).find((l) => `lesson:${l.id}` === first.id)!
    expect([lesson.practice, ...lesson.themes]).toContain('fork')
    expect(p.items.map((i) => i.kind)).toEqual(expect.arrayContaining(['practice', 'lesson', 'game', 'due']))
    expect(total(p)).toBeGreaterThan(40)
    expect(total(p)).toBeLessThanOrEqual(60)
    expect(monday(new Date(p.until)).toISOString()).toBe(p.until)
    expect(readWeek(JSON.stringify(p))).toEqual(JSON.parse(JSON.stringify(p)))
  })
  it('can be made for every goal and every kind of advice', () => {
    for (const goal of Object.keys(GOALS) as WeekGoal[]) for (const minutes of [60, 120, 240]) {
      const p = planWeek(planWeek(null, facts()), facts(), { goal, minutes })
      expect(total(p), goal).toBeLessThanOrEqual(minutes)
      expect(total(p), goal).toBeGreaterThan(minutes * 0.6)
      expect(new Set(p.items.map((i) => i.id)).size).toBe(p.items.length)
      expect(p.items[0].id).toBe('practice')
    }
    for (const focus of ['lead', 'detail:habit:queen', 'detail:allowed:hanging', 'area:threats', null]) expect(readWeek(JSON.stringify(planWeek(null, facts({ recent: stats(focus) })))), String(focus)).toBeTruthy()
  })
  it('starts from the placement while there are few games, and says so', () => {
    const p = planWeek(null, facts({ recent: stats(null, 2), all: () => stats(null, 3), placement: placed(400, ['fm-special']) }))
    expect(p.focus).toMatchObject({ key: 'start', title: 'The rules you were unsure of' })
    expect(p.focus.why).toBe('The plan needs at least 5 analyzed games to see what goes wrong, and there are 3 so far. Until then it starts from your placement, at about 400, with a few rules to go over.')
    expect(p.items[0].id).toBe('lesson:fm-special')
    const none = planWeek(null, facts({ recent: stats(null, 0), placement: null }))
    expect(none.focus.why).toContain('goes through the lessons in order')
    expect(none.items[0].id).toBe(`lesson:${courses.filter((c) => c.kind === 'interactive')[0].lessons[0].id}`)
    // Older games are better than none.
    expect(planWeek(null, facts({ recent: stats(null, 1), all: () => stats('lead') })).focus).toMatchObject({ key: 'lead', why: expect.stringContaining('this looks at all of them') })
  })
  it('counts what is done, from when it was made', () => {
    const p = planWeek(null, facts())
    const lesson = p.items.find((i) => i.kind === 'lesson')!
    const f = facts({ attempts: [...answers(4, () => true), ...answers(3, () => true, { at: later(-1).toISOString() }), ...answers(3, () => true, { themes: ['pin'] })], lessons: { [lesson.id.slice(7)]: { done: true } }, games: [game(2), game(2, false), game(-1), game(2, true, 'endgame')] })
    expect(item(p, f, 'practice').done).toBe(4)
    expect(item(p, f, lesson.id).done).toBe(1)
    expect(item(p, f, 'game').done).toBe(1)
    // A game counts once the person went through its review, and the plan leads there until then.
    expect(item(p, facts({ games: [game(1, false), game(2, false)] }), 'game')).toMatchObject({ done: 0, to: '/review/g2', note: 'You played 2 games that you have not reviewed yet.' })
    expect(viewWeek(p, f).left).toBeLessThan(viewWeek(p, facts()).left)
  })
  it('asks for more when the idea is still shaky, and only then', () => {
    const p = planWeek(null, facts())
    expect(item(p, facts({ attempts: answers(20, (i) => i < 9) }), 'practice')).toMatchObject({ done: 20, target: 25, note: 'You got 9 of the first 20 right, so here are 5 more.' })
    expect(item(p, facts({ attempts: answers(20, (i) => i < 15) }), 'practice')).toMatchObject({ done: 20, target: 20 })
  })
  it('follows new results until the person has started, and keeps what is done', () => {
    const p = planWeek(null, facts()), lesson = p.items.find((i) => i.kind === 'lesson')!
    const news = { now: later(5), recent: stats('area:endgame'), lessons: { [lesson.id.slice(7)]: { done: true } } }
    const q = planWeek(p, facts(news))
    expect(q).toMatchObject({ from: p.from, until: p.until, focus: { key: 'area:endgame' }, changed: later(5).toISOString() })
    expect(q.items.map((i) => i.id)).toContain(lesson.id)
    expect(planWeek(p, facts({ ...news, attempts: answers(1, () => true) })).focus.key).toBe('detail:missed:fork')
    // A goal the person chose stays.
    const chosen = planWeek(p, facts(), { goal: 'opening' })
    expect(planWeek(chosen, facts(news)).focus.key).toBe('area:opening')
  })
  it('adds more without taking anything away', () => {
    const p = planWeek(null, facts()), q = planWeek(p, facts(), { more: true })
    for (const i of p.items) expect(q.items.find((x) => x.id === i.id)!.target).toBeGreaterThanOrEqual(i.target)
    expect(total(q)).toBeGreaterThan(total(p))
  })
  it('starts again on Monday, and tells how the last one went', () => {
    const p = planWeek(null, facts()), at = new Date(new Date(p.until).getTime() + 36 * 3600000)
    const q = planWeek(p, facts({ now: at, games: [game(2)] }))
    expect(q).toMatchObject({ from: p.until, last: { done: 1, of: p.items.length }, focus: { again: true } })
    expect(item(q, facts({ games: [game(2)] }), 'game').done).toBe(0)
    expect(planWeek(p, facts({ now: new Date(at.getTime() + 21 * 86400000) })).last).toBeUndefined()
    // Starting on a Saturday would leave one day.
    const sat = new Date(2026, 11, 26, 12)
    expect(new Date(planWeek(null, facts({ now: sat })).until).getTime() - sat.getTime()).toBeGreaterThan(7 * 86400000)
    // A clock that ran ahead.
    expect(planWeek(p, facts({ now: new Date(2026, 10, 1) })).from).toBe(new Date(2026, 10, 1).toISOString())
  })
  it('works on what the Practice page names first', () => {
    for (const key of ['lead', 'detail:missed:fork', 'area:threats', null]) {
      const f = facts({ recent: stats(key) })
      expect(firstOf(f.recent, f.all)?.title).toBe(key ? planWeek(null, f).focus.title : undefined)
      expect(firstOf(stats(null, 2), () => stats(key))?.key).toBe(key ?? undefined)
    }
    expect(firstOf(stats('lead', 2), () => stats('lead', 4))).toBeNull()
  })
  it('shares the time over the training days, and rests when asked to', () => {
    // From a Monday, 60 minutes over 7 days, then over 3.
    const mon = new Date(2026, 11, 21, 8), f = facts({ now: mon }), p = planWeek(null, f), all = viewWeek(p, f).left
    expect(viewWeek(p, f).today).toMatchObject({ rest: false, minutes: Math.max(5, Math.round(all / 7 / 5) * 5), next: 'Tuesday' })
    const three = planWeek(p, f, { rest: [1, 3, 5, 6] })
    expect(three.items).toEqual(p.items)
    expect(viewWeek(three, f).today).toMatchObject({ rest: false, minutes: Math.round(all / 3 / 5) * 5, next: 'Wednesday' })
    const tue = { ...f, now: new Date(2026, 11, 22, 8) }
    expect(viewWeek(planWeek(three, tue), tue).today).toEqual({ rest: true, minutes: 0, left: 0, next: 'Wednesday' })
    // What was done today counts toward today, and what was done before makes the rest shorter.
    const busy = { ...f, attempts: answers(20, () => true, { at: new Date(2026, 11, 21, 9).toISOString() }), now: new Date(2026, 11, 21, 12) }
    expect(viewWeek(three, busy).today).toMatchObject({ left: 0 })
    // The days off stay for the next week.
    expect(planWeek(three, facts({ now: new Date(2026, 11, 29, 8) })).rest).toEqual([1, 3, 5, 6])
  })
  it('keeps what earlier weeks worked on, and compares the games', () => {
    const week = (n: number) => new Date(2026, 11, 21 + 7 * n, 8), on = (n: number, focus: string, over: Partial<WeekFacts> = {}) => facts({ now: week(n), recent: stats(focus), ...over })
    let p = planWeek(null, on(0, 'detail:missed:fork'))
    for (const [n, focus] of [[1, 'detail:missed:fork'], [2, 'lead'], [3, 'area:safety']] as const) p = planWeek(p, on(n, focus))
    expect(p.history.map((h) => h.key)).toEqual(['detail:missed:fork', 'detail:missed:fork', 'lead'])
    expect(readWeek(JSON.stringify(p))!.history).toHaveLength(3)
    const played = (n: number, day: number, found: boolean, slip: boolean) => Array.from({ length: n }, (_, i) => ({ color: 'w', game: { createdAt: new Date(2026, 11, day, 1, i).toISOString() }, found: { slips: slip ? [{ area: 'safety', details: [] }] : [], chances: [{ motif: 'fork', ply: 0, found }], lossByPhase: { opening: { moves: 10, loss: 0 } } } })) as unknown as WeekFacts['studied']
    const cycles = viewWeek(p, on(3, 'area:safety', { studied: [...played(12, 1, false, true)!, ...played(12, 23, true, false)!] })).cycles
    expect(cycles).toMatchObject([
      { title: 'Keeping pieces safe', weeks: 1, games: { games: { before: 24, after: 0 }, parts: [{ kind: 'allowed', before: { count: 12, of: 240 }, change: null }] } },
      { title: 'Winning endgames when you are ahead', weeks: 1, games: null },
      { title: 'Missed forks', weeks: 2, games: { parts: [{ kind: 'missed', before: { count: 12, of: 12 }, after: { count: 0, of: 12 }, change: 'better' }] } }
    ])
  })
  it('is saved, kept in backups, and cleared with the progress', () => {
    const s = new Store(':memory:'), t = new Trainer(s, () => [], () => WED)
    const made = t.week(courses)
    expect(made.focus.key).toBe('start')
    expect(t.week(courses, { minutes: 120 }).minutes).toBe(120)
    expect(t.week(courses).minutes).toBe(120)
    const { data } = readBackup(writeBackup(s.dump(), WED), () => true)
    expect(readWeek(data.settings.weekPlan)?.minutes).toBe(120)
    s.load(cleared(s.dump(), 'progress', WED))
    expect(s.settings().weekPlan).toBeUndefined()
    s.setSetting('weekPlan', '{"broken":1}')
    expect(t.week(courses).minutes).toBe(60)
    s.close()
  })
})
