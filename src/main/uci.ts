import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { createInterface } from 'node:readline'
import { dirname } from 'node:path'
import { LINE, type Analysis, type Evaluation } from '@shared/review'

export interface UciCommand { command: string; args: string[]; env?: Record<string, string>; cwd?: string }

/** Talks to one chess engine over the UCI protocol. Requests run one at a time. */
export class UciEngine {
  private proc: ChildProcessWithoutNullStreams | null = null
  private listeners = new Set<(line: string) => void>()
  private queue: Promise<unknown> = Promise.resolve()
  private failure: Error | null = null
  private current = new Map<string, string>()
  name = ''

  constructor(private readonly cmd: UciCommand) {}

  private send(line: string): void {
    this.proc?.stdin.write(line + '\n')
  }

  /** Resolves with the first line that matches, or rejects if the engine stops or stays silent. */
  private until(match: (line: string) => boolean, timeoutMs: number): Promise<string> {
    return new Promise((resolve, reject) => {
      const proc = this.proc
      const finish = (fn: () => void) => {
        clearTimeout(timer)
        this.listeners.delete(onLine)
        proc?.off('close', onClose)
        fn()
      }
      const onLine = (line: string) => { if (match(line)) finish(() => resolve(line)) }
      const onClose = () => finish(() => reject(this.failure ?? new Error('The engine stopped unexpectedly.')))
      const timer = setTimeout(() => finish(() => { this.stop(); reject(new Error('The engine did not answer in time.')) }), timeoutMs)
      if (!proc || this.failure) return onClose()
      this.listeners.add(onLine)
      proc.on('close', onClose)
    })
  }

  private async start(): Promise<void> {
    if (this.proc) return
    this.failure = null
    this.current.clear()
    const proc = spawn(this.cmd.command, this.cmd.args, { env: { ...process.env, ...this.cmd.env }, cwd: this.cmd.cwd ?? dirname(this.cmd.command), windowsHide: true })
    this.proc = proc
    proc.on('error', (e) => { this.failure = new Error(`Could not start the engine: ${e.message}`) })
    proc.stdin.on('error', () => {})
    proc.stderr.resume()
    proc.on('close', () => { if (this.proc === proc) this.proc = null })
    createInterface({ input: proc.stdout }).on('line', (line) => {
      if (line.startsWith('id name ')) this.name = line.slice(8).trim()
      for (const l of [...this.listeners]) l(line)
    })
    const ready = this.until((l) => l.trim() === 'uciok', 30000)
    this.send('uci')
    await ready
  }

  private async configure(options: Record<string, string>): Promise<void> {
    for (const [name, value] of Object.entries(options)) {
      if (this.current.get(name) === value) continue
      this.send(`setoption name ${name} value ${value}`)
      this.current.set(name, value)
    }
    const ready = this.until((l) => l.trim() === 'readyok', 60000)
    this.send('isready')
    await ready
  }

  /** Searches a position and reports the best move with a score from White's side. */
  search(startFen: string, moves: string[], go: string, options: Record<string, string> = {}, timeoutMs = 60000, fresh = false): Promise<Evaluation> {
    const run = async (): Promise<Evaluation> => {
      await this.start()
      await this.configure(options)
      // Forgets earlier searches, so that the same question always gets the same answer.
      if (fresh) this.send('ucinewgame')
      const blackToMove = (startFen.split(' ')[1] === 'b') !== (moves.length % 2 === 1)
      const sign = blackToMove ? -1 : 1
      let cp = 0
      let mate: number | undefined
      let line: string[] = []
      const done = this.until((l) => {
        const m = /\bscore (cp|mate) (-?\d+)\b(?! (?:lowerbound|upperbound))/.exec(l)
        if (m) {
          if (m[1] === 'cp') { cp = Number(m[2]) * sign; mate = undefined }
          else mate = Number(m[2]) * sign
          line = / pv (.+)$/.exec(l)?.[1].trim().split(/\s+/).slice(0, LINE) ?? line
        }
        return l.startsWith('bestmove')
      }, timeoutMs)
      this.send(`position fen ${startFen}${moves.length ? ` moves ${moves.join(' ')}` : ''}`)
      this.send(go)
      const best = (await done).split(/\s+/)[1]
      return { cp, ...(mate === undefined ? {} : { mate }), best: !best || best === '(none)' || best === '0000' ? null : best, ...(line.length && line[0] === best ? { line } : {}) }
    }
    const next = this.queue.then(run, run)
    this.queue = next.catch(() => {})
    return next
  }

  /** Looks at a position for as long as `go` allows or until told to stop, and reports its best lines as they get better. */
  analyze(fen: string, lines: number, go: string, onInfo: (a: Analysis) => void, signal: AbortSignal, timeoutMs = 90000): Promise<void> {
    const run = async (): Promise<void> => {
      if (signal.aborted) return
      await this.start()
      await this.configure({ MultiPV: String(lines) })
      if (signal.aborted) return
      const sign = fen.split(' ')[1] === 'b' ? -1 : 1
      const found: Analysis = { depth: 0, lines: [] }
      let told = 0
      const tell = () => { told = Date.now(); onInfo({ depth: found.depth, lines: found.lines.filter(Boolean) }) }
      const done = this.until((l) => {
        const m = /\bdepth (\d+)\b.*\bmultipv (\d+)\b.*\bscore (cp|mate) (-?\d+)\b(?! (?:lowerbound|upperbound)).*\bpv (.+)$/.exec(l)
        if (m) {
          found.depth = Number(m[1])
          found.lines[Number(m[2]) - 1] = { cp: m[3] === 'cp' ? Number(m[4]) * sign : 0, ...(m[3] === 'mate' ? { mate: Number(m[4]) * sign } : {}), moves: m[5].trim().split(/\s+/) }
          if (Date.now() - told > 150) tell()
        }
        return l.startsWith('bestmove')
      }, timeoutMs)
      const halt = () => this.send('stop')
      signal.addEventListener('abort', halt)
      this.send(`position fen ${fen}`)
      this.send(go)
      try { await done } finally { signal.removeEventListener('abort', halt) }
      if (!signal.aborted) tell()
    }
    const next = this.queue.then(run, run)
    this.queue = next.catch(() => {})
    return next
  }

  stop(): void {
    const p = this.proc
    this.proc = null
    p?.kill()
  }
}
