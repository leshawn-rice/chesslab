// Ratings from results, for measure-bots.mjs and report-bots.mjs.

/** Ratings that explain the results best. `players` are { key, start, anchor }, and anchors stay where they start. `games` are [white, black, score for White]. One imaginary draw against a 1000 player keeps perfect scores finite. */
export function fit(players, games) {
  const r = new Map(players.map((p) => [p.key, p.start]))
  const seen = new Map(players.map((p) => [p.key, []]))
  for (const [a, b, s] of games) if (r.has(a) && r.has(b)) { seen.get(a).push([b, s]); seen.get(b).push([a, 1 - s]) }
  for (let round = 0; round < 400; round++) {
    let moved = 0
    for (const p of players) {
      if (p.anchor) continue
      let slope = 0, curve = 0
      const add = (theirs, s) => { const e = 1 / (1 + 10 ** ((theirs - r.get(p.key)) / 400)); slope += s - e; curve += e * (1 - e) }
      for (const [foe, s] of seen.get(p.key)) add(r.get(foe), s)
      add(1000, 0.5)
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
