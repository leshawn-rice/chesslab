import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import type { ApiMap, GameRecord } from '@shared/api'
import { api } from '../api'
import { useApp } from '../state'
import { Bar, Empty } from './ui'

/** What a finished game shows about its subject, once Stockfish has checked it. `missing` is said about a game of another kind. */
export function useGameReport<C extends 'gauntlet:report' | 'practice:sparred'>(id: string, channel: C, missing: string) {
  const { games, reloadGames } = useApp()
  const game = games.find((g) => g.id === id)
  const [report, setReport] = useState<NonNullable<ApiMap[C][1]> | null>(null)
  const [progress, setProgress] = useState<[number, number]>([0, 1])
  const [error, setError] = useState('')
  const over = !!game && game.result !== '*'
  useEffect(() => {
    if (!over) return
    let here = true
    const off = window.chesslab.onReviewProgress((g, done, total) => { if (g === id && here) setProgress([done, total]) })
    api('engine:review', id).then(() => api(channel, id)).then((r) => {
      if (!here) return
      if (r) setReport(r)
      else setError(missing)
      void reloadGames()
    }).catch((e) => { if (here) setError((e as Error).message) })
    return () => { here = false; off() }
  }, [id, over, channel, missing, reloadGames])
  return { game: over ? game : null, unfinished: over ? undefined : game, report, progress, error }
}

/** In place of a report, when the game is not over or not there. */
export function NoReport({ game, back, label }: { game?: GameRecord; back: string; label: string }) {
  return <div className="page"><Empty title={game ? 'This game is not over yet' : 'That game does not exist'}><Link className="btn" to={game ? `/game/${game.id}` : back}>{game ? 'Back to the game' : label}</Link></Empty></div>
}

export function CheckingGame({ progress }: { progress: [number, number] }) {
  return <div className="card stack" role="status"><p className="muted">Stockfish is checking your game.</p><Bar value={progress[0]} max={progress[1]} label="Game check progress" /></div>
}
