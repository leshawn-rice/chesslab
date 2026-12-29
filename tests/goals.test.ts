import { describe, expect, it } from 'vitest'
import type { GameRecord } from '@shared/api'
import { buildGoals, type GoalFacts } from '@shared/goals'
import { longestStreak } from '@shared/insights'
import { Chess } from 'chess.js'

const START = new Chess().fen()

const now = new Date(2026, 11, 27, 20)
const at = (day: number, hour = 12) => new Date(2026, 11, day, hour).toISOString()
const game = (over: Partial<GameRecord> = {}): GameRecord => ({
  id: 'g', createdAt: at(27), updatedAt: at(27), botId: 'pip', botName: 'Pip', botRating: 250, playerColor: 'w', startFen: START,
  moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6'], result: '1-0', ending: 'Checkmate', clock: null, timeLeft: null, assisted: false, evals: null, ...over
})
const build = (f: Partial<GoalFacts>) => buildGoals({ now, games: [], answers: [], puzzlesSolved: 0, openingsLearned: 0, best: {}, courses: [], ...f })
const earned = (f: Partial<GoalFacts>) => build(f).achievements.filter((a) => a.done === a.target).map((a) => a.id)
const evals = (...cp: number[]) => cp.map((c) => ({ cp: c, best: null }))

describe('daily goals', () => {
  it('count only what was done today', () => {
    const g = build({ games: [game()], answers: [{ at: at(27, 0), kind: 'puzzle' }, { at: at(27), kind: 'lesson' }, { at: at(26, 23), kind: 'mistake' }] })
    expect(g.today.map((x) => x.done)).toEqual([2, 1, 1])
    expect(g.week.map((d) => d.active)).toEqual([false, false, false, false, false, true, true])
    expect(g.week.at(-1)!.day).toBe('Sunday')
    expect(g.streak).toBe(2)
  })
  it('leave out imported, unfinished and practice games', () => {
    const games = [game({ botId: 'imported' }), game({ result: '*' }), game({ drill: { id: 'd', title: '', goal: 'win', area: 'endgame', brief: '', plan: [], from: 0 } })]
    expect(build({ games }).today[1].done).toBe(0)
  })
})

describe('achievements', () => {
  it('start with nothing earned', () => expect(earned({})).toEqual([]))
  it('need a real win, without help', () => {
    expect(earned({ games: [game()] })).toEqual(['first-win'])
    for (const g of [game({ assisted: true }), game({ playerColor: 'b' }), game({ botId: 'coach' }), game({ result: '1/2-1/2' })]) expect(earned({ games: [g] })).toEqual([])
  })
  it('see a comeback in a reviewed win only', () => {
    expect(earned({ games: [game({ evals: evals(0, 0, -900, 900, 900) })] })).toContain('comeback')
    expect(earned({ games: [game({ evals: evals(0, 0, 900, 900, 900) })] })).not.toContain('comeback')
    expect(earned({ games: [game({ playerColor: 'b', result: '0-1', evals: evals(0, 0, 900, -900, -900) })] })).toContain('comeback')
  })
  it('measure accuracy for the right side in long games', () => {
    const moves = Array<string>(40).fill('e2e4')
    // White gives up a lot on move 21, Black never does.
    const e = evals(...Array<number>(21).fill(0), ...Array<number>(20).fill(-900))
    expect(earned({ games: [game({ moves, evals: e, result: '0-1', playerColor: 'b' })] })).toContain('accurate')
    expect(earned({ games: [game({ moves: moves.slice(0, 10), evals: e.slice(0, 11) })] })).not.toContain('accurate')
  })
  it('move on to the next step, closest first', () => {
    const list = build({ puzzlesSolved: 90, games: [game({ botRating: 800 })] }).achievements
    expect(list[0]).toMatchObject({ id: 'puzzles-100', done: 90, target: 100 })
    expect(list.filter((a) => /^(beat|puzzles)/.test(a.id)).map((a) => [a.id, a.done === a.target])).toEqual([['puzzles-100', false], ['beat-1000', false], ['beat-800', true], ['puzzles-25', true]])
    expect(earned({ courses: [{ done: 3, of: 3 }], best: { 'puzzles-3': 16 }, openingsLearned: 1 }).sort()).toEqual(['course', 'opening', 'quick'])
  })
  it('find the longest run of days', () => {
    expect(longestStreak([])).toBe(0)
    expect(longestStreak([at(3), at(1), at(2), at(2, 5), at(10), at(11)])).toBe(3)
    // Two weeks of training on every day but Saturday and Sunday.
    const weekdays = Array.from({ length: 14 }, (_, i) => new Date(2026, 11, 7 + i, 12)).filter((d) => d.getDay() % 6 !== 0).map((d) => d.toISOString())
    expect([longestStreak(weekdays), longestStreak(weekdays, [5, 6])]).toEqual([5, 10])
  })
})
