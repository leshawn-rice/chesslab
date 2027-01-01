import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { readdir, readFile, stat, unlink, utimes, writeFile } from 'node:fs/promises'
import { cpus } from 'node:os'
import { join } from 'node:path'
import { utilityProcess, type UtilityProcess } from 'electron'
import { VOICES } from '@shared/speech'

const KEEP = 60
/** What a recording is called. Nothing else in the folder is ever deleted. */
const RECORDING = /^[0-9a-f]{40}\.pcm$/
const DROPPED = 'This is no longer needed.'
/** How much finished speech to keep on disk. The least recently used goes first. A minute takes about 3 MB. */
const STORE_BYTES = 300 * 1024 * 1024
/** Raise this when the voice model or the pronunciation changes, so that old recordings are not used. */
const STORE_VERSION = 2

interface Job { key: string; text: string; voice: string; speed: number; /** Made in case it is needed, so anything wanted now goes first. */ ahead: boolean; resolve: (w: Float32Array) => void; reject: (e: Error) => void }

/** The coach's voice. Starts on first use and stays loaded. What it says is kept on disk, so repeated lines play at once. */
export class VoiceEngine {
  private worker: UtilityProcess | null = null
  private queue: Job[] = []
  private making: Job | null = null
  private stored = 0
  /** Wanted now, even if it was first queued ahead of time. */
  private wanted = new Set<string>()
  private recent = new Map<string, Promise<Float32Array>>()
  private closed = false
  private stocking = 0

  constructor(private readonly dir: string, private readonly script: string, private readonly store: string) {
    mkdirSync(store, { recursive: true })
    void this.clean()
  }
  /** Deletes recordings of another version, once. They would never be played again. */
  private async clean(): Promise<void> {
    const mark = join(this.store, 'version.txt')
    try {
      if (existsSync(mark) && readFileSync(mark, 'utf8') === String(STORE_VERSION)) return
      // Listed before anything new can be recorded.
      const old = readdirSync(this.store).filter((f) => RECORDING.test(f))
      for (const f of old) await unlink(join(this.store, f))
      writeFileSync(mark, String(STORE_VERSION))
    } catch { /* Tried again next time. */ }
  }

  warm(voice: string): void {
    if (!this.worker && !this.closed && existsSync(join(this.dir, 'model.onnx'))) this.request('', 'Ready.', voice, 1, false).catch(() => undefined)
  }
  /** Forgets work done ahead that has not started. */
  drop(keep: (j: Job) => boolean = (j) => !j.ahead): void {
    const gone = this.queue.filter((j) => !keep(j))
    this.queue = this.queue.filter(keep)
    for (const j of gone) j.reject(new Error(DROPPED))
  }

  /** Gets passages ready, most urgent first, and drops whatever else is waiting. */
  prepare(parts: string[], voice: string, speed: number): void {
    const keys = new Set(parts.map((p) => this.keyOf(p, voice, speed)))
    this.drop((j) => !j.ahead && keys.has(j.key))
    for (const p of parts) this.say(p, voice, speed, true).catch(() => undefined)
  }
  /** Makes lines that will be needed some day, one at a time and only while there is nothing else to say. A newer list takes the place of this one, and an empty one ends it. */
  async stock(lines: string[], voice: string, speed: number): Promise<void> {
    const mine = ++this.stocking
    for (const line of lines) {
      // What is there counts as used, so that it is not among the first to be deleted when the folder is full.
      if (this.has(line, voice, speed)) { utimes(this.fileOf(this.keyOf(line, voice, speed)), new Date(), new Date()).catch(() => undefined); continue }
      while (!this.has(line, voice, speed)) {
        do await new Promise((r) => setTimeout(r, 250)); while ((this.making || this.queue.length) && mine === this.stocking && !this.closed)
        if (mine !== this.stocking || this.closed) return
        const problem = await this.say(line, voice, speed, true).then(() => null, (e: Error) => e)
        // Something more urgent can push a line out. It gets another turn. When the voice itself fails, the other lines would fail as well.
        if (!problem) break
        if (problem.message !== DROPPED) return
      }
    }
  }
  /** Whether this was made before, so that it can be said at once. */
  has(line: string, voice: string, speed: number): boolean { return existsSync(this.fileOf(this.keyOf(line, voice, speed))) }
  private fileOf(key: string): string { return join(this.store, `${createHash('sha1').update(`${STORE_VERSION}|${key}`).digest('hex')}.pcm`) }
  private keyOf(text: string, voice: string, speed: number): string { return `${voice}|${this.rateOf(speed)}|${text}` }
  private rateOf(speed: number): number { return Math.min(1.5, Math.max(0.6, Number(speed) || 1)) }

  say(text: string, voice: string, speed: number, ahead = false): Promise<Float32Array> {
    if (this.closed) return Promise.reject(new Error('ChessLab is closing.'))
    if (!VOICES.some((v) => v.id === voice)) return Promise.reject(new Error('That voice does not exist.'))
    if (typeof text !== 'string' || !text.trim() || text.length > 600) return Promise.reject(new Error('That text cannot be read aloud.'))
    if (!existsSync(join(this.dir, 'model.onnx')) || !existsSync(join(this.dir, `${voice}.bin`))) return Promise.reject(new Error('The voice files are missing. See the README for how to download them.'))
    const rate = this.rateOf(speed), key = this.keyOf(text, voice, speed)
    if (!ahead) this.wanted.add(key)
    const known = this.recent.get(key)
    if (known) {
      const job = !ahead && this.queue.find((j) => j.key === key)
      if (job) job.ahead = false
      return known
    }
    const made = this.fetch(key, text, voice, rate, ahead)
    this.recent.set(key, made)
    made.catch(() => this.recent.delete(key)).finally(() => this.wanted.delete(key))
    if (this.recent.size > KEEP) this.recent.delete(this.recent.keys().next().value!)
    return made
  }

  private async fetch(key: string, text: string, voice: string, speed: number, ahead: boolean): Promise<Float32Array> {
    const file = this.fileOf(key)
    const saved = await readFile(file).catch(() => null)
    if (saved?.length) {
      utimes(file, new Date(), new Date()).catch(() => undefined)
      return Float32Array.from(new Int16Array(saved.buffer.slice(saved.byteOffset, saved.byteOffset + (saved.byteLength & ~1))), (x) => x / 32767)
    }
    const wave = await this.request(key, text, voice, speed, ahead)
    void this.keep(file, wave)
    return wave
  }

  private async keep(file: string, wave: Float32Array): Promise<void> {
    if (!wave.length) return
    try {
      await writeFile(file, Int16Array.from(wave, (x) => Math.round(Math.max(-1, Math.min(1, x)) * 32767)))
      // Checking the size of the folder now and then is enough.
      if (this.stored++ % 50) return
      const files = await Promise.all((await readdir(this.store)).filter((f) => RECORDING.test(f)).map(async (f) => { const s = await stat(join(this.store, f)); return { f, size: s.size, at: s.mtimeMs } }))
      let total = files.reduce((n, f) => n + f.size, 0)
      for (const f of files.sort((a, b) => a.at - b.at)) {
        if (total <= STORE_BYTES) break
        await unlink(join(this.store, f.f))
        total -= f.size
      }
    } catch { /* With a full or locked disk, the line is made again next time. */ }
  }

  private request(key: string, text: string, voice: string, speed: number, ahead: boolean): Promise<Float32Array> {
    if (this.closed) return Promise.reject(new Error('ChessLab is closing.'))
    return new Promise((resolve, reject) => {
      this.queue.push({ key, text, voice, speed, ahead: ahead && !this.wanted.has(key), resolve, reject })
      this.next()
    })
  }

  private next(): void {
    if (this.making || this.closed || !this.queue.length) return
    const w = this.worker ?? this.start()
    const now = this.queue.findIndex((j) => !j.ahead)
    const [job] = this.queue.splice(Math.max(0, now), 1)
    this.making = job
    w.postMessage({ text: job.text, voice: job.voice, speed: job.speed })
  }

  private start(): UtilityProcess {
    // A process of its own, because inside this one the voice model sometimes crashed ChessLab or kept it running when closing.
    // Leave most of the processor to Stockfish and the window.
    const w = utilityProcess.fork(this.script, [this.dir, String(Math.min(6, Math.max(2, cpus().length >> 1)))], { serviceName: 'ChessLab voice', stdio: 'ignore' })
    const fail = (e: Error) => {
      if (this.worker !== w) return
      this.worker = null
      const all = [...(this.making ? [this.making] : []), ...this.queue]
      this.making = null
      this.queue = []
      for (const j of all) j.reject(e)
    }
    w.on('message', ({ wave, error }: { wave?: Float32Array; error?: string }) => {
      const job = this.making
      this.making = null
      if (wave) job?.resolve(wave)
      else job?.reject(new Error(`The voice could not read that. ${error}`))
      this.next()
    })
    w.on('exit', () => fail(new Error('The voice stopped working. Try again.')))
    return (this.worker = w)
  }

  /** Stops at once, even in the middle of a sentence. */
  close(): void {
    this.closed = true
    this.worker?.kill()
  }
}
