import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { Chess } from 'chess.js'
import { askFor, eloBucket, MAIA_MOVES, samplePolicy } from '@shared/maia'
import { encodeHistory, MAIA3_MOVES, MAIA3_SEEN, maia3Index } from '@shared/maia3'
import { maiaMove, maiaPolicy } from '../src/main/maia'

const ref = JSON.parse(readFileSync('tests/fixtures/maia-reference.json', 'utf8'))
const ref3 = JSON.parse(readFileSync('tests/fixtures/maia3-reference.json', 'utf8'))
const maia2 = 'models/maia2-rapid.onnx', maia3 = 'models/maia3-5m.onnx'
const legal = (fen: string) => new Chess(fen).moves({ verbose: true }).map((m) => m.lan)

describe('Maia-2', () => {
  it('asks for more or less than the rating, as measured', () => {
    expect([1000, 1225, 1300, 1450, 1500, 1600, 2000].map((r) => askFor(r))).toEqual([1000, 1000, 1167, 1500, 1700, 2000, 2000])
  })

  it('uses the original move list and rating groups', () => {
    expect(MAIA_MOVES).toHaveLength(ref.moves)
    expect([999, 1100, 1199, 1500, 1999, 2000].map(eloBucket)).toEqual([0, 1, 1, 5, 9, 10])
  })
  it('never samples a very unlikely move', () => {
    const p = [{ uci: 'a', p: 0.9 }, { uci: 'b', p: 0.08 }, { uci: 'c', p: 0.02 }]
    expect(samplePolicy(p, () => 0.999999)).toBe('a')
  })
  it.skipIf(!existsSync(maia2))('gives the same probabilities as the original PyTorch network', async () => {
    for (const c of ref.cases) {
      const got = await maiaPolicy({ maia3: '', maia2 }, [c.fen], legal(c.fen), c.elo)
      for (const [uci, p] of c.top) expect(got.find((m) => m.uci === uci)!.p).toBeCloseTo(p, 3)
    }
  })
})

describe('Maia-3', () => {
  it('asks for more or less than the rating, as measured', () => {
    expect([1000, 1200, 1280, 1400, 1500, 1550, 1600, 2000].map((r) => askFor(r, MAIA3_SEEN))).toEqual([1000, 1000, 1000, 1273, 1500, 1750, 2000, 2000])
  })
  it('sees the board from the side to move, and fills a short game with its first position', () => {
    const g = new Chess(), start = g.fen()
    g.move('e4')
    const t = encodeHistory([start, g.fen()]), at = (square: number, position: number, piece: number) => t[square * 96 + position * 12 + piece]
    // Seven times the start, seen by White, then the board after e4, seen by Black: its pawn on e4 is an enemy pawn on e5.
    expect([0, 6].map((p) => at(12, p, 0))).toEqual([1, 1])
    expect(at(36, 7, 6)).toBe(1)
    expect(t.reduce((a, b) => a + b, 0)).toBe(32 * 8)
  })
  it('has its own place for every move', () => {
    expect(ref3.moves).toBe(MAIA3_MOVES)
    expect([maia3Index('a1a1', false), maia3Index('h8h8', false), maia3Index('a7a8q', false), maia3Index('h2h1n', true)]).toEqual([0, 4095, 4096, 4351])
  })
  it.skipIf(!existsSync(maia3))('gives the same probabilities as the original PyTorch network', async () => {
    for (const c of ref3.cases) {
      const g = new Chess(c.fen), fens = [g.fen(), ...c.moves.map((m: string) => { g.move(m); return g.fen() })]
      const got = await maiaPolicy({ maia3, maia2: '' }, fens, legal(g.fen()), c.elo)
      for (const [uci, p] of c.top) expect(got.find((m) => m.uci === uci)!.p).toBeCloseTo(p, 3)
    }
  })
  it.skipIf(!existsSync(maia2))('is replaced by Maia-2 when it is not there', async () => {
    const start = new Chess().fen()
    expect(legal(start)).toContain(await maiaMove({ maia3: 'missing.onnx', maia2 }, [start], legal(start), 1400))
    await expect(maiaMove({ maia3: 'missing.onnx', maia2: 'missing.onnx' }, [start], legal(start), 1400)).rejects.toThrow('missing')
  })
})
