import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import type { GameRecord } from '@shared/api'
import { movesOfPgn } from '@shared/repertoire'
import { reportOn } from '@shared/rep-report'
import { loadPractice } from '../src/main/content'

const rep = movesOfPgn('1. e4 e5 (1... c5 2. Nf3 d6 3. d4) 2. Nf3 Nc6 (2... d6) 3. Bc4 Bc5 4. c3', 'white')
const game = (moves: string, result = '1-0', color: 'w' | 'b' = 'w') => {
  const g = new Chess()
  for (const m of moves.split(' ')) g.move(m)
  return { game: { id: moves, startFen: new Chess().fen(), moves: g.history({ verbose: true }).map((m) => m.lan), result, playerColor: color } as unknown as GameRecord, color }
}

describe('the check of a repertoire', () => {
  it('names likely moves without an answer, the likeliest first', () => {
    const { gaps, own } = reportOn(rep, 'white', [], 1200)
    expect(own).toBe(6)
    const named = gaps.map((g) => `${g.line} ${g.san}`.trim())
    // Written down, but without a reply from the person.
    expect(named).toContain('1. e4 e5 2. Nf3 d6')
    // Not in the repertoire at all.
    expect(named).toContain('1. e4 d5')
    expect(named).not.toContain('1. e4 e5')
    for (const [i, g] of gaps.entries()) if (i) expect(g.comes).toBeLessThanOrEqual(gaps[i - 1].comes)
    for (const g of gaps) expect(() => new Chess(g.fen).move(g.answer), g.san).not.toThrow()
  })
  it('counts a position that another line answers as covered', () => {
    const two = movesOfPgn('1. d4 d5 (1... e6 2. c4) 2. c4 e6 3. Nc3', 'white')
    expect(reportOn(two, 'white', [], 1500).gaps.map((g) => `${g.line} ${g.san}`.trim())).not.toContain('1. d4 e6 2. c4 d5')
  })
  it('uses the games: what opponents played, and where the person left the line', () => {
    const r = reportOn(rep, 'white', [
      game('e4 e5 Nf3 f6 d4', '0-1'), game('e4 e5 Nf3 f6 Bc4', '1/2-1/2'),
      game('e4 c5 Nc3 d6', '0-1'), game('d4 d5 c4', '1-0'),
      game('e4 e5', '1-0', 'b'), game('e4 e5', '*')
    ], 1200)
    expect([r.games, r.followed]).toEqual([4, 3])
    expect(r.gaps.find((g) => g.san === 'f6')).toMatchObject({ line: '1. e4 e5 2. Nf3', games: 2, points: 0.5 })
    expect(r.strays.map((s) => [s.line, s.mine, s.played[0].san, s.times, s.points])).toEqual([['', ['e4'], 'd4', 1, 1], ['1. e4 c5', ['Nf3'], 'Nc3', 1, 0]])
  })
  it('does not count another order of the same moves as leaving the repertoire', () => {
    const qgd = movesOfPgn('1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7 5. e3', 'white')
    const r = reportOn(qgd, 'white', [game('c4 e6 d4 d5 Nc3 Nf6 Bg5 Be7 e3')], 1500)
    expect([r.followed, r.strays]).toEqual([1, []])
    // It goes on from there, so leaving later still counts.
    expect(reportOn(qgd, 'white', [game('c4 e6 d4 d5 Nf3')], 1500).strays.map((s) => [s.mine, s.played[0].san])).toEqual([[['Nc3'], 'Nf3']])
    expect(reportOn(qgd, 'white', [game('c4 e5 Nc3 Nf6')], 1500).strays).toHaveLength(1)
  })
  it('says how much it leaves out', () => {
    const r = reportOn(movesOfPgn('1. e4', 'white'), 'white', [], 1200)
    expect(r.moreGaps).toBe(0)
    expect(r.gaps.length).toBeGreaterThan(3)
  })
  it('takes an answer from the opening trainer when it teaches one', () => {
    const { openings } = loadPractice('content')
    const { gaps } = reportOn(movesOfPgn('1. e4 e5 2. Nf3', 'white'), 'white', [], 1200, openings)
    const nc6 = gaps.find((g) => g.san === 'Nc6')!
    expect(nc6.from).toBeTruthy()
  })
  it('works for Black, and for an empty side', () => {
    const black = movesOfPgn('1. e4 c6 2. d4 d5', 'black')
    const { gaps, checks } = reportOn(black, 'black', [], 1500)
    expect(gaps[0].fen).toContain(' b ')
    expect(gaps.map((g) => `${g.line} ${g.san}`.trim())).toContain('d4')
    expect(checks.map((c) => c.line)).toEqual(['1. e4 c6', '1. e4 c6 2. d4 d5'])
    expect(reportOn(black, 'white', [], 1500)).toMatchObject({ own: 0, checks: [], strays: [] })
  })
})
