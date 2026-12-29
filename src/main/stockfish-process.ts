import { utilityProcess } from 'electron'
import type { OpenEngine } from './uci'

/** Starts Stockfish in a process of ChessLab's own, through stockfish-worker.ts. */
export const openStockfish = (worker: string, script: string): OpenEngine => (onLine, onClose) => {
  const w = utilityProcess.fork(worker, [script], { serviceName: 'ChessLab Stockfish', stdio: 'ignore' })
  w.on('message', (text: string) => { for (const line of text.split('\n')) onLine(line) })
  w.on('exit', () => onClose())
  // Electron ignores kill() until the process has started.
  let over = false
  w.on('spawn', () => { if (over) w.kill() })
  return { pid: () => w.pid, send: (line) => w.postMessage(line), kill: () => { over = true; w.kill() } }
}
