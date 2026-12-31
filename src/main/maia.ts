import { existsSync } from 'node:fs'
import type { InferenceSession, Tensor } from 'onnxruntime-node'
import { askFor, eloBucket, encodeBoard, MAIA2_SEEN, MAIA_MOVES, maia2Index, mirrorFen, policyOf, samplePolicy } from '@shared/maia'
import { huntMove, pickHuman, weigh, type HumanLevel } from '@shared/human'
import { encodeHistory, MAIA3_MOVES, MAIA3_SEEN, maia3Index } from '@shared/maia3'

/** The networks Maia can use. Without Maia-3, as in a copy that may not include it, Maia-2 takes its place. */
export interface MaiaFiles { maia3: string; maia2: string }
export const hasMaia3 = (files: MaiaFiles): boolean => existsSync(files.maia3)

type Ort = typeof import('onnxruntime-node')
const sessions = new Map<string, Promise<{ ort: Ort; s: InferenceSession }>>()
function open(file: string): Promise<{ ort: Ort; s: InferenceSession }> {
  let made = sessions.get(file)
  if (!made) {
    made = import('onnxruntime-node').then(async (ort) => ({ ort, s: await ort.InferenceSession.create(file).catch((e: Error) => { throw new Error(`Maia's network file could not be loaded. It may be damaged, and installing ChessLab again puts it back. (${e.message.slice(0, 200)})`) }) }))
    made.catch(() => sessions.delete(file))
    sessions.set(file, made)
  }
  return made
}

/** How likely a person of a rating group is to play each legal move. `fens` holds the positions of the game so far, the current one last. */
export async function maiaPolicy(files: MaiaFiles, fens: string[], legal: string[], elo: number): Promise<Array<{ uci: string; p: number }>> {
  const fen = fens.at(-1)!, black = fen.split(' ')[1] === 'b'
  if (hasMaia3(files)) {
    const { ort, s } = await open(files.maia3)
    const rating = (): Tensor => new ort.Tensor('float32', Float32Array.from([elo]), [1])
    const out = await s.run({ tokens: new ort.Tensor('float32', encodeHistory(fens), [1, 64, 96]), elo_self: rating(), elo_oppo: rating() })
    return policyOf(out.policy.data as Float32Array, MAIA3_MOVES, legal, (uci) => maia3Index(uci, black))
  }
  if (!existsSync(files.maia2)) throw new Error("Maia's network file is missing. See the README for how to build it.")
  const { ort, s } = await open(files.maia2)
  const rating = (): Tensor => new ort.Tensor('int64', BigInt64Array.from([BigInt(eloBucket(elo))]), [1])
  const out = await s.run({
    board: new ort.Tensor('float32', encodeBoard(black ? mirrorFen(fen) : fen), [1, 18, 8, 8]),
    elo_self: rating(),
    elo_oppo: rating()
  })
  return policyOf(out.policy.data as Float32Array, MAIA_MOVES.length, legal, (uci) => maia2Index(uci, black))
}

/** A move by an opponent in the gauntlet: what people would play here, seen through its own strengths and failings. */
export async function humanMove(files: MaiaFiles, fens: string[], legal: string[], level: HumanLevel, timeMs?: number, random: () => number = Math.random): Promise<string> {
  return huntMove(fens, random) ?? pickHuman(weigh(await maiaPolicy(files, fens, legal, level.ask), fens, level, timeMs), random)
}

/** A move at a playing strength. */
export async function maiaMove(files: MaiaFiles, fens: string[], legal: string[], rating: number): Promise<string> {
  return samplePolicy(await maiaPolicy(files, fens, legal, askFor(rating, hasMaia3(files) ? MAIA3_SEEN : MAIA2_SEEN)))
}
