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
/** Less often is better. `chance` is how likely each verdict may be when nothing has changed. */
export function rateChange(before: Rate, after: Rate, chance: number): Exclude<Change, null> {
  const withIt = before.count + after.count, all = before.of + after.of
  if (fewerBy(after.count, after.of, withIt, all) < chance) return 'better'
  return fewerBy(before.count, before.of, withIt, all) < chance ? 'worse' : 'steady'
}
