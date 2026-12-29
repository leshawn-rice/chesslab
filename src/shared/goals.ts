// Daily goals and achievements. Everything here is worked out from games, answers and lessons that ChessLab saves anyway.
import type { GameRecord } from './api'
import { dayStreak, longestStreak } from './insights'
import { neverRated } from './rating'
import { accuracyOf, winChance } from './review'

export interface Goal { id: 'exercises' | 'game' | 'study'; name: string; done: number; target: number; to: string }
export interface Achievement { id: string; name: string; how: string; done: number; target: number }
export interface Goals {
  today: Goal[]
  /** The last seven days, oldest first, and whether anything was done on each. */
  week: { day: string; active: boolean }[]
  streak: number
  /** The closest to finished first, then those already earned. */
  achievements: Achievement[]
}
export interface GoalFacts {
  now: Date
  games: GameRecord[]
  /** Every answer given, in any training mode. */
  answers: { at: string; kind: string }[]
  puzzlesSolved: number
  openingsLearned: number
  /** Best scores by training mode. */
  best: Record<string, number>
  /** How many of its lessons are finished, for each interactive course. */
  courses: { done: number; of: number }[]
  /** Planned days off, from 0 for Monday. */
  rest?: number[]
}

/** Finished games the person played here. Imported games are left out. */
export const playedGames = (games: GameRecord[]) => games.filter((g) => g.result !== '*' && g.botId !== 'imported' && g.moves.length - (g.drill?.from ?? 0) > 3)
const won = (g: GameRecord) => (g.result === '1-0' ? 'w' : g.result === '0-1' ? 'b' : '') === g.playerColor

/** The person's winning chances before each move and at the end. Null when the game was not reviewed. */
function chances(g: GameRecord): number[] | null {
  if (g.evals?.length !== g.moves.length + 1) return null
  return g.evals.map((e) => (g.playerColor === 'w' ? winChance(e) : 100 - winChance(e)))
}
function accuracy(g: GameRecord): number {
  const c = chances(g)
  if (!c) return 0
  const first = g.startFen.split(' ')[1] === g.playerColor ? 0 : 1
  const mine = g.moves.flatMap((_, i) => (i % 2 === first ? [{ loss: Math.max(0, c[i] - c[i + 1]) }] : []))
  return accuracyOf(mine) ?? 0
}

export function buildGoals(f: GoalFacts): Goals {
  const start = new Date(f.now.getFullYear(), f.now.getMonth(), f.now.getDate())
  const played = playedGames(f.games)
  const today = f.answers.filter((a) => new Date(a.at) >= start)
  const stamps = [...f.answers.map((a) => a.at), ...played.map((g) => g.updatedAt)]
  const active = new Set(stamps.map((s) => new Date(s).toDateString()))
  const goal = (id: Goal['id'], name: string, done: number, target: number, to: string): Goal => ({ id, name, done: Math.min(done, target), target, to })

  // Games with the coach or the double and practice positions are for learning, and hints decide games, so none of those count as beating someone.
  const wins = played.filter((g) => won(g) && !g.assisted && !g.drill && !neverRated(g.botId))
  const strongest = Math.max(0, ...wins.map((g) => g.botRating ?? 0))
  const long = played.filter((g) => !g.drill && !g.assisted && g.moves.length >= 40)
  const longest = longestStreak(stamps, f.rest)
  /** The highest step reached and the next one, so there is always something behind and something ahead. */
  const steps = (all: number[], have: number, make: (step: number) => [string, string, string, number, number]) =>
    [all.filter((s) => have >= s).at(-1), all.find((s) => have < s)].flatMap((s) => (s === undefined ? [] : [make(s)]))
  const list: Achievement[] = ([
    ['first-win', 'First win', 'Win a game without hints or takebacks', wins.length, 1],
    ...steps([600, 800, 1000, 1200, 1400, 1600, 1800, 2000], strongest, (n) => [`beat-${n}`, `Beat ${n}`, `Beat a bot rated ${n} or higher without help`, strongest >= n ? 1 : 0, 1]),
    ['comeback', 'Comeback', 'Win a game after your chances fell below 10%. Review the game to count it', wins.filter((g) => chances(g)?.some((c) => c < 10)).length, 1],
    ['accurate', 'Sharp play', 'Reach 90% accuracy in a reviewed game of 20 moves or more', long.filter((g) => accuracy(g) >= 90).length, 1],
    ['endgame', 'Finisher', 'Win or hold an endgame position from Practice', played.filter((g) => g.drill?.area === 'endgame' && (g.drill.goal === 'win' ? won(g) : g.drill.goal === 'draw' && (won(g) || g.result === '1/2-1/2'))).length, 1],
    ...steps([25, 100, 250, 500, 1000], f.puzzlesSolved, (n) => [`puzzles-${n}`, `${n} puzzles`, `Solve ${n} different puzzles`, f.puzzlesSolved, n]),
    ['quick', 'Quick eyes', 'Solve 15 puzzles in one timed run', Math.max(0, ...Object.entries(f.best).filter(([k]) => k.startsWith('puzzles-')).map(([, n]) => n)), 15],
    ['opening', 'Prepared', 'Play an opening line from memory', f.openingsLearned, 1],
    ['course', 'Course complete', 'Finish every lesson in a course', f.courses.some((c) => c.of > 0 && c.done === c.of) ? 1 : 0, 1],
    ...steps([3, 7, 14, 30, 100], longest, (n) => [`days-${n}`, `${n}-day streak`, `Play or practice ${n} days in a row${f.rest?.length ? '. Your days off are skipped' : ''}`, longest, n])
  ] as [string, string, string, number, number][]).map(([id, name, how, done, target]) => ({ id, name, how, done: Math.min(done, target), target }))
  const part = (a: Achievement) => a.done / a.target
  return {
    today: [
      goal('exercises', 'Answer 10 exercises', today.length, 10, '/practice'),
      goal('game', 'Finish a game', played.filter((g) => !g.drill && new Date(g.updatedAt) >= start).length, 1, '/play'),
      goal('study', 'Work on a lesson, an opening, or one of your mistakes', today.filter((a) => ['lesson', 'opening', 'mistake'].includes(a.kind)).length, 1, '/learn')
    ],
    week: Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() - 6 + i)
      return { day: d.toLocaleDateString('en-US', { weekday: 'long' }), active: active.has(d.toDateString()) }
    }),
    streak: dayStreak(stamps, f.now, f.rest),
    achievements: [...list.filter((a) => part(a) < 1).sort((a, b) => part(b) - part(a)), ...list.filter((a) => part(a) === 1)]
  }
}
