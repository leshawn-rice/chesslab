import { useNavigate } from 'react-router-dom'
import type { GameRecord } from '@shared/api'
import type { Bot } from '@shared/bots'
import { setUp, type PracticePosition } from '@shared/practice'
import { readPlacement } from '@shared/placement'
import { ratingHistory } from '@shared/rating'
import { api } from './api'
import { useApp } from './state'

type Start = { startFen: string; moves: string[]; color: 'w' | 'b'; bot: Bot; rating: number | null; drill?: Omit<NonNullable<GameRecord['drill']>, 'from'>; plan?: GameRecord['plan'] }

/** A bot near a rating: Maia where it can play at that level, one of the characters below and above that, and Stockfish for the strongest. */
export function botNear(bots: Bot[], rating: number): { bot: Bot; rating: number | null } {
  const maia = bots.find((b) => b.id === 'maia')
  if (maia?.range && rating >= maia.range.min && rating <= maia.range.max) return { bot: maia, rating: Math.round(rating / 100) * 100 }
  const stockfish = bots.find((b) => b.id === 'stockfish')
  if (stockfish?.range && rating > 2200) return { bot: stockfish, rating: Math.min(stockfish.range.max, Math.round(rating / 20) * 20) }
  const bot = bots.filter((b) => b.kind === 'house').sort((a, b) => Math.abs(a.rating! - rating) - Math.abs(b.rating! - rating))[0]
  return { bot, rating: bot.rating ?? null }
}

/** Starts games from set positions. They are saved like other games, but never rated. */
export function useDrill() {
  const { bots, games, settings, reloadGames } = useApp()
  const navigate = useNavigate()
  const myRating = ratingHistory([...games].reverse(), readPlacement(settings.placement)).at(-1)!
  const start = async ({ startFen, moves, color, bot, rating, drill, plan }: Start) => {
    const now = new Date().toISOString()
    const game: GameRecord = {
      id: crypto.randomUUID(), createdAt: now, updatedAt: now, botId: bot.id, botName: bot.name, botRating: rating, playerColor: color,
      startFen, moves, result: '*', ending: '', clock: null, timeLeft: null, assisted: false, evals: null, ...(plan ? { plan } : {}), ...(drill ? { drill: { ...drill, from: moves.length } } : {})
    }
    await api('games:save', game)
    await reloadGames()
    navigate(`/game/${game.id}`)
  }
  const startPosition = (p: PracticePosition, step = 0) => {
    // Endgames are only worth winning against the best defense.
    const full = bots.find((b) => b.id === 'stockfish-full')!
    const { startFen, moves } = setUp(p)
    return start({ startFen, moves, color: p.side === 'white' ? 'w' : 'b', ...(p.kind === 'endgame' ? { bot: full, rating: full.rating ?? null } : botNear(bots, myRating + step)), drill: { id: p.id, title: p.title, goal: p.goal, area: p.kind, brief: p.brief, plan: p.plan } })
  }
  return { start, startPosition, myRating }
}
