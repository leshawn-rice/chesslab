import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import type { GameRecord, Progress, Settings } from '@shared/api'
import type { Bot } from '@shared/bots'
import type { Course } from '@shared/content'
import type { Placement } from '@shared/placement'
import { api } from './api'
import { applyAudioSettings } from './audio'

interface State {
  courses: Course[]
  bots: Bot[]
  games: GameRecord[]
  progress: Progress
  settings: Settings
  setBots(b: Bot[]): void
  setProgress(p: Progress): void
  reloadGames(): Promise<void>
  /** Reads everything again, after a backup replaced it. */
  reload(): Promise<void>
  /** Saves a placement, which also sets the ratings. */
  place(p: Placement): Promise<void>
  setSetting(key: keyof Settings, value: string): Promise<void>
}
const Ctx = createContext<State | null>(null)
export const useApp = () => useContext(Ctx)!

export function AppProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<Pick<State, 'courses' | 'bots' | 'games' | 'progress' | 'settings'> | null>(null)
  const [error, setError] = useState('')
  const reload = useCallback(async () => {
    const [content, bots, games, progress, settings] = await Promise.all([api('content:get'), api('bots:list'), api('games:list'), api('progress:get'), api('settings:get')])
    if (content.errors.length) console.error(content.errors.join('\n'))
    setData({ courses: content.courses, bots, games, progress, settings })
  }, [])
  useEffect(() => { reload().catch((e) => setError(e.message)) }, [reload])
  const theme = data?.settings.theme ?? 'dark'
  useEffect(() => { document.documentElement.dataset.theme = theme }, [theme])

  const settings = data?.settings
  useEffect(() => { document.documentElement.dataset.reduceMotion = String(settings?.motion === 'less') }, [settings?.motion])
  useEffect(() => { if (settings) applyAudioSettings(settings) }, [settings])

  const patch = useCallback((p: Partial<State>) => setData((d) => d && { ...d, ...p }), [])
  const reloadGames = useCallback(async () => patch({ games: await api('games:list') }), [patch])
  const setSetting = useCallback(async (k: keyof Settings, v: string) => patch({ settings: await api('settings:set', k, v) }), [patch])
  const place = useCallback(async (p: Placement) => patch(await api('placement:save', p)), [patch])
  const setBots = useCallback((bots: Bot[]) => patch({ bots }), [patch])
  const setProgress = useCallback((progress: Progress) => patch({ progress }), [patch])

  if (error) return <div className="page narrow" style={{ paddingTop: 64 }}><div className="note bad" role="alert"><b>ChessLab could not load your data.</b>{error}</div></div>
  if (!data) return <div className="page faint" style={{ paddingTop: 64 }} aria-busy>Loading…</div>
  return <Ctx.Provider value={{ ...data, setBots, setProgress, reloadGames, reload, place, setSetting }}>{children}</Ctx.Provider>
}
