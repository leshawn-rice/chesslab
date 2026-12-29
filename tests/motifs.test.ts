import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import type { GameRecord } from '@shared/api'
import { studyGame, type GameFindings } from '@shared/insights'
import { motifsOf } from '@shared/motifs'
import { detailsOf, giftIn, habitsOf, lineWins, trendOf } from '@shared/weakness'
import type { Evaluation } from '@shared/review'

describe('tactical ideas', () => {
  // Positions from the Lichess puzzle database (CC0).
  it.each([
    ['deflection', '5rk1/5pq1/p3p3/1p4pQ/4N3/P2Bb1P1/1PP3KP/8 w - - 5 30', ['e4f6', 'g7f6', 'h5h7']],
    ['skewer', '8/8/4k2r/8/8/R7/8/4K3 w - - 0 1', ['a3a6', 'e6e5', 'a6h6']],
    ['smothered', '1n1k3r/6Qp/pq2p3/1p6/8/PB6/1P3nPP/R4RK1 b - - 2 20', ['f2h3', 'g1h1', 'b6g1', 'f1g1', 'h3f2']],
    ['backRank', '6k1/4qpp1/3p3p/8/2BP4/1PQ5/3n1PPP/6K1 b - - 0 29', ['e7e1', 'c4f1', 'e1f1']],
    ['pin', '6k1/p4p2/1p5p/4r3/P3B3/1P2KP2/2P3PP/8 b - - 1 29', ['f7f5', 'g2g4', 'f5e4']],
    ['hanging', '4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1', ['d1d5']]
  ])('names a %s', (motif, fen, line) => expect(motifsOf(fen, line)).toContain(motif))
  it.each([
    ['a pawn that has to protect two pieces', 'r1b1k2r/pppp2pp/2n2q1n/8/1b2P3/2P2Q2/PP3PPP/RNB1KBNR w KQkq - 0 7', ['f3f6', 'g7f6', 'c1h6']],
    ['a queen that has to protect two pieces', '1r3rk1/5pp1/4n2p/3pP2P/pppP1B2/2P2N2/3Q4/K5R1 b - - 1 31', ['b4c3', 'd2c3', 'e6f4']],
    ['a king lured away from its queen', '3rk3/1pp1npp1/p7/6r1/2B1P3/3Q1P1b/PPP2K1B/R2N2R1 w - - 5 24', ['c4f7', 'e8f7', 'd3d8']],
    ['a queen driven away from a knight', 'r1b2rk1/pp3ppp/2p1pq2/4N3/3P1nPP/2N5/PPPQ1P2/2KR3R w - - 1 17', ['c3e4', 'f6e7', 'd2f4']]
  ])('names %s', (_, fen, line) => expect(motifsOf(fen, line)).toContain('deflection'))
  it('names a deflected defender only when it was needed', () => {
    // The pawn that takes back protected nothing else.
    expect(motifsOf('r1b1k2r/pppp2pp/2n2q2/7n/1b2P3/2P2Q2/PP3PPP/RNB1KBNR w KQkq - 0 7', ['f3f6', 'g7f6', 'c3b4'])).not.toContain('deflection')
    // One knight that attacks two pieces is a fork.
    expect(motifsOf('r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1', ['d5c7', 'e8d7', 'c7a8'])).not.toContain('deflection')
  })
  it('names a fork only when it wins one of the pieces', () => {
    const fen = 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1'
    expect(motifsOf(fen, ['d5c7', 'e8d7', 'c7a8'])).toContain('fork')
    expect(motifsOf(fen, ['d5c7', 'e8d7', 'c7d5'])).toEqual([])
  })
  it('does not call a recapture a hanging piece', () => {
    const fen = '4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1'
    expect(motifsOf(fen, ['d1d5'], { to: 'd5', captured: true })).toEqual([])
  })
  it('counts what a line really wins', () => {
    expect(lineWins('r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1', ['d5c7', 'e8d7', 'c7a8', 'd7d6'])).toBe(5)
    // The knight is taken back at once.
    expect(lineWins('4k3/8/4p3/3n4/8/8/8/3RK3 w - - 0 1', ['d1d5', 'e6d5'])).toBe(-2)
  })
})

describe('quiet mistakes', () => {
  it('states facts that the better move did not share', () => {
    expect(habitsOf('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', 'd1h5', 'g1f3')).toEqual(['queen'])
    expect(habitsOf('4k3/8/8/8/3N4/8/8/4K3 w - - 0 1', 'd4b3', 'e1e2')).toEqual(['retreat'])
    // The better move does the same.
    expect(habitsOf('4k3/8/8/8/3N4/8/8/4K3 w - - 0 1', 'd4b3', 'd4e2')).toEqual([])
  })
})

describe('chances from the opponent', () => {
  it('are named by what they offer', () => {
    const free = '4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1'
    expect(giftIn(free, { cp: 500, best: 'd1d5', line: ['d1d5', 'e8e7'] }, 50)).toBe('capture')
    expect(giftIn('r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1', { cp: 500, best: 'd5c7', line: ['d5c7', 'e8d7', 'c7a8', 'd7d6'] }, 50)).toBe('tactic')
    expect(giftIn(free, { cp: 0, mate: 3, best: 'd1d5' }, 50)).toBe('mate')
    expect(giftIn(new Chess().fen(), { cp: 0, best: 'e2e4', line: ['e2e4', 'e7e5'] }, 20)).toBe('defense')
    expect(giftIn(new Chess().fen(), { cp: 0, best: 'e2e4', line: ['e2e4', 'e7e5'] }, 45)).toBeNull()
  })
  it('are found in a game, with whether they were used', () => {
    // Black leaves the queen on h4, and White does not take it.
    const moves = ['e2e4', 'e7e5', 'g1f3', 'd8h4', 'b1c3', 'h4e7']
    const even = (best: string, line = [best]): Evaluation => ({ cp: 20, best, line })
    const evals: Evaluation[] = [even('e2e4'), even('e7e5'), even('g1f3'), even('b8c6'), { cp: 900, best: 'f3h4', line: ['f3h4', 'd7d5', 'e4d5'] }, { cp: 30, best: 'h4e7', line: ['h4e7', 'd2d4'] }, even('d2d4')]
    const g = { id: 'g', startFen: new Chess().fen(), moves, evals } as GameRecord
    const found = studyGame(g, 'w')
    expect(found.gifts).toEqual([{ kind: 'capture', ply: 4, taken: false }])
    expect(found.slips[0]).toMatchObject({ gift: 'capture', details: ['missed:hanging'] })
    expect(found.chances).toEqual([{ motif: 'hanging', ply: 4, found: false }])
    expect(studyGame(g, 'b').slips[0].details).toEqual(['allowed:hanging'])
  })
})

describe('patterns over many games', () => {
  const make = (day: number, forks: number, color: 'w' | 'b' = 'w') => ({
    game: { id: `g${day}`, createdAt: new Date(Date.UTC(2026, 10, day)).toISOString(), clock: { minutes: 10, increment: 0 } } as GameRecord, color,
    found: { slips: Array.from({ length: forks }, () => ({ details: ['missed:fork'], loss: 20, phase: 'middlegame' })), chances: Array.from({ length: forks + 1 }, (_, i) => ({ motif: 'fork', ply: i * 10, found: i === 0 })), gifts: [], lossByPhase: { opening: { moves: 5, loss: 0 }, middlegame: { moves: 5, loss: 0 }, endgame: { moves: 0, loss: 0 } } } as unknown as GameFindings
  })
  it('need three examples in two games', () => {
    expect(detailsOf([make(1, 2), make(2, 0)])).toEqual([])
    expect(detailsOf([make(1, 5)])).toEqual([])
    expect(detailsOf([make(1, 2), make(2, 1)])[0]).toMatchObject({ key: 'missed:fork', label: 'Missed forks', examples: 3, games: 2, confidence: 'low', trend: null, chances: { found: 2, all: 5 } })
  })
  it('count a tactic that was missed on several moves in a row once', () => {
    const long = (day: number) => { const g = make(day, 0); Object.assign(g.found, { slips: [0, 2, 4].map((ply) => ({ ply, details: ['missed:fork'], loss: 20, phase: 'middlegame' })), chances: [0, 2, 4].map((ply) => ({ motif: 'fork', ply, found: false })) }); return g }
    expect(detailsOf([long(1), long(2)])).toEqual([])
    const [d] = detailsOf([long(1), long(2), long(3)])
    expect(d).toMatchObject({ examples: 3, games: 3, rate: { count: 3, of: 3 }, chances: { found: 0, all: 3 } })
    expect(d.phase.map((p) => p.examples)).toEqual([0, 3, 0])
  })
  it('are split by color and time control', () => {
    const [d] = detailsOf([make(1, 3, 'b'), make(2, 1), make(3, 0)])
    expect(d.color).toEqual([{ label: 'Black', examples: 3, games: 1 }, { label: 'White', examples: 1, games: 2 }])
    expect(d.pace).toHaveLength(1)
  })
  it('call a change only when it is unlikely to be chance', () => {
    /** Ten games, with mistakes spread out as evenly as they can be. */
    const spread = (count: number, of: number) => Array.from({ length: 10 }, (_, i) => ({ count: Math.floor((count + i) / 10), of: of / 10 }))
    const t = (a: number, b: number) => trendOf(spread(a, 400), spread(b, 400))
    expect([t(3, 2), t(3, 4), t(8, 1), t(1, 8)]).toEqual([null, 'steady', 'better', 'worse'])
    // As many as before, out of far more chances.
    expect(trendOf(spread(8, 10), spread(6, 30))).toBe('better')
  })
})
