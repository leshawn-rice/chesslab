// Measures ChessLab's bots by letting them play each other and Stockfish at limited strengths.
//
//   node scripts/measure-bots.mjs [--games 200] [--minutes 60] [--workers 6] [--only pip,greta] [--maia] [--fresh] [--file out/bot-games.json]
//
// Stockfish's own ratings are the fixed points; everything else is fitted to the results. The games
// are kept in out/bot-games.json, so a later run adds to them. A bot whose settings changed starts over.
// Runs at low priority on at most half the cores. Ctrl+C, or a file named out/stop-measuring, ends it cleanly.
import { fork } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { build } from 'esbuild'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
process.chdir(root)
const arg = (name, or) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? or : process.argv[i + 1] }
const target = Number(arg('games', 200))
const until = Date.now() + Number(arg('minutes', 60)) * 60000
const workers = Math.max(1, Math.min(Math.floor(availableParallelism() / 2), Number(arg('workers', 6))))
const only = arg('only', '')?.split(',').filter(Boolean)
const FILE = arg('file', 'out/bot-games.json'), STOP = 'out/stop-measuring'

mkdirSync('out', { recursive: true })
rmSync(STOP, { force: true })
const bundle = (entry, outfile) => build({ entryPoints: [entry], outfile, bundle: true, platform: 'node', format: 'esm', packages: 'external', alias: { '@shared': join(root, 'src/shared') }, logLevel: 'error' })
await bundle('scripts/measure-player.ts', 'out/measure-player.mjs')
const { PLAYERS } = await import('../out/measure-player.mjs')
const players = PLAYERS.filter((p) => p.kind !== 'maia' || process.argv.includes('--maia'))
const by = new Map(players.map((p) => [p.key, p]))

/** Results as [white, black, score for White]. Keys hold the settings, so old settings never mix with new ones. */
let games = existsSync(FILE) && !process.argv.includes('--fresh') ? JSON.parse(readFileSync(FILE, 'utf8')) : []

/** Ratings that explain the results best, with Stockfish's fixed. One imaginary draw against a 1000 player keeps perfect scores finite. */
function fit(results) {
  const r = new Map(players.map((p) => [p.key, p.start]))
  const known = results.filter(([a, b]) => by.has(a) && by.has(b))
  const seen = new Map(players.map((p) => [p.key, []]))
  for (const [a, b, s] of known) { seen.get(a).push([b, s]); seen.get(b).push([a, 1 - s]) }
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
const played = (key) => games.reduce((n, [a, b]) => n + (a === key || b === key), 0)
/** The pairings still wanted: each bot against those nearest to it, White and Black in turn. */
function nextPairs() {
  const r = fit(games)
  const pairs = []
  for (const p of players) {
    if (p.anchor || (only.length && !only.includes(p.id)) || played(p.key) >= target) continue
    const near = players.filter((q) => q !== p).sort((a, b) => Math.abs(r.get(a.key) - r.get(p.key)) - Math.abs(r.get(b.key) - r.get(p.key))).slice(0, 5)
    for (const q of near) pairs.push([p.key, q.key], [q.key, p.key])
  }
  return pairs
}

let queue = nextPairs()
let ending = false
const crew = []
const save = () => writeFileSync(FILE, JSON.stringify(games))
function finish() {
  if (ending) return
  ending = true
  save()
  for (const w of crew) w.kill()
  report()
}
function report() {
  const r = fit(games)
  const mine = games.filter(([a, b]) => by.has(a) && by.has(b))
  const tries = Array.from({ length: 100 }, () => fit(mine.map(() => mine[Math.floor(Math.random() * mine.length)])))
  console.log(`\n${mine.length} games\nbot                 rating  +/-  games  now shown`)
  for (const p of [...players].sort((a, b) => r.get(a.key) - r.get(b.key))) {
    const all = tries.map((t) => t.get(p.key)).sort((a, b) => a - b)
    console.log(`${p.id.padEnd(18)} ${String(Math.round(r.get(p.key))).padStart(7)} ${p.anchor ? 'fixed' : String(Math.round((all[97] - all[2]) / 2)).padStart(4)} ${String(played(p.key)).padStart(6)}  ${p.start}`)
  }
}
process.on('SIGINT', finish)
const watch = setInterval(() => { if (existsSync(STOP) || Date.now() > until) { clearInterval(watch); finish() } }, 1000)
function give(w) {
  if (ending) return
  if (!queue.length) queue = nextPairs()
  if (!queue.length) { clearInterval(watch); return finish() }
  const [white, black] = queue.shift()
  w.send({ white, black })
}
for (let i = 0; i < workers; i++) {
  const w = fork('out/measure-player.mjs', ['--play'])
  crew.push(w)
  w.on('message', ({ white, black, score, error }) => {
    if (error) { console.error(error); return finish() }
    if (ending) return
    games.push([white, black, score])
    if (games.length % 50 === 0) { save(); console.log(`${games.length} games, ${new Date().toLocaleTimeString()}`) }
    give(w)
  })
  give(w)
}
