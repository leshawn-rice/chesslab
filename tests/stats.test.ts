import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import type { GameRecord } from '@shared/api'
import { endKind, studyGame, type Attempt, type GameFindings } from '@shared/insights'
import { atMost, buildStats, changeOf, pawnsLost } from '@shared/stats'

const now = new Date('2026-12-28T12:00:00Z')
const ago = (days: number) => new Date(now.getTime() - days * 86400000).toISOString()
let n = 0
const make = (days: number, accuracy: number, more: Partial<GameFindings> = {}, result = '1-0') => ({
  game: { id: `g${n++}`, createdAt: ago(days), startFen: new Chess().fen(), moves: ['e2e4'], evals: [{ cp: 0, best: 'e2e4', line: ['e2e4'] }, { cp: 0, best: null }], result, clock: null, botId: 'pip', botName: 'Pip' } as unknown as GameRecord,
  color: 'w' as const,
  found: { accuracy, slips: [], lossByPhase: { opening: { moves: 10, loss: 5 }, middlegame: { moves: 0, loss: 0 }, endgame: { moves: 0, loss: 0 } }, chances: [], gifts: [], wasWinning: false, afterOpening: null, endgame: { kinds: {}, ahead: null }, ...more } as GameFindings
})
const stats = (games: ReturnType<typeof make>[], days: 7 | 30 | 90 | null = 30, attempts: Attempt[] = []) => buildStats({ games, attempts, days, now })

describe('changes', () => {
  it('are only named when there are enough games and chance is unlikely', () => {
    expect(changeOf([50, 51, 52, 50], [90, 91, 92, 90, 91], true)).toBeNull()
    expect(changeOf([50, 60, 70, 55, 65], [52, 68, 66, 58, 63], true)).toBe('steady')
    expect(changeOf([50, 51, 52, 50, 49], [90, 91, 92, 90, 91], true)).toBe('better')
    expect(changeOf([50, 51, 52, 50, 49], [90, 91, 92, 90, 91], false)).toBe('worse')
    expect(changeOf([50, 50, 50, 50, 50], [50, 50, 50, 50, 50], true)).toBe('steady')
  })
  it('compare with the same number of days before, not with everything', () => {
    const s = stats([...[1, 5, 9, 14, 20].map((d, i) => make(d, 90 + i)), ...[31, 35, 40, 50, 59].map((d, i) => make(d, 60 + i)), make(61, 5)])
    expect(s.accuracy).toEqual({ now: 92, games: 5, before: 62, gamesBefore: 5, change: 'better' })
    expect(stats([make(1, 80), make(200, 20)], null).accuracy).toMatchObject({ now: 50, games: 2, before: null, change: null })
  })
})

describe('advice', () => {
  it('says when there are too few games', () => {
    expect(stats([make(1, 80), make(2, 80)]).advice.text).toContain('Not enough games yet. This needs at least 5 analyzed games from the last 30 days, and there are 2.')
  })
  it('joins what improved with what still goes wrong, and links to the practice', () => {
    const rook = (loss: number) => ({ endgame: { kinds: { rook: { moves: 10, loss } }, ahead: 'pawn' as const } })
    const s = stats([...[1, 2, 3, 4, 5, 6].map((d, i) => make(d, 80, rook(10 + i), i ? '0-1' : '1-0')), ...[31, 32, 33, 34, 35].map((d, i) => make(d, 80, rook(60 + i)))])
    expect(s.advice.text).toBe('Your rook endgames improved over the last 30 days, but you still won only 1 of 6 endgames when you were a pawn or two ahead, and most players win about 6 in 10. That is only a few games, but worth some practice.')
    expect(s.advice.action?.to).toBe('/practice/positions?kind=endgame')
  })
  it('does not make up a weak spot', () => {
    expect(stats([1, 2, 3, 4, 5].map((d) => make(d, 95))).advice.text).toContain('No clear weak spot')
  })
})

it('compares mistakes before and after the tenth puzzle on an idea', () => {
  const slip = { slips: [{ details: ['missed:fork'], area: 'tactics', loss: 20, phase: 'middlegame' }] } as unknown as Partial<GameFindings>
  const puzzles = Array.from({ length: 12 }, (_, i) => ({ at: ago(20 - i * 0.01), kind: 'puzzle', ref: `p${i}`, themes: ['fork'], ok: i > 3 }) as Attempt)
  const games = [...[21, 22, 23, 24, 25, 26, 27].map((d) => make(d, 70, slip)), ...[1, 2, 3, 4, 5, 6, 7].map((d) => make(d, 80))]
  expect(stats(games, 7, puzzles).training).toMatchObject([{ motif: 'fork', tried: 12, right: 8, before: { examples: 7, games: 7 }, after: { examples: 0, games: 7 }, change: 'better' }])
  expect(stats(games, 7, puzzles.slice(0, 9)).training).toEqual([])
})

it('adds up pawns given away by one side', () => {
  const g = { startFen: new Chess().fen(), moves: ['e2e4', 'e7e5', 'd1h5'], evals: [{ cp: 20, best: 'd2d4' }, { cp: -30, best: 'c7c5' }, { cp: 70, best: 'g1f3' }, { cp: 0, mate: -1, best: null }] } as unknown as GameRecord
  expect(pawnsLost(g, 'w')).toBeCloseTo(0.5 + 10.7)
  expect(pawnsLost(g, 'b')).toBeCloseTo(1)
})
it('knows how likely a run of results is', () => { expect(atMost(1, 2, 0.5)).toBeCloseTo(0.75); expect(atMost(0, 5, 0.6)).toBeCloseTo(0.4 ** 5) })

it('notices kinds of endgames and a lead that was kept', () => {
  expect(['4k3/p7/8/8/8/8/P7/4K3', '4k3/r7/8/8/8/8/R7/4K3', '4k3/n7/8/8/8/8/B7/4K3', '4k3/n7/8/8/8/8/R7/4K3'].map((f) => endKind(`${f} w - - 0 1`))).toEqual(['pawn', 'rook', 'minor', 'mixed'])
  const moves = ['e1d1', 'e8d8', 'd1e1', 'd8e8', 'e1f1', 'e8f8']
  const g = { startFen: '4k3/8/8/8/8/8/P7/4K3 w - - 0 1', moves, evals: Array.from({ length: 7 }, () => ({ cp: 100, best: null })) } as unknown as GameRecord
  expect(studyGame(g, 'w').endgame).toEqual({ kinds: { pawn: { moves: 3, loss: 0 } }, ahead: 'pawn' })
  expect(studyGame(g, 'b').endgame.ahead).toBeNull()
})
