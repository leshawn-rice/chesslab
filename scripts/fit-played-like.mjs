// Works out how a single game's moves say what rating somebody played like, from the many Lichess games in out/plays.jsonl, and compares it
// with the formula in src/shared/game-rating.ts.
//
//   node scripts/fit-played-like.mjs out/plays.jsonl [out/reviewed.json ...] [--pace rapid] [--lines 1000000]
//
// plays.jsonl comes from `rate-play.mjs prepare`. Its scores are Lichess's, which do not say what the engine's first choice was. So these
// formulas only use how much each move gave up. The other files come from review-human-games.mjs and hold the app's own reviews. They are
// never fitted to: they show whether a formula made with Lichess's scores still works with the app's.
import { createReadStream, readFileSync } from 'node:fs'
import { constants, setPriority } from 'node:os'
import { createInterface } from 'node:readline'
import { build } from 'esbuild'
import { expand, look, mean, mid, pack, winChance, KINDS, FROM, WIDE, BANDS } from './rate-play.mjs'

setPriority(constants.priority.PRIORITY_LOW)
const named = (n, or) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? or : process.argv[i + 1] }
const files = process.argv.slice(2).filter((a, i, all) => !a.startsWith('--') && !all[i - 1]?.startsWith('--')), PACE = named('pace', 'rapid'), LINES = Number(named('lines', Infinity)), EACH = 5
await build({ entryPoints: ['src/shared/game-rating.ts'], outfile: 'out/game-rating.mjs', bundle: true, platform: 'node', format: 'esm', packages: 'external', alias: { '@shared': './src/shared' }, logLevel: 'error' })
const { estimate, playOf, terms, FEWEST, FORM, PEOPLE, SPREAD, WEIGHTS } = await import('../out/game-rating.mjs')

/** How many moves gave up at least 0.5, 1.5, 3, 6, 12, 20 and 35 winning chances. */
const count = (moves) => { const n = new Float64Array(KINDS); for (const m of moves) n[m % KINDS]++; for (let k = KINDS - 2; k > 0; k--) n[k] += n[k + 1]; return n }
const train = [], test = [], used = new Map()
let read = 0
for await (const l of createInterface({ input: createReadStream(files[0]) })) {
  if (++read > LINES) break
  if (!l.includes(`"pace":"${PACE}"`)) continue
  const g = JSON.parse(l)
  g.s.forEach((moves, i) => {
    if (moves.length < FEWEST) return
    // Players kept for the check never help the fit, and nobody counts with more than five games.
    if (!g.test[i] && g.test.includes(true)) return
    const n = used.get(g.who[i]) ?? 0
    if (n >= (g.test[i] ? 1 : EACH)) return
    used.set(g.who[i], n + 1);
    (g.test[i] ? test : train).push({ rating: g.r[i], n: moves.length, over: count(moves), moves })
  })
}
/** Usual shares, mixed in as four moves so that a few lucky ones count for less. */
const usual = Array.from({ length: KINDS }, (_, k) => train.reduce((s, r) => s + r.over[k], 0) / train.reduce((s, r) => s + r.n, 0))
const share = (r, k) => (r.over[k] + 4 * usual[k]) / (r.n + 4)
const FORMULAS = {
  'one number': (r) => [1, share(r, 1) + share(r, 3) + share(r, 5)],
  'good and bad moves': (r) => [1, share(r, 1), share(r, 4)],
  'four kinds': (r) => [1, share(r, 1), share(r, 3), share(r, 5), share(r, 7)],
  'all kinds': (r) => [1, ...[1, 2, 3, 4, 5, 6, 7].map((k) => share(r, k))],
  'four kinds, and length': (r) => [1, share(r, 1), share(r, 3), share(r, 5), share(r, 7), Math.log(r.n)]
}

/** Least squares with every stretch of 200 points counting the same, then stretched so that good and bad players are not pulled to the middle. The app pulls later. */
function solve(list, x) {
  const size = new Map(), band = (r) => Math.max(2, Math.min(12, Math.floor(r.rating / 200)))
  for (const r of list) size.set(band(r), (size.get(band(r)) ?? 0) + 1)
  const n = x(list[0]).length, m = Array.from({ length: n }, () => new Float64Array(n + 1))
  for (const r of list) { const v = x(r), w = 1 / size.get(band(r)); for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) m[i][j] += w * v[i] * v[j]; m[i][n] += w * v[i] * r.rating } }
  for (let i = 0; i < n; i++) for (let k = 0; k < n; k++) if (k !== i) { const f = m[k][i] / m[i][i]; for (let j = i; j <= n; j++) m[k][j] -= f * m[i][j] }
  const w = m.map((r, i) => r[n] / r[i]), guess = (r) => x(r).reduce((s, t, i) => s + t * w[i], 0)
  let total = 0, mr = 0, mg = 0, up = 0, down = 0
  for (const r of list) { const q = 1 / size.get(band(r)); total += q; mr += q * r.rating; mg += q * guess(r) }
  mr /= total; mg /= total
  for (const r of list) { const q = 1 / size.get(band(r)); up += q * (r.rating - mr) * (guess(r) - mg); down += q * (r.rating - mr) ** 2 }
  const pull = up / down
  return w.map((v, i) => (v - (i ? 0 : mg)) / pull + (i ? 0 : mr))
}
/** How far off, as a part that stays and a part that shrinks with more moves. */
function spreadOf(list, guess) {
  const xs = list.map((r) => 1 / r.n), ys = list.map((r) => (guess(r) - r.rating) ** 2), mx = mean(xs), my = mean(ys)
  const slope = Math.max(0, mean(xs.map((x, i) => (x - mx) * (ys[i] - my))) / mean(xs.map((x) => (x - mx) ** 2)))
  return { always: Math.sqrt(Math.max(0, my - slope * mx)), perMove: Math.sqrt(slope) }
}
/** The likeliest rating between 100 and 2500 by how often people of each rating make such moves in such situations. */
const logs = expand(JSON.parse(readFileSync('scripts/human-play.json', 'utf8'))[PACE].curves)
const byTables = (temper) => (r, known) => {
  const at = Array.from({ length: BANDS }, (_, b) => r.moves.reduce((s, m) => s + logs[b][m], 0) * temper), [middle, width] = known === null ? [PEOPLE.middle, PEOPLE.width] : [known, FORM]
  let sum = 0, all = 0
  const top = Math.max(...at)
  for (let v = 300; v <= 2700; v += 50) {
    const x = Math.max(0, Math.min(BANDS - 1, (v - FROM) / WIDE)), b = Math.min(BANDS - 2, Math.floor(x)), p = Math.exp(at[b] + (x - b) * (at[b + 1] - at[b]) - top - (v - middle) ** 2 / (2 * width ** 2))
    sum += p * v; all += p
  }
  return sum / all
}
/** As the app does it: pulled toward what is known about the player, more so in short games. */
const pulled = (guess, spread) => (r, known) => {
  const off = spread.always ** 2 + spread.perMove ** 2 / r.n, [middle, width] = known === null ? [PEOPLE.middle, PEOPLE.width] : [known, FORM]
  return Math.max(100, Math.min(2500, middle + (width ** 2 / (width ** 2 + off)) * (guess(r) - middle)))
}
// What is known about a player is itself somewhat off. Here by up to 200 either way, always the same for the same line.
const near = (r, i) => r.rating + ((Math.imul(i + 1, 2654435761) >>> 0) / 2 ** 32 - 0.5) * 400
function show(name, list, method) {
  for (const known of [false, true]) {
    const e = list.map((r, i) => ({ rating: r.rating, e: method(r, known ? near(r, i) : null) - r.rating })), typical = (l) => Math.round(mid(l.map((o) => Math.abs(o.e)), 0.5))
    // Each stretch of ratings counts the same, whatever its size.
    const parts = [[0, 800], [800, 1200], [1200, 1600], [1600, 2000], [2000, 4000]].map(([a, b]) => e.filter((o) => o.rating >= a && o.rating < b)).map((l) => (l.length < 20 ? '-' : `${typical(l)} (${Math.round(mean(l.map((o) => o.e)))})`))
    console.log(`${(known ? '  roughly known' : name).padEnd(34)} ${String(typical(e)).padStart(5)} ${parts.map((p) => p.padStart(11)).join('')}`)
  }
}
const head = (title, n) => console.log(`\n${title}, ${n} sides\n${'typical error (lean)'.padEnd(34)}   all ${['under 800', '800+', '1200+', '1600+', '2000+'].map((p) => p.padStart(11)).join('')}`)

console.log(`${train.length} sides of games to fit, ${test.length} players to test, ${PACE}. Usual shares ${usual.slice(1).map((v) => v.toFixed(3)).join(' ')}`)
const made = Object.entries(FORMULAS).map(([name, x]) => { const w = solve(train, x), guess = (r) => x(r).reduce((s, t, i) => s + t * w[i], 0); return { name, w, guess, spread: spreadOf(test, guess) } })
for (const m of made) console.log(m.name.padEnd(24), 'weights', m.w.map(Math.round).join(' '), '| spread', Math.round(m.spread.always), Math.round(m.spread.perMove))
head('Players not used for the fit, Lichess\'s scores', test.length)
show('always the middle', test, (r, known) => known ?? PEOPLE.middle)
for (const m of made) show(m.name, test, pulled(m.guess, m.spread))
for (const t of [1, 0.6, 0.35]) show(`tables, counting ${t}`, test, byTables(t))

for (const f of files.slice(1)) {
  const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', rows = []
  for (const g of JSON.parse(readFileSync(f, 'utf8'))) {
    const moves = g.moves.map((m) => ({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] })), plays = playOf(START, g.moves, g.evals)
    look(moves, g.evals.map((e) => winChance(e))).forEach((side, i) => {
      const packed = side.map((m) => pack({ ...m, lost: g.moves[m.ply] === g.evals[m.ply].best ? 0 : m.lost }))
      if (plays[i].moves >= FEWEST && packed.length >= FEWEST) rows.push({ rating: g.ratings[i], n: packed.length, over: count(packed), moves: packed, play: plays[i] })
    })
  }
  head(`${f}, the app's reviews`, rows.length)
  show('always the middle', rows, (r, known) => known ?? PEOPLE.middle)
  show('the app today', rows, (r, known) => estimate(r.play, known))
  show('the app today, honest spread', rows, pulled((r) => terms(r.play).reduce((s, t, i) => s + t * WEIGHTS[i], 0), { always: 514, perMove: 3019 }))
  for (const m of made) { show(m.name, rows, pulled(m.guess, m.spread)); show(`${m.name}, the app's spread`, rows, pulled(m.guess, SPREAD)) }
  for (const t of [1, 0.6, 0.35]) show(`tables, counting ${t}`, rows, byTables(t))
  console.log('shares over each step', Array.from({ length: KINDS - 1 }, (_, k) => (rows.reduce((s, r) => s + r.over[k + 1], 0) / rows.reduce((s, r) => s + r.n, 0)).toFixed(3)).join(' '))
}
