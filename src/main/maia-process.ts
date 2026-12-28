import { utilityProcess, type UtilityProcess } from 'electron'
import type { maiaMove } from './maia'
import type { MaiaJob } from './maia-worker'

/** Asks Maia for moves in a process of its own. It starts with the first move and stays until ChessLab closes. */
export class MaiaProcess {
  private worker: UtilityProcess | null = null
  private waiting = new Map<number, { resolve: (uci: string) => void; reject: (e: Error) => void }>()
  private next = 1
  private closed = false

  constructor(private readonly script: string) {}

  move: typeof maiaMove = (files, fens, legal, rating) => {
    if (this.closed) return Promise.reject(new Error('ChessLab is closing.'))
    const w = (this.worker ??= this.start()), id = this.next++
    return new Promise((resolve, reject) => {
      this.waiting.set(id, { resolve, reject })
      w.postMessage({ id, files, fens, legal, rating } satisfies MaiaJob)
    })
  }

  private start(): UtilityProcess {
    const w = utilityProcess.fork(this.script, [], { serviceName: 'ChessLab Maia', stdio: 'ignore' })
    w.on('message', ({ id, uci, error }: { id: number; uci?: string; error?: string }) => {
      const job = this.waiting.get(id)
      this.waiting.delete(id)
      if (uci) job?.resolve(uci)
      else job?.reject(new Error(error ?? 'Maia gave no move.'))
    })
    w.on('exit', () => {
      if (this.worker === w) this.worker = null
      for (const job of this.waiting.values()) job.reject(new Error('Maia stopped working. Try again.'))
      this.waiting.clear()
    })
    return w
  }

  close(): void {
    this.closed = true
    this.worker?.kill()
  }
}
