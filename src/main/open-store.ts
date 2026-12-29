// Opens the person's data, and says what is wrong when that does not work. Nothing here ever deletes or changes a damaged file.
import { existsSync, renameSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { Store } from './store'

export type Opened = { store: Store; /** It opens, but SQLite found damage in it. */ damaged: boolean } | { store: null; problem: 'damaged' | 'other'; message: string }
const NOT_A_DATABASE = 26, CORRUPT = 11

export function openStore(path: string): Opened {
  let store: Store | undefined
  try {
    store = new Store(path)
    return { store, damaged: !store.sound() }
  } catch (e) {
    store?.close()
    // Extended codes keep the plain one in their last byte.
    const code = ((e as { errcode?: number }).errcode ?? 0) & 255
    return { store: null, problem: code === NOT_A_DATABASE || code === CORRUPT ? 'damaged' : 'other', message: (e as Error).message }
  }
}

/** Moves the data file out of the way under a new name, with the changes SQLite had not written into it yet. Returns where it is now. */
export function setAside(path: string, now: Date): string {
  const to = join(dirname(path), `chesslab-damaged-${now.toISOString().replace(/[:.]/g, '-')}.sqlite`)
  // The main file goes last. If one of the others cannot be moved, the data is still where it was.
  for (const end of ['-wal', '-shm', '']) if (existsSync(path + end)) renameSync(path + end, to + end)
  return to
}
