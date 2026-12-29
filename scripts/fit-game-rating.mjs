// Works out the numbers in src/shared/game-rating.ts from games between people, and how far off they are on games held back.
//
//   node scripts/fit-game-rating.mjs out/human-2026.json [other games to test on, not fitted to]
//
// Both files come from review-human-games.mjs. Ratings are Lichess ratings.
import { readFileSync } from 'node:fs'
import { build } from 'esbuild'

await build({ entryPoints: ['src/shared/game-rating.ts'], outfile: 'out/game-rating.mjs', bundle: true, platform: 'node', format: 'esm', packages: 'external', alias: { '@shared': './src/shared' }, logLevel: 'error' })
const { playOf, terms, FEWEST, estimate, PEOPLE, WEIGHTS, SPREAD } = await import('../out/game-rating.mjs')
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const read = (f) => JSON.parse(readFileSync(f, 'utf8')).flatMap((g, i) => playOf(START, g.moves, g.evals).map((p, s) => ({ game: i, rating: g.ratings[s], p, x: terms(p) }))).filter((r) => r.p.moves >= FEWEST)
const rows = read(process.argv[2])
const mean = (l) => l.reduce((a, b) => a + b, 0) / l.length

/** Least squares, then stretched so that good and bad players are not pulled to the middle. The pull comes later, from what is known about the player. */
function fit(list) {
  const band = (r) => Math.floor(r.rating / 200), size = new Map()
  for (const r of list) size.set(band(r), (size.get(band(r)) ?? 0) + 1)
  const weight = (r) => 1 / size.get(band(r))
  const n = list[0].x.length
  const m = Array.from({ length: n }, (_, i) => [...Array.from({ length: n }, (_, j) => list.reduce((s, r) => s + weight(r) * r.x[i] * r.x[j], 0)), list.reduce((s, r) => s + weight(r) * r.x[i] * r.rating, 0)])
  for (let i = 0; i < n; i++) for (let k = 0; k < n; k++) if (k !== i) { const f = m[k][i] / m[i][i]; for (let j = i; j <= n; j++) m[k][j] -= f * m[i][j] }
  const w = m.map((r, i) => r[n] / r[i])
  const total = list.reduce((s, r) => s + weight(r), 0), avg = (f) => list.reduce((s, r) => s + weight(r) * f(r), 0) / total
  const guess = (r) => r.x.reduce((s, t, i) => s + t * w[i], 0)
  const mr = avg((r) => r.rating), mg = avg(guess)
  const pull = avg((r) => (r.rating - mr) * (guess(r) - mg)) / avg((r) => (r.rating - mr) ** 2)
  return w.map((v, i) => (v - (i ? 0 : mg)) / pull + (i ? 0 : mr))
}
const guess = (w, r) => r.x.reduce((s, t, i) => s + t * w[i], 0)
const foldOf = (r) => r.game % 5
const held = [0, 1, 2, 3, 4].flatMap((f) => { const w = fit(rows.filter((r) => foldOf(r) !== f)); return rows.filter((r) => foldOf(r) === f).map((r) => ({ r, e: guess(w, r) - r.rating })) })
console.log(`${rows.length} sides. WEIGHTS`, fit(rows).map(Math.round), 'in the app', WEIGHTS)
const xs = held.map((o) => 1 / o.r.p.moves), ys = held.map((o) => o.e ** 2), mx = mean(xs), my = mean(ys)
const slope = Math.max(0, mean(xs.map((x, i) => (x - mx) * (ys[i] - my))) / mean(xs.map((x) => (x - mx) ** 2)))
console.log('SPREAD', Math.round(Math.sqrt(Math.max(0, my - slope * mx))), Math.round(Math.sqrt(slope)), 'in the app', SPREAD)
console.log('PEOPLE', Math.round(mean(rows.map((r) => r.rating))), Math.round(Math.sqrt(mean(rows.map((r) => (r.rating - mean(rows.map((x) => x.rating))) ** 2)))), 'in the app', PEOPLE)

const median = (l) => [...l].sort((a, b) => a - b)[Math.floor(l.length / 2)]
function show(name, list) {
  console.log(`\n${name}`.padEnd(26), 'games  typical  lean')
  for (const [a, b] of [[0, 800], [800, 1200], [1200, 1600], [1600, 2200], [0, 3000]]) { const l = list.filter((o) => o.rating >= a && o.rating < b).map((o) => o.e); if (l.length) console.log(`  ${b === 3000 ? 'all' : `${a} to ${b - 1}`}`.padEnd(24), String(l.length).padStart(5), String(Math.round(median(l.map(Math.abs)))).padStart(7), String(Math.round(mean(l))).padStart(6)) }
}
// The known rating in the app is itself somewhat off. Here by up to 200 either way, always the same for the same game.
const near = (r) => r.rating + ((Math.imul(r.game + 1, 2654435761) >>> 0) / 2 ** 32 - 0.5) * 400
/** As the app does it, with weights that never saw the game. */
const asApp = (list, w, known) => list.map((r) => ({ rating: r.rating, e: estimate(r.p, known ? near(r) : null, w) - r.rating }))
const folds = (known) => [0, 1, 2, 3, 4].flatMap((f) => asApp(rows.filter((r) => foldOf(r) === f), fit(rows.filter((r) => foldOf(r) !== f)), known))
show('Held back, rating unknown', folds(false))
show('Held back, roughly known', folds(true))
for (const f of process.argv.slice(3)) { const w = fit(rows); show(`${f}, unknown`, asApp(read(f), w, false)); show(`${f}, roughly known`, asApp(read(f), w, true)) }
