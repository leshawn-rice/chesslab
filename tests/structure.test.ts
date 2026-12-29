import { describe, expect, it } from 'vitest'
import { checkObjective, LessonSchema, checkCourse, CourseSchema } from '@shared/content'
import { holds } from '@shared/structure'

const yes = (fen: string, ...claims: string[]) => { for (const c of claims) { expect(holds(fen, c), c).toBe(true); expect(holds(fen, `not ${c}`), `not ${c}`).toBe(false) } }
const no = (fen: string, ...claims: string[]) => { for (const c of claims) expect(holds(fen, c), c).toBe(false) }

describe('claims about a position', () => {
  const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
  it('finds nothing special in the first position', () => {
    yes(start, 'level')
    no(start, 'isolated d2', 'doubled d2', 'passed d2', 'backward d2', 'hanging c2 d2', 'chain c2 d2', 'majority white queenside', 'open-file c', 'half-open-file c white', 'bishop-pair white', 'opposite-bishops', 'opposite-castling', 'locked-center', 'check', 'no-queens')
  })
  it('reads pawns', () => {
    const isolated = '3r2k1/pp3ppp/5n2/3p4/8/2N1P3/PP3PPP/3R2K1 w - - 0 1'
    yes(isolated, 'isolated d5', 'open-file c', 'no-queens', 'level'); no(isolated, 'isolated b7', 'passed d5', 'isolated e4')
    const hanging = 'r1b2rk1/1pq2ppp/p2bp3/8/2PP4/1B3Q2/P4PPP/R1BR2K1 w - - 1 16'
    yes(hanging, 'hanging c4 d4'); no(hanging, 'bishop-pair white', 'hanging a2 b2')
    const doubled = 'rr4k1/2p2pbp/2pp2p1/8/P1q1P3/2N1QP2/1PP3PP/1R1R2K1 b - - 4 23'
    yes(doubled, 'doubled c6', 'doubled c7', 'half-open-file b black'); no(doubled, 'doubled d6', 'open-file b')
    const chain = 'r1bq1rk1/pp3pbp/3p2p1/3Pp3/4Pn2/P3BQ1P/1PB2PP1/R3K1NR b KQ - 2 14'
    yes(chain, 'chain e4 d5', 'piece n f4 black'); no(chain, 'chain d5 e4', 'piece n f4 white')
    yes('8/8/4k3/1P1p4/8/4K3/8/8 w - - 0 1', 'passed b5', 'passed d5', 'majority white queenside')
  })
  it('reads pieces', () => {
    yes('4k3/pp1b2pp/2p1p3/3pP3/3P1P2/2P2N2/PP4PP/4K3 w - - 0 1', 'bad-bishop d7')
    yes('4k3/8/2n5/8/8/3BB3/8/4K3 w - - 0 1', 'bishop-pair white')
    yes('3r1k2/6p1/5qQp/p2p1Bb1/1p6/1P4PP/P4PK1/5R2 w - - 3 50', 'opposite-bishops')
    yes('3q1rk1/pp1bppbp/3p1np1/8/2rNP2P/2N1BP2/PPPQ2P1/2KR3R w - - 0 1', 'opposite-castling')
    yes('4k3/8/8/8/8/8/8/4K2R w - - 0 1', 'ahead white 5'); no('4k3/8/8/8/8/8/8/4K2R w - - 0 1', 'ahead white 6', 'level')
  })
  it('refuses a claim it does not know', () => expect(() => holds(start, 'pretty')).toThrow())
})

describe('objectives', () => {
  const move = { type: 'move', prompt: 'Go', fen: '3r2k1/pp3ppp/5n2/3p4/8/2N1P3/PP3PPP/3R2K1 w - - 0 1', line: ['e4'], hint: 'h', explain: 'e' }
  const lesson = (themes: string[], ...steps: object[]) => LessonSchema.parse({ id: 'x', title: 'X', summary: 's', objective: 'do it', minutes: 5, rating: [1000, 1200], themes, steps })
  const good = [{ ...move, shows: ['isolated d5'], wrong: { h3: 'Slow.' } }, move]
  it('accepts a lesson whose exercises show its idea', () => expect(checkObjective(lesson(['isolatedPawn'], ...good))).toEqual([]))
  it('reports a theme that no position shows', () => expect(checkObjective(lesson(['badBishop'], ...good)).join()).toContain('badBishop'))
  it('reports exercises that do not show anything, and the missing natural mistake', () => expect(checkObjective(lesson([], move, move))).toHaveLength(2))
  it('reports a lesson with one exercise', () => expect(checkObjective(lesson([], good[0]))).toHaveLength(1))
})

describe('a lesson that speaks of a checkmate on the board', () => {
  const text = { type: 'text', md: 'Two knights can give checkmate, as you see on the board.' }
  const errors = (step: object) => checkCourse(CourseSchema.parse({ id: 'c', title: 't', kind: 'interactive', order: 1, level: 'l', area: 'endgames', rating: [1, 2], summary: 's', lessons: [{ id: 'l', title: 't', summary: 's', minutes: 1, steps: [step] }] })).join()
  it('has to say so, and the board has to agree', () => {
    expect(errors({ ...text, fen: '7k/4NN2/6K1/8/8/8/8/8 b - - 0 1', shows: ['checkmate'] })).toBe('')
    expect(errors({ ...text, fen: '7k/5N2/6K1/4N3/8/8/8/8 b - - 0 1', shows: ['checkmate'] })).toMatch(/does not have "checkmate"/)
    expect(errors({ ...text, fen: '7k/5N2/6K1/4N3/8/8/8/8 b - - 0 1' })).toMatch(/needs shows/)
  })
})

it('an answer that a comma has split in two is reported', () => {
  const errors = (options: string[]) => checkCourse(CourseSchema.parse({ id: 'c', title: 't', kind: 'interactive', order: 1, level: 'l', area: 'middlegame', rating: [1, 2], summary: 's', lessons: [{ id: 'l', title: 't', summary: 's', minutes: 1, steps: [{ type: 'choice', prompt: 'What now?', options, answer: 0, explain: 'e' }] }] })).join()
  expect(errors(['Trade it', 'even for a bishop', 'Ignore it'])).toMatch(/"even for a bishop" looks like/)
  expect(errors(['Trade it, even for a bishop', 'Ignore it'])).toBe('')
  expect(errors(['Bc4', 'e4', 'exd5'])).toBe('')
})
