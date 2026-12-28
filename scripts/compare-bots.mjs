// Compares how bots play with how people of known rating play, both checked by Stockfish in the same way.
//
//   node scripts/compare-bots.mjs out/human-games.json out/bots-now.json [out/maia-now.json]
//
// The first file comes from review-human-games.mjs, the others from play-reviewed-games.mjs. For each measure, a line is fitted
// to the people (measure against rating), and then read backwards for each bot. Ratings are Lichess ratings.
import { readFileSync } from 'node:fs'
import { build } from 'esbuild'

for (const f of ['game-rating', 'review']) await build({ entryPoints: [`src/shared/${f}.ts`], outfile: `out/${f}.mjs`, bundle: true, platform: 'node', format: 'esm', packages: 'external', alias: { '@shared': './src/shared' }, logLevel: 'error' })
const { playOf } = await import('../out/game-rating.mjs')
const { winChance } = await import('../out/review.mjs')
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const read = (f) => JSON.parse(readFileSync(f, 'utf8'))

/** One entry for each side of each game: moves counted, and totals for them. */
function sides(g) {
  const plays = playOf(START, g.moves, g.evals)
  const big = [0, 0]
  g.moves.forEach((uci, i) => {
    const was = winChance(g.evals[i])
    if (was < 5 || was > 95 || uci === g.evals[i].best) return
    if ((i % 2 ? -1 : 1) * (was - winChance(g.evals[i + 1])) >= 20) big[i % 2]++
  })
  return plays.map((p, i) => ({ n: p.moves, loss: p.loss * p.moves, best: p.best * p.moves, big: big[i] }))
}
const MEASURES = { 'loss per move': 'loss', 'engine\'s choice': 'best', 'blunders': 'big' }
const pooled = (list, k) => list.reduce((a, s) => a + s[k], 0) / list.reduce((a, s) => a + s.n, 0)

const people = read(process.argv[2]).flatMap((g) => sides(g).map((s, i) => ({ ...s, rating: g.ratings[i], game: g }))).filter((s) => s.n >= 8)
/** A line through the logarithm of the measure in each stretch of 200 points, weighted by moves. Mistakes shrink by a share, not by an amount. */
function fit(list, k) {
  const bins = new Map()
  for (const s of list) { const b = bins.get(Math.floor(s.rating / 200)) ?? bins.set(Math.floor(s.rating / 200), { n: 0, r: 0, v: 0 }).get(Math.floor(s.rating / 200)); b.n += s.n; b.r += s.n * s.rating; b.v += s[k] }
  const points = [...bins.values()].filter((b) => b.v).map((b) => ({ w: b.n, x: b.r / b.n, y: Math.log(b.v / b.n) }))
  const sum = (f) => points.reduce((a, p) => a + p.w * f(p), 0), w = sum(() => 1), x = sum((p) => p.x) / w, y = sum((p) => p.y) / w
  const slope = sum((p) => (p.x - x) * (p.y - y)) / sum((p) => (p.x - x) ** 2)
  return { at: (r) => Math.exp(y + slope * (r - x)), rating: (v) => x + (Math.log(v) - y) / slope }
}
console.log('People, by rating')
for (let lo = 800; lo < 2200; lo += 200) {
  const l = people.filter((s) => s.rating >= lo && s.rating < lo + 200)
  if (l.length) console.log(`${lo}-${lo + 199}`.padEnd(12), String(l.length).padStart(4), ...Object.entries(MEASURES).map(([name, k]) => `  ${name} ${(pooled(l, k) * (k === 'loss' ? 1 : 100)).toFixed(1)} (line ${(fit(people, k).at(l.reduce((a, s) => a + s.rating, 0) / l.length) * (k === 'loss' ? 1 : 100)).toFixed(1)})`))
}
const pick = (list) => list.map(() => list[Math.floor(Math.random() * list.length)])
const mid = (v, q) => [...v].sort((a, b) => a - b)[Math.floor(q * (v.length - 1))]
console.log('\nBots: the rating of people who play like that, by each measure, then all three, with a 90% range')
const bots = new Map()
for (const f of process.argv.slice(3)) for (const g of read(f)) sides(g).forEach((s, i) => { const id = i ? g.black : g.white; if (s.n >= 8) (bots.get(id) ?? bots.set(id, { label: g.ratings[i], list: [] }).get(id)).list.push(s) })
const rows = [...bots].filter(([, b]) => b.list.length >= 8).sort((a, b) => a[1].label - b[1].label)
const like = (list, from) => Object.values(MEASURES).map((k) => fit(from, k).rating(pooled(list, k)))
for (const [id, { label, list }] of rows) {
  const now = like(list, people)
  const all = Array.from({ length: 200 }, () => { const v = like(pick(list), pick(people)); return v.reduce((a, b) => a + b, 0) / v.length })
  console.log(id.padEnd(16), `label ${label}`.padEnd(11), `games ${list.length}`.padEnd(10), now.map((r) => String(Math.round(r)).padStart(6)).join(''), '  all', Math.round(now.reduce((a, b) => a + b, 0) / 3), `(${Math.round(mid(all, 0.05))} to ${Math.round(mid(all, 0.95))})`, ` loss ${pooled(list, 'loss').toFixed(1)}, choice ${(100 * pooled(list, 'best')).toFixed(0)}%, blunders ${(100 * pooled(list, 'big')).toFixed(1)}%`)
}
