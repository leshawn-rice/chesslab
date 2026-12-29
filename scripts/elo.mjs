// Ratings from results, for measure-bots.mjs and report-bots.mjs.

/** Ratings that explain the results best. `players` are { key, start, anchor }, and anchors stay where they start. `games` are [white, black, score for White]. One imaginary draw against a player at the start rating keeps perfect scores finite. */
export function fit(players, games) {
  const r = new Map(players.map((p) => [p.key, p.start]))
  const seen = new Map(players.map((p) => [p.key, []]))
  // All games of a pair at once, so that a hundred thousand games take no longer than a few hundred pairs.
  const sums = new Map()
  for (const [a, b, s] of games) {
    if (!r.has(a) || !r.has(b)) continue
    const of = sums.get(a) ?? sums.set(a, new Map()).get(a), sum = of.get(b) ?? of.set(b, [0, 0]).get(b)
    sum[0]++; sum[1] += s
  }
  for (const [a, of] of sums) for (const [b, [n, s]] of of) { seen.get(a).push([b, s, n]); seen.get(b).push([a, n - s, n]) }
  for (let round = 0; round < 400; round++) {
    let moved = 0
    for (const p of players) {
      if (p.anchor) continue
      let slope = 0, curve = 0
      const add = (theirs, s, n) => { const e = 1 / (1 + 10 ** ((theirs - r.get(p.key)) / 400)); slope += s - n * e; curve += n * e * (1 - e) }
      for (const [foe, s, n] of seen.get(p.key)) add(r.get(foe), s, n)
      add(p.start, 0.5, 1)
      const step = Math.max(-100, Math.min(100, (slope / curve) * (400 / Math.LN10)))
      r.set(p.key, r.get(p.key) + step)
      moved = Math.max(moved, Math.abs(step))
    }
    if (moved < 0.05) break
  }
  return r
}

/** Half the width of the range that holds each rating with 95%, from 100 redraws. Two games of a pair from one opening are drawn together, because what favors a bot in one may do so in the other. */
export function ranges(players, games) {
  const mine = games.filter(([a, b]) => players.some((p) => p.key === a) && players.some((p) => p.key === b))
  const pairs = new Map()
  mine.forEach((g, i) => { const k = g[3] ? [...g.slice(0, 2)].sort().join('|') + g[3] : i; (pairs.get(k) ?? pairs.set(k, []).get(k)).push(g) })
  const units = [...pairs.values()]
  const tries = Array.from({ length: 100 }, () => fit(players, units.flatMap(() => units[Math.floor(Math.random() * units.length)])))
  return new Map(players.map((p) => { const all = tries.map((t) => t.get(p.key)).sort((a, b) => a - b); return [p.key, (all[97] - all[2]) / 2] }))
}

/** How much one game between ratings that are `gap` apart says about the gap. One-sided games say little. */
const weight = (gap) => { const e = 1 / (1 + 10 ** (gap / 400)); return e * (1 - e) * (Math.LN10 / 400) ** 2 }
/**
 * How sure each rating is, through all chains of games down to the anchors, and which games would help most. A bot far from every anchor
 * can only be as sure as the bots between them, so games between those count for it too.
 */
export class Network {
  constructor(players, ratings, games) {
    this.free = players.filter((p) => !p.anchor)
    this.at = new Map(this.free.map((p, i) => [p.key, i]))
    this.players = players
    this.r = ratings
    const n = this.free.length, a = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1e-7 : 0)))
    for (const [x, y] of games) {
      if (!ratings.has(x) || !ratings.has(y)) continue
      const w = weight(ratings.get(x) - ratings.get(y)), i = this.at.get(x), j = this.at.get(y)
      if (i !== undefined) a[i][i] += w
      if (j !== undefined) a[j][j] += w
      if (i !== undefined && j !== undefined) { a[i][j] -= w; a[j][i] -= w }
    }
    this.c = invert(a)
  }
  /** Half the width of the range that holds this player's rating with 95%. */
  off(key) { const i = this.at.get(key); return i === undefined ? 0 : 1.96 * Math.sqrt(this.c[i][i]) }
  /** How the game between two players moves with every rating, and how unsure their gap is. */
  #gap(x, y) {
    const i = this.at.get(x.key), j = this.at.get(y.key)
    return this.free.map((_, k) => (i === undefined ? 0 : this.c[k][i]) - (j === undefined ? 0 : this.c[k][j]))
  }
  /** Counts `n` games between two players as played. */
  add(x, y, n) {
    const v = this.#gap(x, y), i = this.at.get(x.key), j = this.at.get(y.key), w = n * weight(this.r.get(x.key) - this.r.get(y.key))
    const own = (i === undefined ? 0 : v[i]) - (j === undefined ? 0 : v[j]), k = w / (1 + w * own)
    this.c.forEach((row, a) => row.forEach((_, b) => { row[b] -= k * v[a] * v[b] }))
  }
  /** The two players whose next `n` games help the players in `wanted` (key to points) most for the time they take. Null when all are sure enough. */
  best(wanted, seconds, n = 2, furthest = 450) {
    const open = this.free.map((p, i) => [i, wanted.get(p.key)]).filter(([i, w]) => w && 1.96 * Math.sqrt(this.c[i][i]) > w)
    if (!open.length) return null
    let top = null, most = 0
    this.players.forEach((x, a) => this.players.slice(a + 1).forEach((y) => {
      const d = Math.abs(this.r.get(x.key) - this.r.get(y.key))
      if ((x.anchor && y.anchor) || d > furthest) return
      const v = this.#gap(x, y), i = this.at.get(x.key), j = this.at.get(y.key), w = n * weight(d)
      const own = (i === undefined ? 0 : v[i]) - (j === undefined ? 0 : v[j]), k = w / (1 + w * own)
      const gain = open.reduce((s, [o, want]) => s + (k * v[o] ** 2) / want ** 2, 0) / seconds(x, y)
      if (gain > most) { most = gain; top = [x, y] }
    }))
    return top
  }
}
function invert(m) {
  const n = m.length, a = m.map((row, i) => [...row, ...row.map((_, j) => +(i === j))])
  for (let c = 0; c < n; c++) {
    let p = c
    for (let r = c + 1; r < n; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r
    ;[a[c], a[p]] = [a[p], a[c]]
    const d = a[c][c]
    for (let k = c; k < 2 * n; k++) a[c][k] /= d
    for (let r = 0; r < n; r++) if (r !== c && a[r][c]) { const f = a[r][c]; for (let k = c; k < 2 * n; k++) a[r][k] -= f * a[c][k] }
  }
  return a.map((row) => row.slice(n))
}
