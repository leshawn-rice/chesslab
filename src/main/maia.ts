import { existsSync } from 'node:fs'
import type { InferenceSession, Tensor } from 'onnxruntime-node'
import { eloBucket, encodeBoard, mirrorFen, movePolicy, samplePolicy } from '@shared/maia'

let session: Promise<{ ort: typeof import('onnxruntime-node'); s: InferenceSession }> | null = null

export async function maiaMove(modelFile: string, fen: string, legal: string[], elo: number): Promise<string> {
  if (!existsSync(modelFile)) throw new Error("Maia's network file is missing. See the README for how to build it.")
  session ??= import('onnxruntime-node').then(async (ort) => ({ ort, s: await ort.InferenceSession.create(modelFile) }))
  session.catch(() => (session = null))
  const { ort, s } = await session
  const black = fen.split(' ')[1] === 'b'
  const rating = (): Tensor => new ort.Tensor('int64', BigInt64Array.from([BigInt(eloBucket(elo))]), [1])
  const out = await s.run({
    board: new ort.Tensor('float32', encodeBoard(black ? mirrorFen(fen) : fen), [1, 18, 8, 8]),
    elo_self: rating(),
    elo_oppo: rating()
  })
  return samplePolicy(movePolicy(out.policy.data as Float32Array, legal, black))
}
