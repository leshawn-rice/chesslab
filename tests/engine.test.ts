import { describe, expect, it } from 'vitest'
import { Chess } from 'chess.js'
import { Board, chooseMove, perft } from '@shared/engine'
import { bookMove, openingName } from '@shared/openings'

describe('move generation', () => {
  // Published node counts: https://www.chessprogramming.org/Perft_Results
  it.each([
    ['rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', [20, 400, 8902, 197281]],
    ['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', [48, 2039, 97862]],
    ['8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', [14, 191, 2812, 43238]],
    ['r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', [6, 264, 9467]],
    ['rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', [44, 1486, 62379]]
  ])('matches known counts for %s', (fen, counts) => {
    counts.forEach((n, i) => expect(perft(new Board(fen), i + 1)).toBe(n))
  })
})

const sharp = { depth: 3, quiesce: true, noise: 0, blunder: 0, timeMs: 4000 }

describe('house bot search', () => {
  it('finds mate in one', () => expect(chooseMove('6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', sharp)).toBe('d1d8'))
  it('finds mate in two', () => {
    const g = new Chess('7k/8/8/8/8/8/R7/1R4K1 w - - 0 1')
    for (let i = 0; i < 3; i++) g.move(chooseMove(g.fen(), { ...sharp, depth: 4 })!)
    expect(g.isCheckmate()).toBe(true)
  })
  it('takes a free queen and refuses a protected pawn', () => {
    expect(chooseMove('4k3/8/8/3q4/8/2N5/8/4K3 w - - 0 1', sharp)).toBe('c3d5')
    expect(chooseMove('4k3/8/2p5/3p4/8/8/8/3QK3 w - - 0 1', sharp)).not.toBe('d1d5')
  })
  it('returns null when the game is over', () => expect(chooseMove('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1', sharp)).toBeNull())
  it('only ever plays legal moves, at every noise level', () => {
    for (const noise of [0, 250]) {
      const g = new Chess()
      for (let i = 0; i < 60 && !g.isGameOver(); i++) g.move(chooseMove(g.fen(), { depth: 2, quiesce: true, noise, blunder: noise ? 0.3 : 0, timeMs: 200 })!)
      // Random moves can end in the shortest checkmate there is, after four half moves.
      expect(g.history().length).toBeGreaterThanOrEqual(g.isCheckmate() ? 4 : 11)
    }
  })
})

describe('opening book', () => {
  it('follows a line, prefers favorites, then stops', () => {
    expect(bookMove(['e2e4'], ['Caro-Kann'])).toBe('c7c6')
    expect(bookMove(['a2a3'])).toBeNull()
  })
  it('names an opening', () => expect(openingName(['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4'])).toMatch(/Italian|Two Knights/))
})
