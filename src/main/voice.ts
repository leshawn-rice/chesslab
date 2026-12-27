import { existsSync } from 'node:fs'
import { cpus } from 'node:os'
import { join } from 'node:path'
import { Worker } from 'node:worker_threads'
import { VOICES } from '@shared/speech'

const KEEP = 60
/** The longest passage takes a few seconds to make. */
const CLOSE_LIMIT_MS = 10000

/** The coach's voice. Starts on first use and stays loaded. */
export class VoiceEngine {
  private worker: Worker | null = null
  private waiting = new Map<number, { resolve: (w: Float32Array) => void; reject: (e: Error) => void }>()
  private recent = new Map<string, Promise<Float32Array>>()
  private nextId = 1
  private closed = false
  private readonly stop = new Int32Array(new SharedArrayBuffer(4))

  constructor(private readonly dir: string, private readonly script: string) {}

  get running(): boolean { return this.worker !== null }

  say(text: string, voice: string, speed: number): Promise<Float32Array> {
    if (this.closed) return Promise.reject(new Error('ChessLab is closing.'))
    if (!VOICES.some((v) => v.id === voice)) return Promise.reject(new Error('That voice does not exist.'))
    if (typeof text !== 'string' || !text.trim() || text.length > 600) return Promise.reject(new Error('That text cannot be read aloud.'))
    if (!existsSync(join(this.dir, 'model.onnx')) || !existsSync(join(this.dir, `${voice}.bin`))) return Promise.reject(new Error('The voice files are missing. See the README for how to download them.'))
    const rate = Math.min(1.5, Math.max(0.6, Number(speed) || 1))
    const key = `${voice}|${rate}|${text}`
    const known = this.recent.get(key)
    if (known) return known
    const made = this.request(text, voice, rate)
    this.recent.set(key, made)
    made.catch(() => this.recent.delete(key))
    if (this.recent.size > KEEP) this.recent.delete(this.recent.keys().next().value!)
    return made
  }

  private request(text: string, voice: string, speed: number): Promise<Float32Array> {
    if (!this.worker) {
      // Leave most of the processor to Stockfish and the window.
      const w = new Worker(this.script, { workerData: { dir: this.dir, threads: Math.min(6, Math.max(2, cpus().length >> 1)), stop: this.stop } })
      const fail = (e: Error) => {
        if (this.worker === w) this.worker = null
        for (const p of this.waiting.values()) p.reject(e)
        this.waiting.clear()
      }
      w.on('message', ({ id, wave, error }: { id: number; wave?: Float32Array; error?: string }) => {
        const p = this.waiting.get(id)
        this.waiting.delete(id)
        if (wave) p?.resolve(wave)
        else p?.reject(new Error(`The voice could not read that. ${error}`))
      })
      w.on('error', fail)
      w.on('exit', () => fail(new Error('The voice stopped working. Try again.')))
      w.unref()
      this.worker = w
    }
    const id = this.nextId++
    return new Promise((resolve, reject) => {
      this.waiting.set(id, { resolve, reject })
      this.worker!.postMessage({ id, text, voice, speed })
    })
  }

  /**
   * Lets the passage being made finish, and drops the rest. Ending the thread in the middle of the model crashed ChessLab on exit.
   * Answers false if the thread was still busy after the time limit.
   */
  close(): Promise<boolean> {
    this.closed = true
    Atomics.store(this.stop, 0, 1)
    const w = this.worker
    if (!w) return Promise.resolve(true)
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve(false), CLOSE_LIMIT_MS)
      w.once('exit', () => { clearTimeout(timer); resolve(true) })
      w.postMessage('stop')
    })
  }
}
