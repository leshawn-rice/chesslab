import { spawn, type ChildProcess } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { createServer } from 'node:net'
import { availableParallelism } from 'node:os'
import { basename, dirname } from 'node:path'

/** What llama.cpp's server is called on this system. */
export const LLAMA_PROGRAM = process.platform === 'win32' ? 'llama-server.exe' : 'llama-server'

const IDLE_MS = 10 * 60000

const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const s = createServer()
    s.on('error', reject)
    s.listen(0, '127.0.0.1', () => { const { port } = s.address() as { port: number }; s.close(() => resolve(port)) })
  })

/** Runs llama.cpp with one model file. Starts when first needed and stops after ten idle minutes, to give the memory back. */
export class LlamaServer {
  private proc: ChildProcess | null = null
  private running: { model: string; alone: boolean; ready: Promise<{ url: string; key: string }> } | null = null
  private idle: NodeJS.Timeout | undefined
  /** Goes up with each stop, so that a start that was under way notices. */
  private stops = 0

  constructor(private readonly program: string, /** More arguments, for measuring. */ private readonly extra: string[] = []) {}

  /** `alone` leaves the graphics card out of it, for drivers that cannot do this. */
  async connect(model: string, alone = false): Promise<{ url: string; key: string }> {
    if (!existsSync(model)) throw new Error(`The model file ${basename(model)} is no longer there. Choose it again.`)
    if (this.running?.model !== model || this.running.alone !== alone) {
      this.stop()
      const ready = this.start(model, alone)
      const mine = (this.running = { model, alone, ready })
      ready.catch(() => { if (this.running === mine) this.stop() })
    }
    clearTimeout(this.idle)
    this.idle = setTimeout(() => this.stop(), IDLE_MS)
    this.idle.unref()
    return this.running!.ready
  }

  private async start(model: string, alone: boolean): Promise<{ url: string; key: string }> {
    if (!existsSync(this.program)) throw new Error('llama.cpp is missing. Run node scripts/fetch-local-ai.mjs.')
    const stops = this.stops, stopped = () => { if (this.stops !== stops) throw new Error('The language model was stopped while it was starting.') }
    const port = await freePort()
    stopped()
    // A random key, so that other programs on the computer cannot use the server.
    const key = randomBytes(24).toString('hex')
    // Two cores stay free for Stockfish and the voice, which matters when a model does not fit on the graphics card.
    // The idle setting frees the memory even if ChessLab crashed and could not stop it.
    const args = ['-m', model, '-t', String(Math.max(2, (availableParallelism() >> 1) - 2)), '--host', '127.0.0.1', '--port', String(port), '-c', '8192', '-np', '1', '--reasoning', 'off', '--no-ui', '--sleep-idle-seconds', '900', ...(alone ? ['--device', 'none'] : []), ...this.extra]
    const proc = spawn(this.program, args, { cwd: dirname(this.program), windowsHide: true, env: { ...process.env, LLAMA_API_KEY: key }, stdio: ['ignore', 'ignore', 'pipe'] })
    this.proc = proc
    let log = ''
    let ended: string | null = null
    proc.stderr!.on('data', (d) => (log = (log + d).slice(-3000)))
    proc.on('error', (e) => (ended = e.message))
    proc.on('close', () => {
ended ??= /failed to allocate|unable to allocate|out of (device )?memory|OutOf(Device|Host)Memory/i.test(log) ? 'there is not enough memory for it. Try a smaller model.' : 'it is damaged, or not a kind of model this version supports.'
      if (this.proc === proc) { this.proc = null; this.running = null }
    })
    for (const until = Date.now() + 180000; Date.now() < until; ) {
      stopped()
      if (ended) throw new Error(`llama.cpp could not load ${basename(model)}: ${ended}`)
      const ok = await fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(2000) }).then((r) => r.ok, () => false)
      stopped()
      if (ok) return { url: `http://127.0.0.1:${port}/v1`, key }
      await new Promise((r) => setTimeout(r, 250))
    }
    proc.kill()
    throw new Error(`llama.cpp took too long to load ${basename(model)}.`)
  }

  stop(): void {
    this.stops++
    clearTimeout(this.idle)
    this.running = null
    const p = this.proc
    this.proc = null
    p?.kill()
  }
}
