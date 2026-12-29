// How often something happened out of the times it could have, how sure that is, and whether two such numbers really differ.
export type Change = 'better' | 'worse' | 'steady' | null
export interface Rate {
  count: number
  /** The chances there were for it, or the moves played. */
  of: number
  /** Where the real share most likely lies: a 95% interval, from 0 to 1. */
  low: number
  high: number
}
/** Wilson's interval, which also works for small numbers and for shares near 0 or 1. */
export function rateOf(count: number, of: number): Rate {
  if (!of) return { count, of, low: 0, high: 1 }
  const z = 1.96, p = count / of, d = 1 + z ** 2 / of
  const mid = (p + z ** 2 / (2 * of)) / d, half = (z / d) * Math.sqrt((p * (1 - p)) / of + z ** 2 / (4 * of ** 2))
  return { count, of, low: Math.max(0, mid - half), high: Math.min(1, mid + half) }
}
/** The chance that at most `k` of `n` later tries have it when all tries are alike: `withIt` of `all` do. This is Fisher's exact test. */
export function fewerBy(k: number, n: number, withIt: number, all: number): number {
  const logs = [0]
  for (let i = 1; i <= all; i++) logs.push(logs[i - 1] + Math.log(i))
  const ways = (a: number, b: number) => logs[a] - logs[b] - logs[a - b]
  let sum = 0
  for (let i = Math.max(0, n - (all - withIt)); i <= Math.min(k, withIt, n); i++) sum += Math.exp(ways(withIt, i) + ways(all - withIt, n - i) - ways(all, n))
  return Math.min(1, sum)
}
/** What one game adds to a rate. */
export interface Tally { count: number; of: number }
const sum = (list: Tally[]): Tally => list.reduce((a, t) => ({ count: a.count + t.count, of: a.of + t.of }), { count: 0, of: 0 })
/** The rate over many games. Mistakes bunch together in bad games, and the range gets wider when they do. */
export function rateOver(games: Tally[]): Rate {
  const { count, of } = sum(games), p = count / of, n = games.filter((g) => g.of).length
  if (!of || n < 2 || p === 0 || p === 1) return rateOf(count, of)
  const bunched = games.reduce((s, g) => s + (g.count - p * g.of) ** 2, 0)
  // How many times wider the variance is than it would be if every try stood alone.
  const wider = Math.max(1, bunched / (of * p * (1 - p)))
  return { ...rateOf(count / wider, of / wider), count, of }
}
/**
 * Whether it happens less or more often than before. Less often is better. `chance` is how likely each verdict may be when nothing has
 * changed. Whole games are shuffled between the two sides, because the moves of one game are not independent of each other. The
 * shuffles are the same every time, so the answer is too.
 */
export function rateChange(before: Tally[], after: Tally[], chance: number): Exclude<Change, null> {
  const b = sum(before), a = sum(after), withIt = a.count + b.count, all = a.of + b.of
  if (!a.of || !b.of) return 'steady'
  const better = a.count / a.of < b.count / b.of
  // Quick, and it rules out most cases: bunching only makes a change less certain.
  if ((better ? fewerBy(a.count, a.of, withIt, all) : fewerBy(b.count, b.of, withIt, all)) >= chance) return 'steady'
  const gap = Math.abs(a.count / a.of - b.count / b.of) - 1e-9, games = [...before, ...after]
  const side = Math.min(before.length, after.length), smallIsAfter = side === after.length
  const rounds = Math.max(500, Math.min(4000, Math.round(400_000 / side)))
  let seed = 20261228, asFar = 1
  for (let r = 0; r < rounds; r++) {
    let count = 0, of = 0
    for (let i = 0; i < side; i++) {
      seed = (seed * 16807) % 2147483647
      const j = i + (seed % (games.length - i)), g = games[j]
      games[j] = games[i]; games[i] = g
      count += g.count; of += g.of
    }
    if (!of || of === all) continue
    const drop = (withIt - count) / (all - of) - count / of
    if ((smallIsAfter === better ? drop : -drop) >= gap) asFar++
  }
  return asFar / (rounds + 1) < chance ? (better ? 'better' : 'worse') : 'steady'
}
