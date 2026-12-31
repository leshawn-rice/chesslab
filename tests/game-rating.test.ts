import { describe, expect, it } from 'vitest'
import type { GameRecord } from '@shared/api'
import { estimate, FEWEST, gameRatings, knownRatings, playOf } from '@shared/game-rating'
import type { Evaluation } from '@shared/review'

const FEN = '4k3/pppppppp/8/8/8/8/PPPPPPPP/4K3 w - - 0 1'
const even = (n: number): Evaluation[] => Array.from({ length: n + 1 }, () => ({ cp: 0, best: 'e2e4' }))
// Middlegame moves in an even position: most gave up nothing, or one in five gave up 20 winning chances or more.
const good = Array.from({ length: 30 }, () => 224), poor = good.map((m, i) => m + (i % 5 ? 2 : 6))

describe('the estimated rating for a game', () => {
  it('is higher for better play, and in steps of 50', () => {
    expect(estimate(good, null)!).toBeGreaterThan(estimate(poor, null)! + 400)
    expect(estimate(good, null)! % 50).toBe(0)
  })
  it('stays closer to a known rating in a short game', () => {
    const short = good.slice(0, 10)
    expect(estimate(good, 600)!).toBeLessThan(estimate(good, null)!)
    expect(estimate(good, 600)!).toBeGreaterThan(600)
    expect(estimate(short, 600)!).toBeLessThanOrEqual(estimate(good, 600)!)
  })
  it('says nothing about a game that is too short', () => {
    expect(estimate(good.slice(0, FEWEST - 1), 1500)).toBeNull()
    expect(gameRatings({ startFen: FEN, moves: ['e2e4', 'e7e5'] }, even(2), [1500, 1500])).toEqual([null, null])
  })
  it('counts losses for the side that moved, and leaves out decided positions', () => {
    const evals = even(4)
    evals[2] = { cp: 300, best: 'g1f3' } // Black's first move gave this away.
    evals[3] = { cp: 2000, best: 'd7d5' }
    evals[4] = { cp: 2000, best: null }
    const [w, b] = playOf(FEN, ['e2e4', 'e7e6', 'a2a3', 'd7d5'], evals)
    expect(w).toMatchObject({ moves: 2, loss: 0, best: 0.5 })
    expect(b.moves).toBe(1)
    expect(b.loss).toBeGreaterThan(20)
    // With Black to move first, the same moves belong to the other side.
    expect(playOf(FEN.replace(' w ', ' b '), ['e2e4', 'e7e6'], evals.slice(0, 3))[0].moves).toBe(1)
  })
  it('leaves out book moves and moves made before a practice game began', () => {
    const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
    const moves = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'h7h6', 'a2a3', 'a7a5']
    const total = playOf(start, moves, even(8)).reduce((n, p) => n + p.moves, 0)
    expect(total).toBeLessThanOrEqual(3)
    expect(playOf(FEN, moves, even(8), 6).map((p) => p.moves)).toEqual([1, 1])
  })
  it('uses the ratings the players had when the game was played', () => {
    const g = (id: string, over: Partial<GameRecord> = {}) => ({ id, createdAt: `2026-01-0${id}`, botId: 'milo', botRating: 850, playerColor: 'b', moves: ['a', 'b'], result: '0-1', assisted: false, ...over }) as GameRecord
    expect(knownRatings(g('1'), [g('1'), g('2')])).toEqual([850, null])
    expect(knownRatings(g('3'), [g('2'), g('3')])[1]).toBeGreaterThan(0)
    expect(knownRatings(g('1', { imported: { site: 'pgn', whiteRating: 1200, blackRating: null } }), [])).toEqual([1200, null])
  })
})
