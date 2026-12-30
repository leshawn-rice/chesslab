// Works out a rating from many games of one player, by how good the moves are, and measures how far off that is.
//
//   node scripts/rate-play.mjs prepare out/lichess-evals.jsonl out/plays.jsonl        looks at each move of a sample from sample-human-games.mjs
//   node scripts/rate-play.mjs fit out/plays.jsonl [--pace rapid]                     writes what it learned to src/shared/human-play.json
//   node scripts/rate-play.mjs test out/plays.jsonl [--pace rapid]                    how far off it is for players it has not seen
//   node scripts/rate-play.mjs rate out/plays.jsonl out/bots.json... [--pace rapid]   the bots, from play-reviewed-games.mjs
//   node scripts/rate-play.mjs places out/plays.jsonl out/places.json                 the bots, from measure-positions.mjs
//
// A move counts by the winning chances it gave up, in a situation: the phase, who stood better, whether the other side had just made a
// mistake, and whether it had just taken something. For each situation, the sample says how often people of a rating give up how much.
// The rating of a player is the one that makes all of their moves together most likely. The same is done for parts of the moves alone.
// When the parts disagree more than they do for people, the player does not play like people do, and the number means little.
import { createReadStream, createWriteStream, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { constants, setPriority } from 'node:os'
import { createInterface } from 'node:readline'
import { Chess } from 'chess.js'
import { build } from 'esbuild'

setPriority(constants.priority.PRIORITY_BELOW_NORMAL)
for (const f of ['opening-names', 'review']) await build({ entryPoints: [`src/shared/${f}.ts`], outfile: `out/${f}.mjs`, bundle: true, platform: 'node', format: 'esm', packages: 'external', alias: { '@shared': './src/shared' }, logLevel: 'error' })
const { openingAt } = await import('../out/opening-names.mjs')
export const { winChance } = await import('../out/review.mjs')
const named = (n, or) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? or : process.argv[i + 1] }

export const STEPS = [0.5, 1.5, 3, 6, 12, 20, 35], KINDS = STEPS.length + 1
const WORTH = { p: 1, n: 3, b: 3, r: 5, q: 9 }
/** The moves that say something, White's and Black's apart, with the situation as a number. `chances` are White's winning chances before each move and at the end. */
export function look(moves, chances) {
  const c = new Chess(), done = [], sides = [[], []]
  let pieces = 62
  const played = moves.map((m) => { const x = c.move(m); done.push(x.lan); if (x.captured && x.captured !== 'p') pieces -= WORTH[x.captured]; if (x.promotion) pieces += WORTH[x.promotion]; return { taken: !!x.captured, pieces } })
  const book = openingAt(done)?.ply ?? 0
  for (let i = book; i < moves.length; i++) {
    const sign = i % 2 ? -1 : 1, mine = (w) => (sign > 0 ? w : 100 - w), was = mine(chances[i])
    if (was < 5 || was > 95) continue
    const lost = Math.max(0, was - mine(chances[i + 1])), left = i ? played[i - 1].pieces : 62
    const phase = left <= 26 ? 2 : i < 24 ? 0 : 1
    const stand = was < 25 ? 0 : was < 42 ? 1 : was < 58 ? 2 : was < 75 ? 3 : 4
    const gift = i && was - mine(chances[i - 1]) >= 10 ? 1 : 0, taken = i && played[i - 1].taken ? 1 : 0
    sides[i % 2].push({ ply: i, lost, cell: ((phase * 5 + stand) * 2 + gift) * 2 + taken })
  }
  return sides
}
const CELLS = 60, MIN = 5
/** Situation and loss in one number. */
export const pack = ({ cell, lost }) => cell * KINDS + STEPS.filter((s) => lost >= s).length
/** White's winning chances before each move and at the end, from the scores in a Lichess game. Null when they do not fit the moves. */
export function chancesOf(sans, evals) {
  const all = [winChance({ cp: 20 }), ...evals.map((e) => (e === 'null' || !e ? null : e[0] === '#' ? winChance({ cp: 0, mate: Number(e.slice(1)) }) : winChance({ cp: Number(e) * 100 })))]
  if (all.length !== sans.length + 1) return null
  if (all.at(-1) === null) all[all.length - 1] = sans.at(-1).endsWith('#') ? (sans.length % 2 ? 100 : 0) : all.at(-2)
  return all
}

/** The ratings that tables are made for: 500, 700 and so on to 2500. */
export const FROM = 500, WIDE = 200, BANDS = 11
/** Least squares, with a little pull toward small weights. */
const solve = (x, y) => {
  const n = x[0].length, a = Array.from({ length: n }, (_, i) => [...Array.from({ length: n }, (_, j) => x.reduce((s, v) => s + v[i] * v[j], 0) + (i === j ? 1 : 0)), x.reduce((s, v, k) => s + v[i] * y[k], 0)])
  for (let i = 0; i < n; i++) { const p = a.slice(i).reduce((b, _, k) => (Math.abs(a[i + k][i]) > Math.abs(a[b][i]) ? i + k : b), i); [a[i], a[p]] = [a[p], a[i]]; for (let k = 0; k < n; k++) if (k !== i) { const f = a[k][i] / a[i][i]; for (let j = i; j <= n; j++) a[k][j] -= f * a[i][j] } }
  return a.map((row, i) => row[n] / row[i])
}
/** For each situation and loss, how often it happens as a curve over the rating: the logarithm of its share, with three numbers. Neighbors steady each other, so chance in one stretch of ratings matters less. */
export function smooth(seen) {
  const curves = []
  for (let c = 0; c < CELLS; c++) {
    const all = seen.map((s) => { let sum = 0; for (let k = 0; k < KINDS; k++) sum += s[c * KINDS + k] + 0.5; return sum })
    for (let k = 0; k < KINDS; k++) {
      const x = [], y = []
      seen.forEach((s, b) => { const n = s[c * KINDS + k] + 0.5, w = Math.sqrt(n), z = (b - 5) / 5; x.push([w, w * z, w * z * z]); y.push(w * Math.log(n / all[b])) })
      curves.push(solve(x, y).map((v) => +v.toFixed(3)))
    }
  }
  return curves
}
/** The curves as a table for each rating. */
export const expand = (curves) => Array.from({ length: BANDS }, (_, b) => {
  const z = (b - 5) / 5, t = Float64Array.from(curves, ([p, q, s]) => p + q * z + s * z * z)
  for (let c = 0; c < CELLS; c++) { let sum = 0; for (let k = 0; k < KINDS; k++) sum += Math.exp(t[c * KINDS + k]); for (let k = 0; k < KINDS; k++) t[c * KINDS + k] -= Math.log(sum) }
  return t
})
const cell = (m) => Math.floor(m / KINDS), phase = (m) => Math.floor(cell(m) / 20), gift = (m) => (cell(m) >> 1) % 2
export const PARTS = { early: (m) => phase(m) === 0, middle: (m) => phase(m) === 1, endings: (m) => phase(m) === 2, 'after gifts': (m) => gift(m) === 1, 'no gifts': (m) => gift(m) === 0 }
export const mean = (v) => v.reduce((a, b) => a + b, 0) / v.length
const sd = (v) => Math.sqrt(mean(v.map((x) => (x - mean(v)) ** 2)))
export const mid = (v, q) => [...v].sort((a, b) => a - b)[Math.floor(q * (v.length - 1))]
/** Tells ratings from moves, with the tables. */
export function rater(logs) {
  /** The likeliest rating, in steps between the bands. The first and the last band mean "or less" and "or more". */
  const rate = (games, use = () => true) => {
    const at = new Float64Array(BANDS)
    for (const g of games) for (const m of g.moves) if (use(m)) for (let b = 0; b < BANDS; b++) at[b] += logs[b][m]
    let best = 0
    for (let b = 1; b < BANDS; b++) if (at[b] > at[best]) best = b
    if (best === 0 || best === BANDS - 1) return FROM + best * WIDE
    const [l, m, r] = [at[best - 1], at[best], at[best + 1]], bend = l - 2 * m + r
    return FROM + (best + (bend ? 0.5 * (l - r) / bend : 0)) * WIDE
  }
  const spread = (games) => { const all = rate(games); return Object.fromEntries(Object.entries(PARTS).map(([k, f]) => [k, rate(games, f) - all])) }
  return { rate, spread }
}

async function* lines(file) { for await (const l of createInterface({ input: createReadStream(file) })) if (l) yield JSON.parse(l) }

const run = process.argv[1]?.endsWith('rate-play.mjs')
const [, , what, first, ...rest] = process.argv
if (!run) { /* Only its parts are wanted. */ } else if (what === 'prepare') {
  const out = createWriteStream(rest[0])
  let n = 0
  for await (const g of lines(first)) {
    const sans = g.sans.split(' '), evals = g.evals.split(' ')
    if (g.plain) continue
    const chances = chancesOf(sans, evals)
    if (!chances) continue
    let s
    try { s = look(sans, chances).map((side) => side.map(pack)) } catch { continue }
    if (!out.write(JSON.stringify({ r: g.r, pace: g.pace, who: g.who, test: g.test, s }) + '\n')) await new Promise((go) => out.once('drain', go))
    if (++n % 20000 === 0) console.log(n)
  }
  console.log(`${n} games`)
  out.end()
} else {
  const pace = named('pace', 'rapid')
  const tally = () => new Float64Array(CELLS * KINDS)
  const seen = Array.from({ length: BANDS }, tally), players = new Map(), used = new Map(), EACH = 5
  let games = 0
  for await (const g of lines(first)) {
    if (g.pace !== pace) continue
    if (!g.test.includes(true)) games++
    g.s.forEach((moves, i) => {
      if (moves.length < MIN) return
      if (g.test[i]) (players.get(g.who[i]) ?? players.set(g.who[i], []).get(g.who[i])).push({ rating: g.r[i], moves })
      // At most five games of one player, so that busy players do not decide what is usual.
      else if (!g.test.includes(true)) { const who = g.who[i], n = used.get(who) ?? 0; if (n >= EACH) return; used.set(who, n + 1); const b = Math.round((g.r[i] - FROM) / WIDE); if (b >= 0 && b < BANDS) for (const m of moves) seen[b][m]++ }
    })
  }
  const curves = smooth(seen)
  const { rate, spread } = rater(expand(curves))
  const line = (pts) => { const x = mean(pts.map((p) => p[0])), y = mean(pts.map((p) => p[1])), s = pts.reduce((a, p) => a + (p[0] - x) * (p[1] - y), 0) / pts.reduce((a, p) => a + (p[0] - x) ** 2, 0); return (v) => y + s * (v - x) }
  console.log(pace, seen.map((s, b) => `${FROM + b * WIDE}: ${Math.round(s.reduce((a, v) => a + v, 0) / 1000)}k moves`).join(', '))
  if (what === 'fit') {
    const FILE = 'src/shared/human-play.json', saved = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : {}
    const check = [5, 10, 20].map((n) => { const own = [...players.values()].filter((l) => l.length >= n).map((l) => ({ rating: mean(l.slice(0, n).map((x) => x.rating)), guess: rate(l.slice(0, n)) })), off = own.map((p) => p.guess - p.rating); return { games: n, players: own.length, lean: Math.round(mean(off)), typical: Math.round(mid(off.map(Math.abs), 0.5)), most: Math.round(mid(off.map(Math.abs), 0.9)) } })
    saved[pace] = { games, moves: seen.map((s) => Math.round(s.reduce((a, v) => a + v, 0))), check, curves }
    writeFileSync(FILE, JSON.stringify(saved, (k, v) => v).replaceAll('],[', '],\n[') + '\n')
    console.log(check)
  } else if (what === 'test') {
    for (const n of [1, 5, 10, 20, 40]) {
      const own = [...players.values()].filter((l) => l.length >= n).map((l) => { const g = l.slice(0, n); return { rating: mean(g.map((x) => x.rating)), guess: rate(g), parts: spread(g) } })
      if (own.length < 20) { console.log(`${n} games: only ${own.length} players`); continue }
      const fix = line(own.map((p) => [p.guess, p.rating])), off = own.map((p) => fix(p.guess) - p.rating)
      console.log(`\n${n} games each, ${own.length} players: raw ${mean(own.map((p) => p.guess - p.rating)).toFixed(0)} on average; spread ${sd(own.map((p) => p.guess - p.rating)).toFixed(0)}; corrected: typical ${mid(off.map(Math.abs), 0.5).toFixed(0)}, 90% within ${mid(off.map(Math.abs), 0.9).toFixed(0)}, spread ${sd(off).toFixed(0)} (ratings themselves ${sd(own.map((p) => p.rating)).toFixed(0)})`)
      for (let b = 400; b < 2800; b += 400) { const l = own.map((p, i) => [p.rating, off[i]]).filter((p) => p[0] >= b && p[0] < b + 400).map((p) => p[1]); if (l.length >= 10) console.log(`  ${b} to ${b + 399}`.padEnd(16), `${l.length} players, lean ${mean(l).toFixed(0)}, spread ${sd(l).toFixed(0)}`) }
      if (own.length >= 200) {
        // Whether weighing the parts against each other helps: worked out on half of the players, tried on the other half.
        const x = own.map((p) => [1, p.guess, p.guess ** 2 / 2000, ...Object.keys(PARTS).slice(0, 4).map((k) => p.parts[k])]), half = x.map((_, i) => i % 2 === 0)
        const w = solve(x.filter((_, i) => half[i]), own.filter((_, i) => half[i]).map((p) => p.rating)), rest = own.map((p, i) => [half[i], x[i].reduce((a, v, j) => a + v * w[j], 0) - p.rating, off[i]]).filter((p) => !p[0])
        console.log(`  weighing the parts: spread ${sd(rest.map((p) => p[1])).toFixed(0)} against ${sd(rest.map((p) => p[2])).toFixed(0)}`)
      }
      console.log('  parts against the whole (spread):', Object.keys(PARTS).map((k) => `${k} ${sd(own.map((p) => p.parts[k])).toFixed(0)}`).join(', '))
    }
  } else if (what === 'places') {
    const all = JSON.parse(readFileSync(rest[0], 'utf8')).filter((d) => d.pace === pace || named('pace', '') === ''), by = new Map()
    const add = (id, d, uci) => { const sign = d.moves.length % 2 ? -1 : 1, lost = Math.max(0, sign * (winChance(d.before) - winChance(d.after[uci]))); (by.get(id) ?? by.set(id, []).get(id)).push({ rating: d.rating, lost, theirs: d.lost, same: uci === d.played, best: uci === d.before.best, moves: [pack({ cell: d.cell, lost: uci === d.before.best ? 0 : lost })] }) }
    for (const d of all) { add(`people ${Math.floor((d.rating - 300) / 400) * 400 + 300}`, d, d.played); for (const [id, uci] of Object.entries(d.chosen)) add(id.split(' ')[0], d, uci) }
    console.log(`${all.length} positions`)
    for (const [id, list] of [...by].sort((a, b) => a[0].startsWith('people') - b[0].startsWith('people') || mean(b[1].map((x) => x.lost)) - mean(a[1].map((x) => x.lost)))) {
      if (list.length < 30) continue
      const again = Array.from({ length: 200 }, () => rate(list.map(() => list[Math.floor(Math.random() * list.length)]))), p = spread(list), whole = rate(list)
      console.log(id.padEnd(16), String(list.length).padStart(5), `${Math.round(whole)}`.padStart(5), `(${Math.round(mid(again, 0.025))} to ${Math.round(mid(again, 0.975))})`.padEnd(15), id.startsWith('people') ? `really ${Math.round(mean(list.map((x) => x.rating)))}, by Lichess's scores ${Math.round(rate(list.map((x) => ({ moves: [pack({ cell: Math.floor(x.moves[0] / KINDS), lost: x.theirs })] }))))}` : '', `loss ${mean(list.map((x) => x.lost)).toFixed(1)}, engine's choice ${(100 * mean(list.map((x) => +x.best))).toFixed(0)}%, 20 or more ${(100 * mean(list.map((x) => +(x.lost >= 20)))).toFixed(1)}%, as played ${(100 * mean(list.map((x) => +x.same))).toFixed(0)}% |`, Object.entries(p).map(([k, v]) => `${k} ${Math.round(whole + v)}`).join(', '))
    }
  } else {
    const bots = new Map()
    for (const f of rest.filter((x) => x.endsWith('.json'))) for (const g of JSON.parse(readFileSync(f, 'utf8'))) look(g.moves.map((m) => ({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] })), g.evals.map((e) => winChance(e))).forEach((moves, i) => { const id = i ? g.black : g.white; if (moves.length >= MIN) (bots.get(id) ?? bots.set(id, { label: g.ratings[i], list: [] }).get(id)).list.push({ moves: moves.map(pack) }) })
    for (const [id, { label, list }] of [...bots].sort((a, b) => a[1].label - b[1].label)) {
      const again = Array.from({ length: 200 }, () => rate(list.map(() => list[Math.floor(Math.random() * list.length)]))), p = spread(list), all = rate(list)
      console.log(id.padEnd(16), `label ${label}`.padEnd(11), `games ${list.length}`.padEnd(10), String(Math.round(all)).padStart(5), `(${Math.round(mid(again, 0.05))} to ${Math.round(mid(again, 0.95))})`, Object.entries(p).map(([k, v]) => `${k} ${Math.round(all + v)}`).join(', '))
    }
  }
}
