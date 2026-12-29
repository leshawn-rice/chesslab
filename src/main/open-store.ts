// Opens the person's data, and says what is wrong when that does not work. A damaged file is only read here, until the person decides.
import { existsSync, renameSync, statSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { Store } from './store'

export type Opened = { store: Store } | { store: null; problem: 'damaged' | 'other'; message: string; /** SQLite can still read some of it. */ readable: boolean }
const NOT_A_DATABASE = 26, CORRUPT = 11
// Extended codes keep the plain one in their last byte.
const isDamage = (e: unknown) => [NOT_A_DATABASE, CORRUPT].includes(((e as { errcode?: number }).errcode ?? 0) & 255)
const damaged = (message: string, readable = false): Opened => ({ store: null, problem: 'damaged', message, readable })
const size = (path: string) => (existsSync(path) ? statSync(path).size : null)

/** With `anyway`, damage that SQLite can live with is accepted, and from then on the file changes. */
export function openStore(path: string, anyway = false): Opened {
  let checked = false
  try {
    // SQLite treats an empty file as a new database and would drop the changes in the -wal file.
    if (size(path) === 0 || (size(path) === null && size(path + '-wal'))) return damaged('The file is empty or missing.')
    if (size(path) !== null && !anyway) {
      // Opened for reading only, because the store upgrades older data and writes waiting changes into the file.
      const db = new DatabaseSync(path, { readOnly: true })
      try {
        db.exec('PRAGMA busy_timeout = 5000')
        const { quick_check: found } = db.prepare('PRAGMA quick_check(1)').get() as { quick_check: string }
        if (found !== 'ok') return damaged(found, true)
      } finally { db.close() }
    }
    checked = true
    return { store: new Store(path) }
  } catch (e) {
    return isDamage(e) ? damaged((e as Error).message, checked && !anyway) : { store: null, problem: 'other', message: (e as Error).message, readable: false }
  }
}

/** The name a damaged file gets. */
export const asidePath = (path: string, now: Date): string => join(dirname(path), `chesslab-damaged-${now.toISOString().replace(/[:.]/g, '-')}.sqlite`)
/** Moves the data file out of the way, with the changes SQLite had not written into it yet. All of it moves, or nothing does. */
export function setAside(path: string, to: string): void {
  const moved: string[] = []
  try {
    // The main file goes first, because another program is most likely to have that one open.
    for (const end of ['', '-wal', '-shm']) if (existsSync(path + end)) { renameSync(path + end, to + end); moved.push(end) }
  } catch (e) {
    for (const end of moved.reverse()) renameSync(to + end, path + end)
    throw e
  }
}
