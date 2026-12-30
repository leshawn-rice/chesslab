// The rules of chess and the draws in the house engine.
import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { Board, chooseMove, dead, evaluate, liking, moveToUci, perft, positionKey, type Move } from '@shared/engine'
import { deepSearch, judge } from '@shared/strong'

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const KIWIPETE = 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1'
const state = (b: Board) => JSON.stringify([[...b.sq], b.turn, b.castling, b.ep, b.half, b.kings, b.low, b.high])
const legal = (fen: string) => new Board(fen).legal().map(moveToUci)
const play = (b: Board, uci: string) => { const m = b.legal().find((x) => moveToUci(x) === uci)!; b.make(m); return b }

describe('position counts', () => {
  // https://www.chessprogramming.org/Perft_Results
  it.each([[START, 5, 4865609], [KIWIPETE, 4, 4085603], ['8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', 5, 674624], ['r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', 4, 422333], ['rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', 4, 2103487]])('%s to depth %i, with the board unchanged', (fen, depth, count) => {
    const b = new Board(fen), before = state(b)
    expect(perft(b, depth)).toBe(count)
    expect(state(b)).toBe(before)
  }, 120000)
})

describe('special moves', () => {
  it('does not castle out of, through or into check, or with a rook that was taken', () => {
    const castles = (fen: string) => legal(fen).filter((m) => m === 'e1g1' || m === 'e1c1')
    expect(castles('4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1')).toEqual(['e1g1', 'e1c1'])
    expect(castles('4k3/8/8/8/4r3/8/8/R3K2R w KQ - 0 1')).toEqual([])
    expect(castles('4k3/8/8/8/5r2/8/8/R3K2R w KQ - 0 1')).toEqual(['e1c1'])
    expect(castles('4k3/8/8/8/6r1/8/8/R3K2R w KQ - 0 1')).toEqual(['e1c1'])
    // Only the rook passes b1, so an attack there does not matter.
    expect(castles('4k3/8/8/8/1r6/8/8/R3K2R w KQ - 0 1')).toEqual(['e1g1', 'e1c1'])
    const b = play(play(new Board('4k3/8/8/8/8/8/6b1/R3K2R b KQ - 0 1'), 'g2h1'), 'a1b1')
    expect(b.castling).toBe(0)
  })
  it('takes en passant only when the king stays safe, also to capture a checking pawn', () => {
    // Both pawns leave the fifth rank, which would open it for the rook.
    expect(legal('8/8/8/K2pP2r/8/8/8/4k3 w - d6 0 1')).not.toContain('e5d6')
    expect(legal('8/8/8/3pP3/2K5/8/8/4k3 w - d6 0 1')).toContain('e5d6')
  })
  it('promotes with and without a capture, and takes it back', () => {
    const fen = 'r3k3/1P6/8/8/8/8/8/4K3 w - - 0 1', b = new Board(fen), before = state(b)
    const all = b.legal().filter((m) => m.promo)
    expect(all.map(moveToUci).sort()).toEqual(['b7a8b', 'b7a8n', 'b7a8q', 'b7a8r', 'b7b8b', 'b7b8n', 'b7b8q', 'b7b8r'])
    for (const m of all) { const u = b.make(m); b.unmake(m, u); expect(state(b)).toBe(before) }
  })
  it('respects pins and double check, and sees a discovered check', () => {
    expect(legal('4r1k1/8/8/8/8/8/4N3/4K3 w - - 0 1').some((m) => m.startsWith('e2'))).toBe(false)
    expect(legal('4r1k1/8/8/8/8/3n4/3Q4/4K3 w - - 0 1').every((m) => m.startsWith('e1'))).toBe(true)
    expect(play(new Board('4k3/8/8/8/4N3/8/8/4R1K1 w - - 0 1'), 'e4c3').inCheck()).toBe(true)
  })
})

describe('repetition', () => {
  it('counts en passant only when the capture is really possible', () => {
    const key = (fen: string) => new Board(fen).key()
    expect(key('4k3/8/8/8/4P3/8/8/4K3 b - e3 0 1')).toBe(key('4k3/8/8/8/4P3/8/8/4K3 b - - 0 1'))
    expect(key('4k3/8/8/8/3pP3/8/8/4K3 b - e3 0 1')).not.toBe(key('4k3/8/8/8/3pP3/8/8/4K3 b - - 0 1'))
    // The pawn is there, but taking would open the rank to the black king.
    expect(key('8/8/8/8/k2pP2R/8/8/4K3 b - e3 0 1')).toBe(key('8/8/8/8/k2pP2R/8/8/4K3 b - - 0 1'))
  })
  // White is far behind, but Qe8+ and Qh5+ give perpetual check.
  it.each([false, true])('saves a lost game by perpetual check (strong: %s)', (strong) => {
    const b = new Board('6k1/6p1/8/7Q/8/8/qr4PP/7K w - - 0 1')
    if (strong) expect(Math.abs(deepSearch(b, { until: Infinity, left: Infinity, past: new Set() })(7, -Infinity, Infinity, 0))).toBe(0)
    expect(chooseMove('6k1/6p1/8/7Q/8/8/qr4PP/7K w - - 0 1', { depth: 7, quiesce: true, noise: 0, blunder: 0, timeMs: 20000, strong })).toBe('h5e8')
  }, 60000)
  it.each([false, true])('a winning side does not let the other side repeat (strong: %s)', (strong) => {
    const fen = '7k/8/8/8/8/8/R7/1R4K1 w - - 10 1'
    const level = { depth: 3, quiesce: true, noise: 0, blunder: 0, timeMs: 20000, strong }
    const usual = chooseMove(fen, level, () => 0.5)!
    const b = play(new Board(fen), usual)
    // Every answer to that move leads back to a position that was on the board before.
    const back = new Chess(fen)
    back.move(usual)
    const seen = b.legal().map((m) => { const c = new Chess(back.fen()); c.move(moveToUci(m)); return positionKey(c.fen()) })
    expect(chooseMove(fen, level, () => 0.5, seen)).not.toBe(usual)
  })
  it('knows the positions of the game so far', () => {
    // Every move goes back to a position that was on the board before.
    const now = new Board('7k/8/8/8/8/8/R7/1R4K1 w - - 10 1')
    const past = [...now.legal()].map((m) => { const u = now.make(m); const k = now.key(); now.unmake(m, u); return k })
    const look = (seen: number[]) => Math.abs(deepSearch(now, { until: Infinity, left: Infinity, past: new Set(seen) })(1, -Infinity, Infinity, 0))
    expect(look(past)).toBe(0)
    expect(look([])).toBeGreaterThan(500)
  })
})

describe('draws without enough pieces', () => {
  it.each([
    ['8/8/4k3/8/8/3K4/8/8', true], ['8/8/4k3/8/8/3KN3/8/8', true], ['8/8/4kb2/8/8/3K4/8/8', true],
    // Bishops on squares of one color, on both sides or one.
    ['8/8/4kb2/8/8/3KB3/8/8', true], ['8/8/4k1b1/8/8/3KB3/8/8', false], ['8/8/4k3/8/8/3KBB2/8/8', false],
    // Mate is possible with help, so these are not drawn by rule.
    ['8/8/4k3/8/8/3KNN2/8/8', false], ['8/8/4kn2/8/8/3KN3/8/8', false], ['8/8/4kb2/8/8/3KN3/8/8', false], ['8/8/4k3/8/8/3K3P/8/8', false]
  ])('%s: %s', (board, drawn) => {
    const b = new Board(`${board} w - - 0 1`)
    expect(dead(b)).toBe(drawn)
    if (drawn) expect([evaluate(b), judge(b)]).toEqual([0, 0])
    else if (board.includes('NN')) expect(evaluate(b)).not.toBe(0)
  })
})

it('answers in time even when the first search is cut short', () => {
  const level = { depth: 6, quiesce: true, noise: 0, blunder: 0, timeMs: 0 }
  for (const strong of [false, true]) {
    const t = Date.now()
    expect(legal(KIWIPETE)).toContain(chooseMove(KIWIPETE, { ...level, strong }))
    expect(Date.now() - t).toBeLessThan(1000)
  }
})

it('a careful bot does not grab what costs more than it wins, and a careless one still does', () => {
  const b = new Board('4k3/8/2p5/3p4/8/8/8/3QK3 w - - 0 1')
  const take = b.legal().find((m) => moveToUci(m) === 'd1d5') as Move
  expect(liking(b, take, 'grab')).toBeGreaterThan(0.6)
  expect(liking(b, take, 'grab', true)).toBe(0)
})
