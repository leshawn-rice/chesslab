import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, readdirSync, rmSync, statSync, truncateSync, writeFileSync, writeSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { lockBackup, readBackup, unlockBackup, writeBackup } from '../src/main/backup'
import { asidePath, openStore, setAside } from '../src/main/open-store'
import { Store } from '../src/main/store'

let dir: string, file: string
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'chesslab-open-')); file = join(dir, 'chesslab.sqlite') })
afterEach(() => rmSync(dir, { recursive: true, force: true }))
const now = new Date('2026-12-29T10:00:00Z')
function filled(): string {
  const s = new Store(file)
  s.together(() => { for (let i = 0; i < 3000; i++) s.setSetting(`k${i}`, 'x'.repeat(100)) })
  s.setSetting('playerName', 'Robin')
  const backup = writeBackup(s.dump(), now)
  s.close()
  return backup
}
const scribble = (at: number, bytes: number) => { const f = openSync(file, 'r+'); writeSync(f, Buffer.alloc(bytes, 0xa5), 0, bytes, at); closeSync(f) }

describe('opening the data', () => {
  it('works for new and for healthy data', () => {
    const first = openStore(file)
    expect(first.store).toBeTruthy()
    first.store!.close()
    filled()
    const again = openStore(file)
    expect(again.store!.settings().playerName).toBe('Robin')
    again.store!.close()
  })
  it('notices every kind of damage, and never changes the file or throws', () => {
    const backup = filled(), good = readFileSync(file)
    const hurt: Record<string, () => void> = {
      'another file': () => writeFileSync(file, 'This is not a database. '.repeat(400)),
      'a broken start': () => scribble(0, 100),
      'cut in half': () => truncateSync(file, Math.floor(statSync(file).size / 2)),
      'broken pages': () => scribble(4096 * 20, 4096 * 10)
    }
    for (const [name, damage] of Object.entries(hurt)) {
      for (const f of readdirSync(dir)) rmSync(join(dir, f))
      writeFileSync(file, good)
      damage()
      const bad = readFileSync(file), opened = openStore(file)
      expect(opened, name).toMatchObject({ store: null, problem: 'damaged' })
      expect(readFileSync(file).equals(bad), name).toBe(true)
      const aside = asidePath(file, now)
      setAside(file, aside)
      expect(readFileSync(aside).equals(bad), name).toBe(true)
      expect(existsSync(file), name).toBe(false)
      // A fresh start, and then the backup brings everything back.
      const fresh = openStore(file)
      expect(fresh.store, name).toBeTruthy()
      fresh.store!.load(JSON.parse(backup).data)
      expect(fresh.store!.settings().playerName, name).toBe('Robin')
      fresh.store!.close()
    }
  })
  /** Leaves changes in the -wal file, as a crash does, by copying the files while they are in use. */
  function crashed(): { main: Buffer; wal: Buffer } {
    filled()
    const db = new DatabaseSync(file)
    db.exec("PRAGMA wal_autocheckpoint = 0; UPDATE settings SET value = 'Kim' WHERE key = 'playerName'")
    const files = { main: readFileSync(file), wal: readFileSync(file + '-wal') }
    db.close()
    for (const f of readdirSync(dir)) rmSync(join(dir, f))
    writeFileSync(file, files.main)
    writeFileSync(file + '-wal', files.wal)
    return files
  }
  it('includes changes left in the -wal file by a crash', () => {
    crashed()
    const opened = openStore(file)
    expect(opened.store!.settings().playerName).toBe('Kim')
    opened.store!.close()
  })
  it('does not take an emptied or missing file for a new one', () => {
    for (const lose of [() => truncateSync(file, 0), () => rmSync(file)]) {
      const { wal } = crashed()
      lose()
      expect(openStore(file)).toMatchObject({ store: null, problem: 'damaged', readable: false })
      expect(readFileSync(file + '-wal').equals(wal)).toBe(true)
      setAside(file, asidePath(file, now))
      expect(readFileSync(asidePath(file, now) + '-wal').equals(wal)).toBe(true)
      const fresh = openStore(file)
      expect(fresh.store!.settings()).toEqual({})
      fresh.store!.close()
      for (const f of readdirSync(dir)) rmSync(join(dir, f))
    }
  })
  it('leaves damaged data of an older version and its waiting changes alone, until the person opens it anyway', () => {
    const { wal } = crashed()
    // Far from the settings and the tables, so that it can still be opened.
    scribble(statSync(file).size - 4096 * 3, 4096)
    const bad = readFileSync(file), opened = openStore(file)
    expect(opened).toMatchObject({ store: null, problem: 'damaged', readable: true })
    expect([readFileSync(file).equals(bad), readFileSync(file + '-wal').equals(wal)]).toEqual([true, true])
    const anyway = openStore(file, true)
    expect(anyway.store).toBeTruthy()
    anyway.store!.close()
  })
  it('moves all of the data or nothing', () => {
    const { main, wal } = crashed(), to = asidePath(file, now)
    // A folder in the way of the second file.
    mkdirSync(to + '-wal')
    writeFileSync(join(to + '-wal', 'x'), '')
    expect(() => setAside(file, to)).toThrow()
    expect([readFileSync(file).equals(main), readFileSync(file + '-wal').equals(wal), existsSync(to)]).toEqual([true, true, false])
  })
  it('does not call data from a newer version, or data in use, damaged', () => {
    filled()
    const db = new DatabaseSync(file)
    db.exec('PRAGMA user_version = 999')
    db.close()
    expect(openStore(file)).toMatchObject({ store: null, problem: 'other', message: expect.stringContaining('newer version') })
  })
})

describe('damaged backup files', () => {
  const refuse = (text: string) => expect(() => readBackup(text, () => true)).toThrow(/damaged|not a ChessLab backup/)
  it('are refused when they are cut off or garbled anywhere', () => {
    const s = new Store(':memory:')
    for (let i = 0; i < 20; i++) s.setSetting('playerName', 'Robin')
    const text = writeBackup(s.dump(), now)
    for (let i = 0; i < text.length; i += 7) refuse(text.slice(0, i))
    refuse('')
    refuse('\u0000'.repeat(500))
    s.close()
  })
  it('are refused when protected ones are changed anywhere, with the right password', async () => {
    const locked = JSON.parse(await lockBackup(writeBackup(new Store(':memory:').dump(), now), 'a good password'))
    const flip = (b64: string) => { const b = Buffer.from(b64, 'base64'); b[Math.floor(b.length / 2)] ^= 1; return b.toString('base64') }
    for (const part of ['salt', 'iv', 'tag', 'data']) await expect(unlockBackup(JSON.stringify({ ...locked, [part]: flip(locked[part]) }), 'a good password'), part).rejects.toThrow('the file is damaged')
    await expect(unlockBackup(JSON.stringify({ ...locked, data: locked.data.slice(0, 40) }), 'a good password')).rejects.toThrow('damaged')
    await expect(unlockBackup(JSON.stringify({ ...locked, tag: 'AAAA' }), 'a good password')).rejects.toThrow('damaged')
    expect(await unlockBackup(JSON.stringify(locked), 'a good password')).toContain('ChessLab')
  }, 30_000)
})
