// When something practiced should come back. Used for puzzles, own mistakes and opening lines, and it knows nothing about any of them.
//
// This is FSRS-6 with its published default weights (MIT License, Copyright (c) 2022 Open Spaced Repetition). It keeps two numbers
// for each card: stability, the days until the chance of remembering falls to 90%, and difficulty, from 1 to 10. Unlike fixed steps,
// it uses how late or early a review came. The weights were fitted to flashcards. Fitting them to one person takes
// hundreds of reviews, so ChessLab does not try.
const W = [0.212, 1.2931, 2.3065, 8.2956, 6.4133, 0.8334, 3.0194, 0.001, 1.8722, 0.1666, 0.796, 1.4835, 0.0614, 0.2629, 1.6483, 0.6014, 1.8729, 0.5425, 0.0912, 0.0658, 0.1542]
const DECAY = -W[20]
const FACTOR = 0.9 ** (1 / DECAY) - 1
const DAY = 86400000
/** A card whose next break would be longer than this many days is learned for good. */
export const LEARNED_AFTER = 180

/** 1: not remembered. 2: with difficulty. 3: remembered. 4: at once. */
export type Grade = 1 | 2 | 3 | 4
export interface Card {
  stability: number
  difficulty: number
  /** Successes in a row. */
  streak: number
  /** Times answered, and times forgotten after having been known. */
  reps: number
  lapses: number
  /** Null once learned. */
  due: string | null
  seen: string
}

/** What is known about one answer. Everything but `ok` may be missing. */
export interface Answer {
  /** Right at the first try and without help. */
  ok: boolean
  /** Hints taken before the first move. */
  hints?: number
  /** Time until it was settled, in milliseconds. */
  ms?: number
  /** Moves the person had to find. */
  steps?: number
  /** Missed, but only after the first move, which holds the idea, was found alone. */
  idea?: boolean
}
const QUICK = 5000
const SLOW = 45000
export function gradeOf(a: Answer): Grade {
  if (a.hints) return 1
  if (!a.ok) return a.idea ? 2 : 1
  const each = a.ms === undefined ? null : a.ms / Math.max(1, a.steps ?? 1)
  return each === null ? 3 : each > SLOW ? 2 : each < QUICK ? 4 : 3
}

const between = (x: number, low: number, high: number) => Math.min(high, Math.max(low, x))
const firstDifficulty = (g: number) => W[4] - Math.exp(W[5] * (g - 1)) + 1

/** The chance, 0 to 1, that a card is still remembered. */
export const recallChance = (c: Pick<Card, 'stability' | 'seen'>, now: Date) => (1 + (FACTOR * Math.max(0, (now.getTime() - Date.parse(c.seen)) / DAY)) / c.stability) ** DECAY
/** Whole days until the chance of remembering falls to `keep`. */
export const breakFor = (stability: number, keep = 0.9) => Math.max(1, Math.round((stability / FACTOR) * (keep ** (1 / DECAY) - 1)))

/** The card after an answer. `learnedAfter` is the longest break in days; pass Infinity for things that should never stop coming back. */
export function schedule(old: Card | null, grade: Grade, now: Date, learnedAfter = LEARNED_AFTER): Card {
  let stability: number, difficulty: number
  if (!old) {
    stability = W[grade - 1]
    difficulty = between(firstDifficulty(grade), 1, 10)
  } else {
    const { stability: s, difficulty: d } = old
    const days = Math.max(0, (now.getTime() - Date.parse(old.seen)) / DAY)
    const r = recallChance(old, now)
    // Repeating something right away proves little, so it never counts as more than remembered.
    const g = days < 1 && grade === 4 ? 3 : grade
    if (days < 1) {
      const by = Math.exp(W[17] * (g - 3 + W[18])) * s ** -W[19]
      stability = s * (g > 1 ? Math.max(1, by) : by)
    } else if (g === 1) stability = Math.min(W[11] * d ** -W[12] * ((s + 1) ** W[13] - 1) * Math.exp((1 - r) * W[14]), s / Math.exp(W[17] * W[18]))
    else stability = s * (1 + Math.exp(W[8]) * (11 - d) * s ** -W[9] * (Math.exp((1 - r) * W[10]) - 1) * (g === 2 ? W[15] : g === 4 ? W[16] : 1))
    const moved = d + ((10 - d) * -W[6] * (g - 3)) / 9
    difficulty = between(W[7] * firstDifficulty(4) + (1 - W[7]) * moved, 1, 10)
  }
  stability = Math.max(0.001, stability)
  const days = breakFor(stability)
  return {
    stability, difficulty, streak: grade === 1 ? 0 : (old?.streak ?? 0) + 1, reps: (old?.reps ?? 0) + 1, lapses: (old?.lapses ?? 0) + (old && old.streak > 0 && grade === 1 ? 1 : 0),
    due: days > learnedAfter ? null : new Date(now.getTime() + days * DAY).toISOString(), seen: now.toISOString()
  }
}

/** Days between reviews before cards had a stability, after each success in a row. */
const OLD_DAYS = [1, 3, 7, 16, 35]
/** A card from before, which only knew its successes in a row. Its due date stays, and its last break becomes its stability. */
export const fromStreak = (streak: number, due: string | null, seen: string): Card => ({
  stability: OLD_DAYS[Math.min(streak, OLD_DAYS.length - 1)], difficulty: between(firstDifficulty(3), 1, 10), streak, reps: Math.max(1, streak), lapses: 0, due, seen
})

/**
 * How well something is known, from its latest answer. Recognized: the idea was found, but with help or not to the end.
 * Recalled: solved alone. Retained: solved alone after a break of three weeks or more.
 */
export type Memory = 'missed' | 'recognized' | 'recalled' | 'retained'
export const RETAINED_AFTER = 21
export const memoryOf = (a: { ok: boolean; idea?: boolean | null; hints?: number | null; gap?: number | null }): Memory =>
  !a.ok ? (a.idea || a.hints ? 'recognized' : 'missed') : (a.gap ?? 0) >= RETAINED_AFTER ? 'retained' : 'recalled'
