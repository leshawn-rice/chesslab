import { describe, expect, it } from 'vitest'
import { checkCourse, CourseSchema, readGame, StepSchema, type GameStep } from '@shared/content'

const step = (moves: string, stops: object[] = [{ at: '2. Nf3', ask: 'move', prompt: 'p', hint: 'h', explain: 'e' }]) =>
  StepSchema.parse({ type: 'game', white: 'A', black: 'B', event: 'C', result: '1-0', ending: 'D', view: 'white', intro: 'i', moves, stops }) as GameStep
const problems = (s: GameStep) => checkCourse(CourseSchema.parse({ id: 'c', title: 't', kind: 'interactive', order: 1, level: 'l', area: 'middlegame', rating: [1, 2], summary: 's', lessons: [{ id: 'l', title: 't', summary: 's', minutes: 1, steps: [s] }] }))

describe('master games', () => {
  it('read their moves, comments and questions', () => {
    const { moves, stops } = readGame(step('1. e4 {The best\n by test.} e5 2. Nf3', [
      { at: '1... e5', ask: 'why', prompt: 'p', options: ['a', 'b'], explain: 'e' },
      { at: '2. Nf3', ask: 'threat', prompt: 'p', options: ['a', 'b'], explain: 'e' }
    ]))
    expect(moves.map((m) => m.san)).toEqual(['e4', 'e5', 'Nf3'])
    expect(moves[0].note).toBe('The best by test.')
    // "Why" is asked with the move on the board, everything else before it.
    expect(stops.map((s) => [s.ply, s.played.san])).toEqual([[2, 'e5'], [2, 'Nf3']])
  })
  it('refuse moves and questions that do not fit', () => {
    expect(() => readGame(step('1. e4 e5 3. Nf3'))).toThrow('out of place')
    expect(() => readGame(step('1. e4 e5 2. Nf4'))).toThrow()
    expect(() => readGame(step('1. e4 e5 2. Nc3'))).toThrow('not in the game')
  })
  it('report questions that give the answer away or cannot be answered', () => {
    expect(problems(step('1. e4 e5 2. Nf3'))).toEqual([])
    expect(problems(step('1. e4 e5 2. Nf3 {A fine move.}'))[0]).toContain('also has a comment')
    expect(problems(step('1. e4 e5 2. Nf3', [{ at: '2. Nf3', ask: 'plan', prompt: 'p', explain: 'e' }]))[0]).toContain('needs options')
    expect(problems(step('1. e4 e5 2. Nf3', [{ at: '2. Nf3', ask: 'move', prompt: 'p', explain: 'e' }]))[0]).toContain('no hint')
    const q = { ask: 'plan', prompt: 'p', options: ['a', 'b'], explain: 'e' }
    expect(problems(step('1. e4 e5 2. Nf3', [{ ...q, at: '2. Nf3' }, { ...q, at: '1... e5' }]))[0]).toContain('comes after a later one')
  })
})
