import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import type { GameRecord } from '@shared/api'
import { endKind, studyGame, type Attempt, type GameFindings } from '@shared/insights'
import { cardId } from '@shared/practice'
import { atMost, buildStats, changeOf, fewerBy, pawnsLost, returnsOf } from '@shared/stats'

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

describe('practice', () => {
  const slips = (...details: string[]) => ({ slips: [{ ply: 0, details, area: 'tactics', loss: 20, phase: 'middlegame' }] }) as unknown as Partial<GameFindings>
  const puzzles = (theme: string, count: number) => Array.from({ length: count }, (_, i) => ({ at: ago(20 - i * 0.01), kind: 'puzzle', ref: `${theme}${i}`, themes: [theme], ok: i > 3 }) as Attempt)
  const span = (from: number, count: number, more?: Partial<GameFindings>) => Array.from({ length: count }, (_, i) => make(from - i * 0.1, 80, more))
  it('compares games before and after, next to what was not practiced', () => {
    const games = [...span(30, 6, slips('missed:fork', 'allowed:pin')), ...span(28, 6), ...span(10, 6, slips('missed:pin')), ...span(8, 6)]
    expect(stats(games, 7, puzzles('fork', 12)).training).toMatchObject([{ key: 'fork', tried: 12, right: 8, before: { withIt: 6, games: 12 }, after: { withIt: 0, games: 12 }, change: 'better',
      others: { labels: ['Pins'], before: { withIt: 6, games: 12 }, after: { withIt: 6, games: 12 }, change: 'steady' } }])
    // Some practice on pins makes them neither one nor the other.
    expect(stats(games, 7, [...puzzles('fork', 12), ...puzzles('pin', 5)]).training[0].others).toBeNull()
    expect(stats(games, 7, puzzles('fork', 9)).training).toEqual([])
  })
  it('says nothing with too few games, or when it hardly ever came up', () => {
    expect(stats([...span(30, 9, slips('missed:fork')), ...span(10, 30)], 7, puzzles('fork', 12)).training[0].change).toBeNull()
    expect(stats([...span(30, 20), make(29, 80, slips('missed:fork')), ...span(10, 30)], 7, puzzles('fork', 12)).training[0].change).toBeNull()
    // Two mistakes in one game are one game.
    expect(stats([make(30, 80, { slips: [...slips('missed:fork').slips!, ...slips('allowed:fork').slips!] })], 7, puzzles('fork', 12)).training[0].before).toEqual({ withIt: 1, games: 1 })
  })
  it('keeps taking pieces apart from looking after them, and counts own mistakes as practice', () => {
    const games = span(30, 12, slips('allowed:hanging'))
    const own = games.map((g, i) => ({ at: ago(20 - i * 0.01), kind: 'mistake', ref: cardId.mistake(g.game.id, 0), themes: [], ok: true }) as unknown as Attempt)
    expect(stats(games, 7, own).training.map((t) => [t.key, t.tried])).toEqual([['allowed:hanging', 12]])
    expect(stats(games, 7, puzzles('hangingPiece', 12)).training.map((t) => t.key)).toEqual(['missed:hanging'])
  })
  it('rarely sees a change where there is none', () => {
    let seed = 7, wrong = 0
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    for (let i = 0; i < 400; i++) {
      const games = [30, 10].flatMap((d) => Array.from({ length: 30 }, (_, k) => make(d - k * 0.1, 80, random() < 0.3 ? slips('missed:fork') : {})))
      if (stats(games, 7, puzzles('fork', 12)).training[0].change !== 'steady') wrong++
    }
    expect(wrong / 400).toBeLessThan(0.04)
  })
  it('knows the odds of an uneven split', () => {
    expect(fewerBy(0, 2, 2, 4)).toBeCloseTo(1 / 6)
    expect(fewerBy(1, 2, 2, 4)).toBeCloseTo(5 / 6)
    expect(fewerBy(2, 2, 2, 4)).toBeCloseTo(1)
  })
  it('counts what was right and then missed on a later day', () => {
    const answer = (kind: string, ref: string, day: number, ok: boolean) => ({ at: ago(day), kind, ref, themes: [], ok }) as unknown as Attempt
    expect(returnsOf([
      answer('mistake', 'a', 1, false), answer('mistake', 'a', 5, true), answer('mistake', 'a', 9, false), answer('mistake', 'b', 5, true), answer('mistake', 'b', 4.9, false),
      answer('puzzle', 'p', 9, false), answer('review', 'p', 6, true), answer('review', 'p', 2, true), answer('rush', 'p', 1, false)
    ])).toEqual([{ kind: 'mistake', asked: 1, missed: 1 }, { kind: 'puzzle', asked: 1, missed: 0 }])
  })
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
