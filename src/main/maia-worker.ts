// Runs Maia's network in its own process. In the app's own process it kept ChessLab from closing completely about one time in three.
import type { HumanLevel } from '@shared/human'
import { humanMove, maiaMove, type MaiaFiles } from './maia'

export interface MaiaJob { id: number; files: MaiaFiles; fens: string[]; legal: string[]; /** A playing strength, or an opponent of the gauntlet. */ as: number | HumanLevel; timeMs?: number }

process.parentPort.on('message', async ({ data: { id, files, fens, legal, as, timeMs } }: { data: MaiaJob }) => {
  try { process.parentPort.postMessage({ id, uci: await (typeof as === 'number' ? maiaMove(files, fens, legal, as) : humanMove(files, fens, legal, as, timeMs)) }) } catch (e) { process.parentPort.postMessage({ id, error: (e as Error).message }) }
})
