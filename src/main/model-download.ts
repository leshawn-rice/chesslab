// Fetches one large file when the person asks, and can go on after a pause, a lost connection or a restart. It sends nothing about them.
import { createHash } from 'node:crypto'
import { closeSync, createReadStream, existsSync, fsyncSync, mkdirSync, openSync, renameSync, rmSync, statSync, truncateSync } from 'node:fs'
import { open } from 'node:fs/promises'
import { join } from 'node:path'

export interface BigFile { file: string; bytes: number; sha256: string; url: string }
type Fetch = (url: string, init: RequestInit) => Promise<Response>
export class DownloadError extends Error {}
const LOST = 'The download stopped. Check your internet connection, and then go on.'
const OTHER = 'Something other than the model arrived. If this network has a sign-in page, sign in with your browser first, and then go on.'
/** Waits before trying again by itself, in ms. They start over as soon as something arrives. */
const WAITS = [1000, 3000, 10000, 30000]
/** With nothing arriving for this long, the connection counts as lost. */
const SILENCE = 30000

export class ModelDownload {
  /** Bytes that are here. */
  done = 0
  speed: number | null = null
  private stop: AbortController | null = null
  constructor(private readonly folder: string, private readonly net: Fetch, private readonly waits = WAITS, private readonly silence = SILENCE) {}

  path = (f: BigFile) => join(this.folder, f.file)
  private part = (f: BigFile) => `${this.path(f)}.part`
  has = (f: BigFile) => sizeOf(this.path(f)) === f.bytes
  /** Bytes of a download that was begun. */
  begun = (f: BigFile) => sizeOf(this.part(f))
  get running() { return !!this.stop }
  /** Reads the finished file again, for when it will not load. */
  intact = (f: BigFile) => matches(this.path(f), f.sha256)
  pause(): void { this.stop?.abort() }

  /** Fetches what is missing. Resolves to false when paused. Calls `checking` when everything arrived. */
  async run(f: BigFile, checking: () => void): Promise<boolean> {
    if (this.stop) throw new Error('A download is running already.')
    const { signal } = (this.stop = new AbortController())
    try {
      if (this.has(f)) return true
      mkdirSync(this.folder, { recursive: true })
      // More than the whole file can only be damaged.
      if (this.begun(f) > f.bytes) truncateSync(this.part(f), 0)
      this.done = this.begun(f)
      for (let tries = 0; this.done < f.bytes; ) {
        const had = this.done
        try { await this.fetchRest(f, signal) } catch (e) {
          if (signal.aborted) return false
          if (e instanceof DownloadError) throw e
          const code = (e as NodeJS.ErrnoException).code
          if (code === 'ENOSPC') throw new DownloadError('There is not enough room on the disk.')
          if (code === 'EACCES' || code === 'EPERM') throw new DownloadError('ChessLab may not write to its own folder. Another program, such as a virus scanner, may be blocking it.')
        }
        if (this.done >= f.bytes) break
        if (this.done > had) tries = 0
        if (tries >= this.waits.length) throw new DownloadError(LOST)
        this.speed = null
        await new Promise<void>((r) => { const t = setTimeout(r, this.waits[tries]); signal.addEventListener('abort', () => { clearTimeout(t); r() }, { once: true }) })
        if (signal.aborted) return false
        tries++
      }
      this.speed = null
      checking()
      // On the disk before it gets its real name, so that a power cut cannot leave a file that only looks whole.
      const fd = openSync(this.part(f), 'r+')
      try { fsyncSync(fd) } finally { closeSync(fd) }
      let same: boolean
      try { same = await matches(this.part(f), f.sha256, signal) } catch (e) { if (signal.aborted) return false; throw e }
      if (!same) { rmSync(this.part(f), { force: true }); this.done = 0; throw new DownloadError('The file arrived damaged, so it was not kept. Try again.') }
      renameSync(this.part(f), this.path(f))
      return true
    } finally { this.stop = null; this.speed = null }
  }

  private async fetchRest(f: BigFile, signal: AbortSignal): Promise<void> {
    const quiet = new AbortController()
    let timer = setTimeout(() => quiet.abort(), this.silence)
    const either = AbortSignal.any([signal, quiet.signal])
    try {
      const res = await this.net(f.url, { signal: either, credentials: 'omit', cache: 'no-store', headers: this.done ? { Range: `bytes=${this.done}-` } : {} })
      if (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429) throw new DownloadError(`The server no longer has this file (${res.status}). A newer version of ChessLab may know where it is.`)
      if (!res.ok || !res.body) throw new Error(String(res.status))
      // Anything but the file, such as the sign-in page of a hotel, must not touch what is here already.
      const length = res.headers.get('content-length'), range = /^bytes (\d+)-\d+\/(\d+)$/.exec(res.headers.get('content-range') ?? '')
      const right = res.status === 206 ? !!range && Number(range[1]) === this.done && Number(range[2]) === f.bytes : length ? Number(length) === f.bytes : !this.done
      if (!right) { await res.body.cancel().catch(() => undefined); throw new DownloadError(OTHER) }
      // A server that ignores the range sends everything again.
      if (res.status !== 206) this.done = 0
      const file = await open(this.part(f), this.done ? 'r+' : 'w')
      const reader = res.body.getReader()
      let since = Date.now(), before = this.done
      try {
        for (;;) {
          const { done, value } = await reader.read()
          if (done) break
          clearTimeout(timer)
          timer = setTimeout(() => quiet.abort(), this.silence)
          if (this.done + value.length > f.bytes) { await file.truncate(0); this.done = 0; throw new DownloadError(OTHER) }
          await file.write(value, 0, value.length, this.done)
          this.done += value.length
          const now = Date.now()
          if (now - since >= 2000) {
            const fresh = ((this.done - before) * 1000) / (now - since)
            this.speed = this.speed === null ? fresh : this.speed * 0.7 + fresh * 0.3
            since = now; before = this.done
          }
        }
      } finally { await reader.cancel().catch(() => undefined); await file.close() }
    } finally { clearTimeout(timer) }
  }

  /** Deletes the file, or the part of it that is here. */
  async remove(f: BigFile): Promise<void> {
    if (this.stop) throw new Error('Pause the download first.')
    for (const p of [this.path(f), this.part(f)]) {
      // Windows keeps a file that a program had open for a moment after that program ended.
      for (let tries = 0; ; tries++) {
        try { rmSync(p, { force: true }); break } catch (e) { if (tries >= 20) throw new Error('The file is in use. Restart ChessLab and try again.', { cause: e }) }
        await new Promise((r) => setTimeout(r, 150))
      }
    }
    this.done = 0
  }
}
async function matches(path: string, sha256: string, signal?: AbortSignal): Promise<boolean> {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(path, { signal, highWaterMark: 1 << 20 })) hash.update(chunk)
  return hash.digest('hex') === sha256
}
const sizeOf = (path: string) => (existsSync(path) ? statSync(path).size : 0)
