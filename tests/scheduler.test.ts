import { describe, expect, it } from 'vitest'
import { breakFor, fromStreak, gradeOf, memoryOf, recallChance, schedule, type Card, type Grade } from '@shared/scheduler'

const at = (days: number) => new Date(Date.parse('2026-01-01T12:00:00Z') + days * 86400000)
/** Answers a card on given days. */
const play = (steps: [number, Grade][]) => steps.reduce<Card | null>((c, [day, g]) => schedule(c, g, at(day)), null)!

describe('the scheduler', () => {
  it('matches the published FSRS-6 reference', () => {
    // py-fsrs, tests/test_basic.py, test_memo_state.
    const c = play([[0, 1], [0, 3], [1, 3], [4, 3], [12, 3], [33, 3]])
    expect(c.stability).toBeCloseTo(53.62691, 3)
    expect(c.difficulty).toBeCloseTo(6.3574867, 4)
  })
  it('gives the reference breaks when every review is on time', () => {
    // test_review_card, from its second answer of the same day on.
    let c = play([[0, 3], [0, 3]])
    let day = 0
    const breaks = [breakFor(c.stability)]
    for (let i = 0; i < 4; i++) { day += breaks.at(-1)!; c = schedule(c, 3, at(day), Infinity); breaks.push(breakFor(c.stability)) }
    expect(breaks).toEqual([2, 11, 46, 163, 498])
  })
  it('waits longer after an easy answer than after a hard one', () => {
    const after = (g: Grade) => breakFor(schedule(play([[0, 3], [2, 3]]), g, at(13)).stability)
    expect(after(4)).toBeGreaterThan(after(3))
    expect(after(3)).toBeGreaterThan(after(2))
    expect(after(2)).toBeGreaterThan(after(1))
  })
  it('gains little from repeating at once, and learns more from a late success', () => {
    const c = play([[0, 3]])
    expect(breakFor(play([[0, 3], [0.01, 4], [0.02, 4], [0.03, 4]]).stability)).toBe(breakFor(c.stability))
    expect(schedule(c, 3, at(10)).stability).toBeGreaterThan(schedule(c, 3, at(2)).stability)
  })
  it('stops when learned, unless asked not to', () => {
    const c = play([[0, 4], [8, 4], [90, 4]])
    expect(c.due).toBeNull()
    expect(schedule(c, 3, at(400), Infinity).due).not.toBeNull()
    expect(schedule(c, 1, at(400))).toMatchObject({ streak: 0, lapses: 1 })
    expect(schedule(c, 1, at(400)).due).not.toBeNull()
  })
  it('takes over cards that only had a streak', () => {
    const c = fromStreak(3, at(16).toISOString(), at(0).toISOString())
    expect(c).toMatchObject({ stability: 16, streak: 3, due: at(16).toISOString() })
    expect(recallChance(c, at(16))).toBeCloseTo(0.9, 5)
    expect(breakFor(schedule(c, 3, at(16)).stability)).toBeGreaterThan(16)
  })
  it('grades answers by help, time and idea', () => {
    expect([{ ok: true }, { ok: true, ms: 9000, steps: 3 }, { ok: true, ms: 200000, steps: 2 }, { ok: true, hints: 1 }, { ok: false }, { ok: false, idea: true }].map(gradeOf)).toEqual([3, 4, 2, 1, 1, 2])
  })
  it('tells recognizing, recalling and retaining apart', () => {
    expect([{ ok: false }, { ok: false, hints: 1 }, { ok: false, idea: true }, { ok: true, gap: 3 }, { ok: true, gap: 30 }].map(memoryOf)).toEqual(['missed', 'recognized', 'recognized', 'recalled', 'retained'])
  })
})
