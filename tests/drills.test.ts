import { loadPuzzles } from '../src/main/content'
import { Chess, type Square } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { placementOf, piecesOf } from '@shared/position'
import { Trainer } from '../src/main/practice'
import { Store } from '../src/main/store'
import { attackedBy, ATTACK_LEVELS, attackQuestion, bishopHops, bishopTask, compareBoards, drillQuestion, FEWEST_PIECES, freePiece, knightRoute, knightTask, loosePiece, MOST_PIECES, nextLength, nextPieces, shortest, visualizeQuestion } from '@shared/drills'

const puzzles = loadPuzzles('content')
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

describe('picturing the board', () => {
  it('knows the same attacked squares as the rules do', () => {
    const levels = new Map<number, number>()
    for (let i = 0; i < 700; i++) {
      const level = i % ATTACK_LEVELS.length, q = attackQuestion(level, random)
      const c = new Chess(`${placementOf(q.pieces)} w - - 0 1`, { skipValidation: true })
      const real = [...'abcdefgh'].flatMap((f) => [1, 2, 3, 4, 5, 6, 7, 8].map((r) => f + r)).filter((s) => c.attackers(s as Square, q.pieces[q.from][0] as 'w' | 'b').includes(q.from as Square))
      expect([...q.squares].sort(), placementOf(q.pieces)).toEqual(real.sort())
      expect(q.hidden).toBe(ATTACK_LEVELS[level].hidden)
      expect(q.squares.length).toBeLessThanOrEqual(14)
      levels.set(level, Object.keys(q.pieces).length)
    }
    expect([...levels].sort((a, b) => a[0] - b[0]).map(([, n]) => n - 1)).toEqual(ATTACK_LEVELS.map((l) => l.others))
    expect(attackedBy({ a2: 'wP' }, 'a2')).toEqual(['b3'])
  })
  it('gives bishops a way around their pawns that is as short as it says', () => {
    const seen = new Map<number, number>(), start = Date.now()
    for (let i = 0; i < 300; i++) {
      const t = bishopTask(random), way = shortest(t.from, t.to, bishopHops(t.pawns))
      expect(way).toHaveLength(t.moves)
      expect(way.at(-1)).toBe(t.to)
      expect(t.pawns).not.toContain(t.to)
      // chess.js agrees with every step.
      let at = t.from
      for (const s of way) {
        const c = new Chess(`${placementOf({ ...Object.fromEntries(t.pawns.map((p) => [p, 'wP'])), [at]: 'wB' })} w - - 0 1`, { skipValidation: true })
        expect(c.moves({ square: at as Square, verbose: true }).map((m) => m.to)).toContain(s)
        at = s
      }
      seen.set(t.moves, (seen.get(t.moves) ?? 0) + 1)
    }
    expect([...seen.keys()].sort()).toEqual([2, 3, 4])
    expect(Date.now() - start).toBeLessThan(15000)
    expect(shortest('a1', 'a2', bishopHops([]))).toEqual([])
  })
  it('compares a rebuilt board, and grows with perfect ones', () => {
    const want = { e1: 'wK', e8: 'bK', d4: 'wN' }
    expect(compareBoards(want, want)).toEqual({ right: 3, missing: [], extra: [] })
    const r = compareBoards(want, { e1: 'wK', e8: 'wK', d5: 'wN' })
    expect(r).toEqual({ right: 1, missing: ['e8', 'd4'], extra: ['d5'] })
    expect([nextPieces(3, r), nextPieces(8, { right: 7, missing: ['a1'], extra: [] }), nextPieces(8, { right: 8, missing: [], extra: [] }), nextPieces(9, { right: 5, missing: ['a', 'b', 'c', 'd'], extra: [] }), nextPieces(MOST_PIECES, { right: 20, missing: [], extra: [] })]).toEqual([FEWEST_PIECES, 8, 9, 8, MOST_PIECES])
  })
  it('has real positions of nearly every size to remember', () => {
    const s = new Store(':memory:'), boards = new Trainer(s, () => puzzles).boards()
    const sizes = Object.keys(boards).map(Number)
    expect(Math.max(...sizes)).toBe(MOST_PIECES)
    for (let n = 5; n <= MOST_PIECES; n++) expect(boards[n]?.length, String(n)).toBeGreaterThan(3)
    for (const [n, list] of Object.entries(boards)) for (const fen of list) expect(Object.keys(piecesOf(fen))).toHaveLength(Number(n))
    s.close()
  })
})
