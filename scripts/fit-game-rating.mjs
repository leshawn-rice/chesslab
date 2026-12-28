// Works out the weights in src/shared/game-rating.ts from out/reviewed-games.json, and how far off they are on games held back.
import { readFileSync } from 'node:fs'
import { build } from 'esbuild'

await build({ entryPoints: ['src/shared/game-rating.ts'], outfile: 'out/game-rating.mjs', bundle: true, platform: 'node', format: 'esm', alias: { '@shared': './src/shared' }, logLevel: 'error' })
const { playOf, terms, FEWEST } = await import('../out/game-rating.mjs')
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const games = JSON.parse(readFileSync('out/reviewed-games.json', 'utf8'))
const all = games.flatMap((g, i) => playOf(START, g.moves, g.evals).map((p, s) => ({ game: i, id: s ? g.black : g.white, rating: g.ratings[s], p, x: terms(p) })))
const rows = all.filter((r) => r.p.moves >= FEWEST)
// Each stretch of 500 points counts the same, or the many strong players would pull weak ones up.
const stretch = (r) => Math.floor(r.rating / 500)
for (const r of rows) r.weight = rows.length / rows.filter((x) => stretch(x) === stretch(r)).length / 5

/** Least squares, with a little damping. */
function fit(rows) {
  const n = rows[0].x.length
  const m = Array.from({ length: n }, (_, i) => [...Array.from({ length: n }, (_, j) => rows.reduce((s, r) => s + r.weight * r.x[i] * r.x[j], 0) + (i === j && i ? 0.01 : 0)), rows.reduce((s, r) => s + r.weight * r.x[i] * r.rating, 0)])
  for (let i = 0; i < n; i++) for (let k = 0; k < n; k++) if (k !== i) { const f = m[k][i] / m[i][i]; for (let j = i; j <= n; j++) m[k][j] -= f * m[i][j] }
  return m.map((r, i) => r[n] / r[i])
}
const guess = (w, r) => Math.max(100, Math.min(2500, r.x.reduce((s, t, i) => s + t * w[i], 0)))
const mean = (l) => l.reduce((a, b) => a + b, 0) / l.length
const median = (l) => [...l].sort((a, b) => a - b)[Math.floor(l.length / 2)]
const show = (name, l) => console.log(name.padEnd(34), String(l.length).padStart(4), 'typically off by', String(Math.round(median(l.map(Math.abs)))).padStart(4), ' average', Math.round(mean(l.map(Math.abs))), ' within 200:', `${Math.round(100 * mean(l.map((e) => +(Math.abs(e) <= 200))))}%`, ' lean', Math.round(mean(l)))

/** Errors on rows whose group was held back from the fit. */
const heldBack = (group) => [...new Set(rows.map(group))].flatMap((g) => { const w = fit(rows.filter((r) => group(r) !== g)); return rows.filter((r) => group(r) === g).map((r) => ({ r, e: guess(w, r) - r.rating })) })
const w = fit(rows)
console.log(`${games.length} games, ${rows.length} of ${all.length} sides with at least ${FEWEST} moves that count`)
console.log('WEIGHTS', w.map((x) => Math.round(x)))
const out = heldBack((r) => r.game % 5)
show('games held back', out.map((o) => o.e))
for (const [a, b] of [[10, 15], [15, 25], [25, 40], [40, 999]]) { const l = out.filter((o) => o.r.p.moves >= a && o.r.p.moves < b).map((o) => o.e); if (l.length) show(`  ${a} to ${b} moves`, l) }
for (const [a, b] of [[0, 800], [800, 1600], [1600, 3000]]) { const l = out.filter((o) => o.r.rating >= a && o.r.rating < b).map((o) => o.e); if (l.length) show(`  rated ${a} to ${b}`, l) }
show('players held back', heldBack((r) => r.id).map((o) => o.e))
show('always guessing the average', rows.map((r) => mean(rows.map((x) => x.rating)) - r.rating))
// In the app a known rating pulls the result. Here that rating is itself off by about 200.
const { SPREAD, FORM } = await import('../out/game-rating.mjs')
let seed = 1
const noise = () => (((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1) * 400
show('  with a roughly known rating', out.map(({ r, e }) => { const known = r.rating + noise(); return known + (FORM ** 2 / (FORM ** 2 + SPREAD.always ** 2 + SPREAD.perMove ** 2 / r.p.moves)) * (r.rating + e - known) - r.rating }))
// Squared error as always² + perMove² / moves.
const xs = out.map((o) => 1 / o.r.p.moves), ys = out.map((o) => o.e ** 2), mx = mean(xs), my = mean(ys)
const slope = Math.max(0, mean(xs.map((x, i) => (x - mx) * (ys[i] - my))) / mean(xs.map((x) => (x - mx) ** 2)))
console.log('SPREAD', Math.round(Math.sqrt(Math.max(0, my - slope * mx))), Math.round(Math.sqrt(slope)))
