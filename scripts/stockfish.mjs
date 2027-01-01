// Starts the Stockfish that the app contains, for the scripts that check and measure things. Each script reads the scores in its own way,
// because its limits were chosen for that.
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

export const STOCKFISH = fileURLToPath(new URL('../node_modules/stockfish/bin/stockfish-19-lite-single.js', import.meta.url))
export function startStockfish(onLine) {
  const sf = spawn(process.execPath, [STOCKFISH])
  createInterface({ input: sf.stdout }).on('line', onLine)
  return { pid: sf.pid, send: (text) => { sf.stdin.write(`${text}\n`) }, quit: () => { sf.kill() } }
}
