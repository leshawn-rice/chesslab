// Fetches the endgame tablebases for 5 pieces, about 980 MB, when the person asks. It sends nothing about them.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { TableStatus } from '../shared/tablebase.ts'
import files from './tablebase-files.json'

/** Name, size and SHA-256 of a file. */
export type TableEntry = [string, number, string]
export const TABLES_HOST = 'https://tablebase.lichess.ovh/tables/standard'
type Fetch = (url: string, init: RequestInit) => Promise<Response>
class DownloadError extends Error {}
/** With nothing arriving for this long, the connection counts as lost. */
const SILENCE = 30000

export class TableDownload {
  private running: AbortController | null = null
  private bytes = 0
  private problem: string | null = null
  constructor(private readonly folder: string, private readonly net: Fetch, private readonly host = TABLES_HOST, private readonly list = files as TableEntry[], private readonly silence = SILENCE) {}

  private has([name, size]: TableEntry): boolean {
    const path = join(this.folder, name)
    return existsSync(path) && statSync(path).size === size
  }
  status(): TableStatus {
    const there = this.list.filter((f) => this.has(f))
    return { complete: there.length === this.list.length, running: !!this.running, done: there.reduce((n, f) => n + f[1], 0) + this.bytes, total: this.list.reduce((n, f) => n + f[1], 0), problem: this.problem }
  }

  /** Returns at once. status() tells how it is going. Files that are there already are kept, so a stopped download goes on where it was. */
  start(): void {
    if (this.running) return
    const mine = (this.running = new AbortController())
    this.problem = null
    void this.run(mine.signal)
      .catch((e) => { if (!mine.signal.aborted) this.problem = e instanceof DownloadError ? e.message : (e as NodeJS.ErrnoException).code === 'ENOSPC' ? 'There is not enough room on the disk.' : 'The download stopped. Check your internet connection and try again.' })
      .finally(() => { this.running = null; this.bytes = 0 })
  }
  stop(): void { this.running?.abort() }

  private async run(signal: AbortSignal): Promise<void> {
    mkdirSync(this.folder, { recursive: true })
    for (const f of this.list) {
      const [name, size, sha] = f
      if (this.has(f)) continue
      signal.throwIfAborted()
      const data = await this.fetchOne(f, signal)
      signal.throwIfAborted()
      if (this.bytes !== size || createHash('sha256').update(data).digest('hex') !== sha) throw new DownloadError('A file arrived damaged, so it was not kept. Try again.')
      // Written under another name first, so that a half-written file never counts.
      const path = join(this.folder, name)
      writeFileSync(`${path}.part`, data)
      renameSync(`${path}.part`, path)
      this.bytes = 0
    }
  }

  private async fetchOne([name, size]: TableEntry, signal: AbortSignal): Promise<Buffer> {
    const quiet = new AbortController()
    let timer = setTimeout(() => quiet.abort(), this.silence)
    try {
      const res = await this.net(`${this.host}/3-4-5-${name.endsWith('w') ? 'wdl' : 'dtz'}/${name}`, { signal: AbortSignal.any([signal, quiet.signal]), credentials: 'omit' })
      if (!res.ok || !res.body) throw new DownloadError(`The server answered with an error (${res.status}). Try again later.`)
      const parts: Uint8Array[] = []
      this.bytes = 0
      const reader = res.body.getReader()
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        clearTimeout(timer)
        timer = setTimeout(() => quiet.abort(), this.silence)
        this.bytes += value.length
        if (this.bytes > size) { await reader.cancel(); break }
        parts.push(value)
      }
      return Buffer.concat(parts)
    } finally { clearTimeout(timer) }
  }

  remove(): void {
    if (this.running) throw new Error('Stop the download first.')
    this.problem = null
    for (const [name] of this.list) for (const n of [name, `${name}.part`]) rmSync(join(this.folder, n), { force: true })
    if (existsSync(this.folder) && !readdirSync(this.folder).length) rmSync(this.folder, { recursive: true })
  }
}
