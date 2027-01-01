import { useCallback, useEffect, useSyncExternalStore } from 'react'
import { api } from '../api'

const kept = new Map<string, unknown>()
const listeners = new Set<() => void>()
const tell = () => listeners.forEach((l) => l())
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }

/** Like useState, but the value stays when its screen goes away, until ChessLab closes. `first` has to be the same object each time. */
export function useKept<T>(key: string, first: T): [T, (next: T | ((now: T) => T)) => void] {
  const get = () => (kept.has(key) ? kept.get(key) : first) as T
  const value = useSyncExternalStore(subscribe, get)
  const set = useCallback((next: T | ((now: T) => T)) => { kept.set(key, typeof next === 'function' ? (next as (now: T) => T)(get()) : next); tell() }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  return [value, set]
}
/** With `value`, only when that is still what is kept. */
export const forget = (key: string, value?: unknown) => { if ((value === undefined || kept.get(key) === value) && kept.delete(key)) tell() }
export const NOTE = 'repertoire-note '
/** Things that were typed but not saved. They make no sense anymore once other data takes the place of what they were about. */
export const forgetDrafts = () => { for (const key of [...kept.keys()]) if (key === 'coach-form' || key.startsWith(NOTE)) kept.delete(key); tell() }

/** Work with a result. When someone leaves in the middle of it, the result is there when they come back. */
export interface Job { busy: boolean; message: { kind: string; text: string; /** About a change that can be undone, so it stays as long as that. */ undo?: boolean } | null }
const IDLE: Job = { busy: false, message: null }
export function useJob(key: string) {
  const [job, setJob] = useKept(key, IDLE)
  useEffect(() => () => setJob((now) => (now.busy || now.message?.undo ? now : IDLE)), [setJob])
  /** Does the work, and shows what it returns, or why it failed. */
  const run = async (work: () => Promise<Job['message'] | void>) => {
    setJob({ busy: true, message: null })
    try { setJob({ busy: false, message: (await work()) ?? null }) } catch (e) { setJob({ busy: false, message: { kind: 'bad', text: (e as Error).message } }) }
  }
  return { ...job, run, say: (message: Job['message']) => setJob((now) => ({ ...now, message })) }
}

export type Undoable = 'restore' | 'progress' | 'everything' | null
/** Whether the last restore or reset can still be undone. The main process knows, and this follows it. */
export function useUndoable(): [Undoable, (next: Undoable) => void] {
  const [undoable, set] = useKept<Undoable>('undoable', null)
  useEffect(() => { api('backup:undoable').then(set, () => undefined) }, [set])
  return [undoable, set]
}
