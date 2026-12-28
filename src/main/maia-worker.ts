// Runs Maia's network in its own process. In the app's own process it kept ChessLab from closing completely about one time in three.
import { maiaMove, type MaiaFiles } from './maia'

export interface MaiaJob { id: number; files: MaiaFiles; fens: string[]; legal: string[]; rating: number }

process.parentPort.on('message', async ({ data: { id, files, fens, legal, rating } }: { data: MaiaJob }) => {
  try { process.parentPort.postMessage({ id, uci: await maiaMove(files, fens, legal, rating) }) } catch (e) { process.parentPort.postMessage({ id, error: (e as Error).message }) }
})
