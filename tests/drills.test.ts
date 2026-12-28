import { readFileSync } from 'node:fs'
import { Chess, type Square } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { drillQuestion, freePiece, knightRoute, knightTask, loosePiece, nextLength, visualizeQuestion } from '@shared/drills'

const puzzles = JSON.parse(readFileSync('content/puzzles.json', 'utf8'))
let seed = 7
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647

describe('drills', () => {
  it('know a piece that can be taken for nothing', () => {
    expect(freePiece('4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1')).toEqual({ square: 'd5', type: 'n', by: 'd1' })
    expect(freePiece('4k3/8/4p3/3n4/8/8/8/3RK3 w - - 0 1')).toBeNull()
    // Two of them would make two right answers.
    expect(freePiece('4k3/8/8/3n4/8/8/8/n2RK3 w - - 0 1')).toBeNull()
  })
  it('know a piece that nothing protects', () => {
    expect(loosePiece('4k3/8/8/8/3N4/8/3BB3/4K3 w - - 0 1', 'w')).toEqual({ square: 'd4', type: 'n' })
    // A pinned protector is open to argument.
    expect(loosePiece('4r1k1/8/8/8/3N4/8/3BB3/4K3 w - - 0 1', 'w')).toBeNull()
  })
  it('ask only questions with one right answer', () => {
    const seen = new Set<string>()
    for (let i = 0; i < 300; i++) {
      const q = drillQuestion('threats', puzzles, 400 + (i % 14) * 100, 0, random)
      seen.add(q.answer.kind + q.prompt.includes('taken'))
      if (q.answer.kind === 'mate') expect(new Chess(q.fen).moves().some((m) => m.endsWith('#'))).toBe(true)
      if (q.answer.kind === 'square') expect(new Chess(q.fen).get(q.answer.square as Square)?.color).toBe(q.view[0])
    }
    expect(seen.size).toBe(3)
  })
  it('follow written moves to the position they lead to', () => {
    const seen = new Set<string>()
    for (let i = 0; i < 300; i++) {
      const length = 2 + (i % 7)
      const q = drillQuestion('visualize', puzzles, 900, length, random)
      const c = new Chess(q.fen)
      const sans = q.line!.split(' ').filter((t) => !/^\d+\.+$/.test(t))
      expect(sans).toHaveLength(length)
      for (const s of sans) c.move(s)
      expect(c.fen()).toBe(q.after.fen)
      seen.add(q.prompt.split(' ')[0] + q.prompt.split(' ')[1])
      if (q.answer.kind === 'choice') {
        const { options, right } = q.answer
        expect(new Set(options).size).toBe(options.length)
        const at = / ([a-h][1-8]) now\?/.exec(q.prompt)?.[1]
        if (q.prompt.startsWith('What is')) expect(options[right] === 'Nothing').toBe(!c.get(at as Square))
        if (q.prompt.startsWith('Does')) expect(right === 0).toBe(c.isAttacked(at as Square, q.prompt.includes('White') ? 'w' : 'b'))
        if (q.prompt.includes('checkmate')) options.forEach((o, n) => { const x = new Chess(c.fen()); x.move(o); expect(x.isCheckmate()).toBe(n === right) })
      }
    }
    expect(seen.size).toBeGreaterThanOrEqual(5)
  })
  it('ask where a piece ended up after several moves', () => {
    const q = visualizeQuestion({ fen: new Chess().fen(), moves: ['g1f3', 'd7d5', 'f3e5', 'd5d4'] }, 4, () => 0)
    expect(q).toMatchObject({ line: '1. Nf3 d5 2. Ne5 d4', prompt: 'Where is the knight from g1 now? Click the square.', answer: { square: 'e5' } })
  })
  it('get longer and shorter with the answers', () => {
    expect(nextLength(2, 0, true)).toEqual({ length: 2, run: 1 })
    expect(nextLength(2, 1, true)).toEqual({ length: 3, run: 0 })
    expect([nextLength(3, 1, false).length, nextLength(2, 0, false).length, nextLength(8, 1, true).length]).toEqual([2, 2, 8])
  })
  it('find the shortest knight routes', () => {
    expect([knightRoute('a1', 'b3').length, knightRoute('a1', 'b2').length, knightRoute('a1', 'h8').length, knightRoute('d4', 'd5').length]).toEqual([1, 4, 6, 3])
    for (let i = 0; i < 50; i++) { const t = knightTask(random); expect(t.moves).toBe(knightRoute(t.from, t.to).length); expect([2, 3, 4]).toContain(t.moves) }
  })
})
