import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { constants, setPriority } from 'node:os'
import { dirname } from 'node:path'
import { LINE, winChance, type Analysis, type Evaluation } from '@shared/review'

export interface UciCommand { command: string; args: string[]; cwd?: string }
/** A running engine. */
export interface EngineProcess { pid: () => number | undefined; send: (line: string) => void; kill: () => void }
/** Starts an engine. `onClose` is called once when it has ended, with the reason if it could not be started. */
export type OpenEngine = (onLine: (line: string) => void, onClose: (failure?: Error) => void) => EngineProcess

/** An engine that is a program of its own. */
const openProgram = (cmd: UciCommand): OpenEngine => (onLine, onClose) => {
  let failure: Error | undefined
  const proc = spawn(cmd.command, cmd.args, { cwd: cmd.cwd ?? dirname(cmd.command), windowsHide: true })
  proc.on('error', (e) => { failure = new Error(`Could not start the engine: ${e.message}`) })
  proc.stdin.on('error', () => {})
  proc.stderr.resume()
  proc.on('close', () => onClose(failure))
  createInterface({ input: proc.stdout }).on('line', onLine)
  return { pid: () => proc.pid, send: (line) => { proc.stdin.write(line + '\n') }, kill: () => { proc.kill() } }
}

/**
 * Winning chances that move this much in the last four steps of a search count as unsettled. On 400 sharp positions such scores
 * were wrong about twice as often as others, so this is a hint and not a proof.
 */
const SHAKY = 5
/** How soon an answer is needed. Someone waits for one now, watches the work go on, or does not know about it. */
export const RANK = { now: 0, watched: 1, background: 2 } as const
export type Rank = (typeof RANK)[keyof typeof RANK]
interface Job { run: () => Promise<unknown>; rank: () => Rank; /** Whether it may be broken off for something more urgent, to be done over later. */ again: boolean; cut: boolean; resolve: (v: unknown) => void; reject: (e: unknown) => void }

/** Talks to one chess engine over the UCI protocol. Requests run one at a time, the most urgent first. */
export class UciEngine {
  private proc: (EngineProcess & { /** What to do when it ends. */ closing: Set<() => void> }) | null = null
  private readonly open: OpenEngine
  private listeners = new Set<(line: string) => void>()
  private jobs: Job[] = []
  private doing: Job | null = null
  private low: boolean | null = null
  private failure: Error | null = null
  /** The engine ended by itself, and not because it was stopped or could not be started. */
  private crashed = false
  private closed = false
  private current = new Map<string, string>()
  name = ''

  /** `quiet` engines run at low priority unless someone waits for them. */
  constructor(engine: UciCommand | OpenEngine, private readonly quiet = false) {
    this.open = typeof engine === 'function' ? engine : openProgram(engine)
  }

  private enqueue<T>(run: () => Promise<T>, rank: () => Rank = () => RANK.now, again = false): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.jobs.push({ run, rank, again, cut: false, resolve: resolve as (v: unknown) => void, reject })
      if (!this.doing) void this.work()
      else if (this.doing.again && !this.doing.cut && this.doing.rank() > rank()) { this.doing.cut = true; this.send('stop') }
    })
  }
  private async work(): Promise<void> {
    while (this.jobs.length) {
      const job = this.jobs.reduce((a, b) => (b.rank() < a.rank() ? b : a))
      this.jobs.splice(this.jobs.indexOf(job), 1)
      job.cut = false
      this.doing = job
      try {
        const v = await job.run()
        if (job.cut) this.jobs.unshift(job)
        else job.resolve(v)
      } catch (e) {
        // It was to be done over anyway. If the engine then crashes again, that is reported.
        if (job.cut && this.crashed) this.jobs.unshift(job)
        else job.reject(e)
      }
      this.doing = null
    }
  }
  /** Lets the computer put this engine behind the voice, the window and other programs. */
  private yieldTo(low: boolean): void {
    const pid = this.proc?.pid()
    if (!this.quiet || !pid || this.low === low) return
    this.low = low
    try { setPriority(pid, low ? constants.priority.PRIORITY_BELOW_NORMAL : constants.priority.PRIORITY_NORMAL) } catch { /* Without the lower priority it still works. */ }
  }

  private send(line: string): void {
    this.proc?.send(line)
  }

  /** Resolves with the first line that matches, or rejects if the engine stops or stays silent. */
  private until(match: (line: string) => boolean, timeoutMs: number): Promise<string> {
    return new Promise((resolve, reject) => {
      const proc = this.proc
      const finish = (fn: () => void) => {
        clearTimeout(timer)
        this.listeners.delete(onLine)
        proc?.closing.delete(onClose)
        fn()
      }
      const onLine = (line: string) => { if (match(line)) finish(() => resolve(line)) }
      const onClose = () => finish(() => reject(this.failure ?? new Error('The engine stopped unexpectedly.')))
      const timer = setTimeout(() => finish(() => { this.stop(); reject(new Error('The engine did not answer in time.')) }), timeoutMs)
      if (!proc || this.failure) return onClose()
      this.listeners.add(onLine)
      proc.closing.add(onClose)
    })
  }

  private async start(): Promise<void> {
    if (this.closed) throw new Error('This engine is no longer in use.')
    if (this.proc) return
    this.failure = null
    this.crashed = false
    this.current.clear()
    this.low = null
    const closing = new Set<() => void>()
    const proc = this.open((line) => {
      // Output of the search that was stopped can still arrive, and it must not count for the next one.
      if (this.proc?.closing !== closing) return
      if (line.startsWith('id name ')) this.name = line.slice(8).trim()
      for (const l of [...this.listeners]) l(line)
    }, (failure) => {
      if (this.proc?.closing === closing) { this.proc = null; this.failure = failure ?? null; this.crashed = !failure }
      for (const done of [...closing]) done()
    })
    this.proc = { ...proc, closing }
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
  search(startFen: string, moves: string[], go: string, options: Record<string, string> = {}, timeoutMs = 60000, fresh = false, rank: () => Rank = () => RANK.now): Promise<Evaluation> {
    const run = async (): Promise<Evaluation> => {
      await this.start()
      this.yieldTo(rank() !== RANK.now)
      await this.configure(options)
      // Forgets earlier searches, so that the same question always gets the same answer.
      if (fresh) this.send('ucinewgame')
      const blackToMove = (startFen.split(' ')[1] === 'b') !== (moves.length % 2 === 1)
      const sign = blackToMove ? -1 : 1
      let cp = 0
      let mate: number | undefined
      let line: string[] = []
      const chances: number[] = []
      const done = this.until((l) => {
        const m = /\bscore (cp|mate) (-?\d+)\b(?! (?:lowerbound|upperbound))/.exec(l)
        if (m) {
          if (m[1] === 'cp') { cp = Number(m[2]) * sign; mate = undefined }
          else mate = Number(m[2]) * sign
          const depth = Number(/\bdepth (\d+)/.exec(l)?.[1])
          if (depth) chances[depth] = winChance({ cp, mate, best: null })
          line = / pv (.+)$/.exec(l)?.[1].trim().split(/\s+/).slice(0, LINE) ?? line
        }
        return l.startsWith('bestmove')
      }, timeoutMs)
      this.send(`position fen ${startFen}${moves.length ? ` moves ${moves.join(' ')}` : ''}`)
      // A more urgent request may have arrived while the engine was getting ready.
      this.send(this.doing?.cut ? 'go depth 1' : go)
      const best = (await done).split(/\s+/)[1]
      const late = chances.filter((c) => c !== undefined).slice(-4), shaky = Math.round(Math.max(...late) - Math.min(...late))
      return { cp, ...(shaky >= SHAKY ? { shaky } : {}), ...(mate === undefined ? {} : { mate }), best: !best || best === '(none)' || best === '0000' ? null : best, ...(line.length && line[0] === best ? { line } : {}) }
    }
    return this.enqueue(run, rank, fresh)
  }

  /**
   * Looks at a position for as long as `go` allows or until told to stop, and reports its best lines as they get better.
   * With a rank below `now` it makes way for anything more urgent, and then starts over. What it had found stays until it is as deep again.
   */
  analyze(fen: string, lines: number, go: string, onInfo: (a: Analysis) => void, signal: AbortSignal, timeoutMs = 90000, rank: Rank = RANK.now): Promise<void> {
    let reached = 0
    const run = async (): Promise<void> => {
      if (signal.aborted) return
      await this.start()
      this.yieldTo(rank !== RANK.now)
      await this.configure({ MultiPV: String(lines) })
      if (signal.aborted) return
      const sign = fen.split(' ')[1] === 'b' ? -1 : 1
      const found: Analysis = { depth: 0, lines: [] }
      let told = 0
      const tell = () => { if (found.depth < reached) return; reached = found.depth; told = Date.now(); onInfo({ depth: found.depth, lines: found.lines.filter(Boolean) }) }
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
      this.send(this.doing?.cut ? 'go depth 1' : go)
      try { await done } finally { signal.removeEventListener('abort', halt) }
      if (!signal.aborted && !this.doing?.cut) tell()
    }
    return this.enqueue(run, () => rank, rank !== RANK.now)
  }

  /** Stops for good. Whatever is still waiting fails instead of starting the engine again. */
  close(): void {
    this.closed = true
    this.stop()
  }

  stop(): void {
    const p = this.proc
    this.proc = null
    this.crashed = false
    p?.kill()
  }
}
