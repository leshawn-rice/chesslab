// Cases raised by outside reviews of the house engine and the Maia code.
import { describe, expect, it } from 'vitest'
import { Chess, type Square } from 'chess.js'
import { Board, chooseMove, evaluate, moveToUci, positionKey } from '@shared/engine'
import { encodeBoard, MAIA_MOVES, mirrorFen, mirrorMove, maia2Index, policyOf, samplePolicy } from '@shared/maia'
import { bookMove, OPENINGS } from '@shared/openings'
import { loadPuzzles } from '../src/main/content'

const level = { depth: 1, quiesce: true, noise: 0, blunder: 0, timeMs: 2000 }
const seeded = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646

describe('draws', () => {
  it('a winning bot never stalemates a bare king, even looking one move ahead', () => {
    const random = seeded(3)
    const square = () => 'abcdefgh'[Math.floor(random() * 8)] + Math.ceil(random() * 8)
    for (let tried = 0; tried < 300; ) {
      const g = new Chess()
      g.clear()
      if (!g.put({ type: 'k', color: 'b' }, ['a8', 'b8', 'h8', 'a7'][tried % 4] as Square) || !g.put({ type: 'k', color: 'w' }, square() as Square) || !g.put({ type: 'q', color: 'w' }, square() as Square)) continue
      const fen = g.fen()
      let played: Chess
      try { played = new Chess(fen) } catch { continue }
      if (g.isAttacked(g.findPiece({ type: 'k', color: 'b' })[0], 'w') || !/K/.test(fen) || !/k/.test(fen) || !/Q/.test(fen)) continue
      tried++
      played.move(chooseMove(fen, level)!)
      expect(played.isStalemate(), fen).toBe(false)
    }
  })
  it('a winning bot avoids repeating a position', () => {
    const g = new Chess('7k/8/8/8/8/8/R7/1R4K1 w - - 0 1')
    const plain = chooseMove(g.fen(), { ...level, depth: 1 })!
    const after = new Chess(g.fen())
    after.move(plain)
    expect(chooseMove(g.fen(), { ...level, depth: 1 }, Math.random, [positionKey(after.fen())])).not.toBe(plain)
  })
  it('knows the fifty-move rule and bare kings are draws', () => {
    // Only the pawn move resets the count; everything else is a draw on the spot.
    expect(chooseMove('7k/8/8/8/8/8/P7/K6R w - - 99 90', level)).toMatch(/^a2/)
    expect(evaluate(new Board('7k/8/8/8/8/8/8/KN6 w - - 0 1'))).toBe(0)
    expect(evaluate(new Board('7k/8/8/8/8/8/8/KR6 w - - 0 1'))).toBeGreaterThan(400)
  })
})

describe('board', () => {
  it('ignores castling rights without a king and rook at home', () => {
    const castles = (fen: string) => new Board(fen).legal().filter((m) => m.flag === 2).length
    expect(castles('4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1')).toBe(2)
    expect(castles('4k3/8/8/8/8/8/8/R3K3 w KQ - 0 1')).toBe(1)
    expect(castles('4k3/8/8/8/8/8/8/R2K3R w KQ - 0 1')).toBe(0)
  })
  it('never castles into, through or out of check', () => {
    const moves = (fen: string) => new Board(fen).legal().filter((m) => m.flag === 2).length
    for (const file of ['e', 'f', 'g']) {
      const row = [...'11111111']
      row['abcdefgh'.indexOf(file)] = 'r'
      expect(moves(`k7/8/8/8/${row.join('')}/8/8/4K2R w K - 0 1`), file).toBe(0)
    }
  })
  it('make and unmake restore everything, and legal moves match chess.js', () => {
    const random = seeded(7)
    for (const p of loadPuzzles('content').filter((_, i) => i % 40 === 0)) {
      const b = new Board(p.fen)
      const state = () => JSON.stringify([[...b.sq], b.turn, b.castling, b.ep, b.kings, b.half])
      const before = state()
      const walk = (depth: number) => {
        for (const m of b.legal()) {
          const s = state()
          const u = b.make(m)
          if (depth && random() < 0.2) walk(depth - 1)
          b.unmake(m, u)
          if (state() !== s) throw new Error(`not restored in ${p.fen}`)
        }
      }
      walk(2)
      expect(state()).toBe(before)
      expect(b.legal().length, p.fen).toBe(new Chess(p.fen).moves().length)
    }
  })
  it('keeps to its time limit, and always finishes one full look', () => {
    const fen = 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1'
    const started = Date.now()
    chooseMove(fen, { ...level, depth: 20, timeMs: 300 })
    expect(Date.now() - started).toBeLessThan(600)
    expect(chooseMove('4k3/8/8/3q4/8/2N5/8/4K3 w - - 0 1', { ...level, timeMs: 0 })).toBe('c3d5')
  })
  it('gives the same move for the same seed', () => {
    const pick = () => chooseMove(new Chess().fen(), { depth: 2, quiesce: true, noise: 80, blunder: 0.2, timeMs: 5000 }, seeded(42))
    expect(pick()).toBe(pick())
  })
})

describe('Maia', () => {
  it('has every legal move of every puzzle position in its move list, for both colors', () => {
    const known = new Set(MAIA_MOVES)
    for (const p of loadPuzzles('content')) {
      const b = new Board(p.fen)
      for (const m of b.legal().map(moveToUci)) if (!known.has(b.turn === 1 ? m : mirrorMove(m))) throw new Error(`${m} in ${p.fen}`)
    }
  })
  it('covers castling, en passant and every promotion', () => {
    const known = new Set(MAIA_MOVES)
    for (const m of ['e1g1', 'e1c1', 'e5d6', 'a7a8q', 'a7a8r', 'a7a8b', 'a7a8n', 'a7b8q', 'h7g8n']) expect(known).toContain(m)
  })
  it('mirrors a position and back without change', () => {
    const fen = 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R b KQkq e3 0 1'
    expect(mirrorFen(mirrorFen(fen))).toBe(fen)
    const start = new Chess().fen()
    expect([...encodeBoard(mirrorFen(start.replace(' w ', ' b ')))]).toEqual([...encodeBoard(start)])
  })
  it('stops with a clear message instead of playing on bad numbers', () => {
    const logits = new Float32Array(MAIA_MOVES.length)
    const index = (uci: string) => maia2Index(uci, false)
    expect(() => policyOf(logits, 1880, ['a1c4'], index)).toThrow(/a1c4/)
    expect(() => policyOf(new Float32Array(10), 1880, ['e2e4'], index)).toThrow(/1880/)
    expect(() => policyOf(logits.fill(NaN), 1880, ['e2e4'], index)).toThrow()
    expect(() => samplePolicy([])).toThrow()
  })
})

describe('opening book', () => {
  it('has only legal lines, and reaches the end of each one', () => {
    for (const o of OPENINGS) {
      const g = new Chess()
      for (const san of o.line.split(' ')) expect(() => g.move(san), `${o.name}: ${san}`).not.toThrow()
    }
  })
  it('matches favorite openings whatever their case', () => expect(bookMove(['e2e4'], ['caro-kann'])).toBe('c7c6'))
})
