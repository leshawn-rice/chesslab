import { describe, expect, it } from 'vitest'
import { Chess } from 'chess.js'
import { loadCourses } from '../src/main/content'
import { firstLevel, fromSite, knows, nextLevel, placeResult, QUESTIONS, readPlacement } from '@shared/placement'
import { ratingHistory } from '@shared/rating'

const at = '2026-12-27T12:00:00Z'
const all = QUESTIONS.map(() => true)
const { courses } = loadCourses('content')

describe('placement questions', () => {
  const legal = (i: number) => new Chess(QUESTIONS[i].fen).moves()
  it('point at real lessons', () => {
    const ids = courses.flatMap((c) => c.lessons.map((l) => l.id))
    expect(QUESTIONS.filter((q) => !ids.includes(q.lesson))).toEqual([])
    expect(ids).toContain('fm-goal')
  })
  it('have the right answers', () => {
    expect(['Bg5', 'Ba3', 'Bc4'].map((m) => legal(0).includes(m))).toEqual([false, true, false])
    expect(['Ra3', 'Be3', 'Nc3'].map((m) => legal(1).includes(m))).toEqual([false, false, true])
    expect(legal(2).filter((m) => m.startsWith('exd') || m.startsWith('exe'))).toEqual(['exd5'])
    expect(['O-O-O', 'd4', 'Be2'].map((m) => legal(3).includes(m))).toEqual([false, false, true])
    expect(new Chess(QUESTIONS[4].fen).isStalemate()).toBe(true)
    expect(legal(5)).not.toContain('O-O')
    expect(new Chess(QUESTIONS[5].fen.replace('b7', '8')).moves()).toContain('O-O')
    expect(legal(6)).toContain('exd6')
  })
})

describe('placement result', () => {
  it('starts someone new at the first lesson, with nothing marked', () => {
    const p = placeResult({ at, answers: [], stated: null, puzzleLevel: null })
    expect(p).toMatchObject({ rating: 250, known: [], missed: [] })
    expect(courses.some((c) => c.lessons.some((l) => knows(p, c, l)))).toBe(false)
  })
  it('lets a stronger player skip the basics, except a rule they got wrong', () => {
    let level = firstLevel('regular', null)
    for (let i = 0; i < 6; i++) level = nextLevel(level, i, i % 2 === 0)
    const p = placeResult({ at, answers: all.map((_, i) => i !== 6), stated: null, puzzleLevel: level })
    expect(p.rating).toBeGreaterThan(1300)
    const first = courses.find((c) => c.id === 'first-moves')!
    expect(first.lessons.filter((l) => !knows(p, first, l)).map((l) => l.id)).toEqual(['fm-special'])
  })
  it('weighs a rating the person gave against the puzzles', () => {
    expect(placeResult({ at, answers: all, stated: fromSite(1450, 'lichess'), puzzleLevel: 1200 }).rating).toBe(1100)
    expect(readPlacement('{"broken')).toBeNull()
  })
  it('sets the rating from its date on, and moves it faster at first', () => {
    const g = (createdAt: string) => ({ createdAt, result: '1-0', playerColor: 'w' as const, botRating: 1200, assisted: false, moves: ['e2e4', 'e7e5'] })
    const p = { at, rating: 1200 }
    expect(ratingHistory([], p)).toEqual([1200])
    expect(ratingHistory([g('2026-12-28T00:00:00Z')], p)).toEqual([1200, 1250])
    expect(ratingHistory([g('2026-12-26T00:00:00Z')], p)).toEqual([600, 639, 1200])
    expect(ratingHistory([g('2026-12-26T00:00:00Z')], null)).toEqual([600, 639])
    const four = ratingHistory(['28', '29', '30', '31'].map((d) => g(`2026-12-${d}T00:00:00Z`)), p)
    expect(four[4] - four[3]).toBeLessThan(20)
  })
})
