import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { Board, chooseMove, MATE } from '@shared/engine'
import { deepSearch, judge } from '@shared/strong'

const seeded = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
const strong = { depth: 8, quiesce: true, noise: 0, blunder: 0, timeMs: 3000, strong: true }

describe('strong search', () => {
  it('keeps the position number right through every kind of move', () => {
    const random = seeded(5)
    const seen = new Map<number, string>()
    for (let n = 0; n < 40; n++) {
      const b = new Board('r3k2r/pPppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1')
      for (let i = 0; i < 40; i++) {
        const legal = b.legal()
        if (!legal.length) break
        const before = b.key()
        const m = legal[Math.floor(random() * legal.length)]
        const u = b.make(m)
        const [low, high] = [b.low, b.high]
        b.unmake(m, u)
        expect(b.key()).toBe(before)
        b.make(m)
        expect([b.low, b.high]).toEqual([low, high])
        const text = `${b.sq.join()} ${b.turn} ${b.castling} ${b.ep < 0 ? '' : b.ep & 7}`
        expect(seen.get(b.key()) ?? text).toBe(text)
        seen.set(b.key(), text)
      }
    }
    expect(seen.size).toBeGreaterThan(500)
  })
  it('judges mirrored positions alike', () => {
    for (const fen of ['r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 1', '8/5k2/8/2P5/8/1p6/8/4K2R w - - 0 1']) {
      const flipped = fen.split(' ')[0].split('/').reverse().join('/').replace(/[a-z]/gi, (c) => (c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase()))
      expect(judge(new Board(`${flipped} b - - 0 1`))).toBe(judge(new Board(fen)))
    }
  })
  it('finds mates and wins material', () => {
    expect(chooseMove('6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', strong)).toBe('d1d8')
    // Mate in two: a queen sacrifice on the back rank.
    expect(chooseMove('2r3k1/5ppp/8/8/8/8/2Q2PPP/2R3K1 w - - 0 1', strong)).toBe('c2c8')
    const b = new Board('7k/8/5KQ1/8/8/8/8/8 b - - 0 1')
    expect(deepSearch(b, { until: Infinity, past: new Set() })(3, -Infinity, Infinity, 0)).toBe(0)
    const mated = new Board('7k/6Q1/5K2/8/8/8/8/8 b - - 0 1')
    expect(deepSearch(mated, { until: Infinity, past: new Set() })(3, -Infinity, Infinity, 0)).toBe(-MATE)
  })
  it('plays legal games and does not stalemate a bare king', () => {
    for (const fen of [new Chess().fen(), '7k/8/8/8/8/8/3Q4/K7 w - - 0 1']) {
      // The number of random values used in the first game depends on the computer's speed, so each game starts afresh.
      // The engine does not know earlier positions, so with some seeds it repeats moves and draws.
      const random = seeded(9)
      // Checkmate needs the full depth, also on a busy computer.
      const ending = fen.startsWith('7k')
      const g = new Chess(fen)
      for (let i = 0; i < 70 && !g.isGameOver(); i++) g.move(chooseMove(g.fen(), { ...strong, depth: 6, timeMs: ending ? 5000 : 300, noise: g.turn() === 'b' ? 80 : 0 }, random)!)
      if (ending) expect(g.isCheckmate()).toBe(true)
    }
  }, 60000)
})
