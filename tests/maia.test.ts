import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { Chess } from 'chess.js'
import { askFor, eloBucket, encodeBoard, MAIA_MOVES, mirrorFen, movePolicy, samplePolicy } from '@shared/maia'

const ref = JSON.parse(readFileSync('tests/fixtures/maia-reference.json', 'utf8'))
const model = 'models/maia2-rapid.onnx'

describe('Maia-2', () => {
  it('asks for more or less than the rating, as measured', () => {
    expect([1000, 1225, 1300, 1450, 1500, 1600, 2000].map(askFor)).toEqual([1000, 1000, 1167, 1500, 1700, 2000, 2000])
  })

  it('uses the original move list and rating groups', () => {
    expect(MAIA_MOVES).toHaveLength(ref.moves)
    expect([999, 1100, 1199, 1500, 1999, 2000].map(eloBucket)).toEqual([0, 1, 1, 5, 9, 10])
  })
  it('never samples a very unlikely move', () => {
    const p = [{ uci: 'a', p: 0.9 }, { uci: 'b', p: 0.08 }, { uci: 'c', p: 0.02 }]
    expect(samplePolicy(p, () => 0.999999)).toBe('a')
  })
  it.skipIf(!existsSync(model))('gives the same probabilities as the original PyTorch network', async () => {
    const ort = await import('onnxruntime-node')
    const s = await ort.InferenceSession.create(model)
    for (const c of ref.cases) {
      const black = c.fen.split(' ')[1] === 'b'
      const elo = () => new ort.Tensor('int64', BigInt64Array.from([BigInt(eloBucket(c.elo))]), [1])
      const out = await s.run({ board: new ort.Tensor('float32', encodeBoard(black ? mirrorFen(c.fen) : c.fen), [1, 18, 8, 8]), elo_self: elo(), elo_oppo: elo() })
      const got = movePolicy(out.policy.data as Float32Array, new Chess(c.fen).moves({ verbose: true }).map((m) => m.lan), black)
      for (const [uci, p] of c.top) expect(got.find((m) => m.uci === uci)!.p).toBeCloseTo(p, 3)
    }
  })
})
