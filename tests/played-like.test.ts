import { describe, expect, it } from 'vitest'
import { likely, situations, tablesOf } from '@shared/played-like'
import human from '@shared/human-play.json'
import type { Evaluation } from '@shared/review'

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const even = (n: number): Evaluation[] => Array.from({ length: n + 1 }, () => ({ cp: 0, best: null }))
const KINDS = 8, cell = (m: number) => Math.floor(m / KINDS), phase = (m: number) => Math.floor(cell(m) / 20)
const tables = tablesOf(human.rapid.curves)

describe('what a game was played like', () => {
  it('sorts moves by situation and by what they gave up', () => {
    // White takes a knight that Black just lost for nothing.
    const evals = even(4)
    evals[2] = { cp: 300, best: null }; evals[3] = { cp: 300, best: null }; evals[4] = { cp: 300, best: null }
    const [w, b] = situations('4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1', ['e1e2', 'd5f4', 'e2f3', 'e8e7'], evals)
    expect(w).toHaveLength(2)
    expect(w.map((m) => m % KINDS)).toEqual([0, 0])
    expect(b[0] % KINDS).toBeGreaterThan(4)
    // White's second move came after a mistake, and these few pieces make an endgame.
    expect((cell(w[1]) >> 1) % 2).toBe(1)
    expect(w.concat(b).every((m) => phase(m) === 2)).toBe(true)
  })
  it('follows castling, promotion and taking in passing', () => {
    const line = ['e2e4', 'a7a6', 'e4e5', 'd7d5', 'e5d6', 'g8f6', 'd6c7', 'g7g6', 'c7b8q', 'f8g7', 'g1f3', 'e8g8']
    const [w, b] = situations(START, line, even(line.length))
    expect(w.length + b.length).toBeGreaterThan(6)
    // The move after a capture knows about it.
    expect(cell(b.at(-3)!) % 2).toBe(1)
    expect(cell(b.at(-1)!) % 2).toBe(0)
  })
  it('leaves out moves before a practice game began and decided positions', () => {
    const line = ['e1e2', 'e8e7', 'e2e3', 'e7e6'], fen = '4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1'
    expect(situations(fen, line, even(4), 2).map((s) => s.length)).toEqual([1, 1])
    expect(situations(fen, line, even(4).map((e) => ({ ...e, cp: 2000 })))).toEqual([[], []])
  })
  it('puts better moves higher, and stays near a known rating', () => {
    const clean = Array.from({ length: 30 }, () => (1 * 5 + 2) * 4 * KINDS), poor = clean.map((m, i) => m + (i % 5 ? 2 : 6))
    const open = { middle: 1300, width: 700 }, known = { middle: 800, width: 150 }
    expect(likely(clean, open, tables, 1)).toBeGreaterThan(likely(poor, open, tables, 1) + 300)
    expect(Math.abs(likely(clean, known, tables, 1) - 800)).toBeLessThan(likely(clean, open, tables, 1) - 800)
    expect(likely([], known, tables, 1)).toBeCloseTo(800, 0)
    // The weakest bot is rated 100, below everyone in the tables.
    expect(likely(clean.map((m) => m + 7), { middle: 100, width: 300 }, tables, 1)).toBeLessThan(450)
  })
})
