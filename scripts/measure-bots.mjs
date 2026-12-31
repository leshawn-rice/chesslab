// Measures ChessLab's bots by letting them play each other and Stockfish at limited strengths.
//
//   node scripts/measure-bots.mjs [--games 200] [--minutes 60] [--workers 6] [--only pip,greta] [--maia] [--gauntlet] [--fresh] [--file out/bot-games.json]
//     [--within 20] [--weak 40] [--total 11000] [--openings out/lichess-2026-11.jsonl]
//
// --within goes on until every rating is known to that many points, 95% sure, and --weak sets another number for bots below 900. It counts
// how sure the players in between are too, and brings in a helper that fills the gap between Pip and Greta. --games does not matter then. --total stops at that many saved games. --openings starts the games
// from the first moves of games between people. Each opening is played twice, with colors swapped.
//
// --gauntlet measures the opponents in the gauntlet against the other bots and Stockfish, and only those unless --only says otherwise. They never
// play each other: what one does badly can be just what another one steers for, and people do not meet them that way. It cannot be used with --within.
//
// Stockfish's own ratings are the fixed points; everything else is fitted to the results. The games
// are kept in out/bot-games.json, so a later run adds to them. A bot whose settings changed starts over.
// Runs at low priority and leaves at least four threads free. Ctrl+C, or a file named out/stop-measuring, ends it cleanly.
import { createReadStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { bundle } from './bundle.mjs'
import { Chess } from 'chess.js'
import { startCrew } from './crew.mjs'
import { fit, Network, ranges } from './elo.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
process.chdir(root)
const arg = (name, or) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? or : process.argv[i + 1] }
const target = Number(arg('games', 200))
const until = Date.now() + Number(arg('minutes', 60)) * 60000
const workers = Math.max(1, Math.min(availableParallelism() - 4, Number(arg('workers', 6))))
const only = arg('only', '')?.split(',').filter(Boolean)
const GAUNTLET = process.argv.includes('--gauntlet')
const FILE = arg('file', 'out/bot-games.json'), STOP = 'out/stop-measuring', WITHIN = Number(arg('within', 0)), WEAK = Number(arg('weak', arg('within', 0))), WEAK_BELOW = 900, OPENINGS = arg('openings', ''), TOTAL = Number(arg('total', Infinity))

mkdirSync('out', { recursive: true })
rmSync(STOP, { force: true })
await bundle('scripts/measure-player.ts', 'out/measure-player.mjs')
const { PLAYERS } = await import('../out/measure-player.mjs')
const players = PLAYERS.filter((p) => (p.kind !== 'helper' || WITHIN) && (p.kind !== 'maia' || (process.argv.includes('--maia') && p.id.startsWith('maia3-app'))) && (p.kind !== 'human' || GAUNTLET))
const by = new Map(players.map((p) => [p.key, p]))

/** The first four moves of each side, from games in which nobody stood much better by then. */
const openings = new Map()
if (OPENINGS) for await (const l of createInterface({ input: createReadStream(OPENINGS) })) {
  const g = JSON.parse(l)
  if (g.plain || Math.max(...g.evals.split(' ').slice(0, 8).map((e) => Math.abs(parseFloat(e) || (e[0] === '#' ? 99 : 0)))) > 0.8) continue
  const c = new Chess(), moves = g.sans.split(' ').slice(0, 8).map((s) => c.move(s).lan)
  openings.set(c.fen(), moves)
  if (openings.size >= 20000) break
}
const lines = [...openings.values()]
if (lines.length) console.log(`${lines.length} openings`)

/** Results as [white, black, score for White, opening, seed]. Keys hold the settings, so old settings never mix with new ones. */
let games = existsSync(FILE) && !process.argv.includes('--fresh') ? JSON.parse(readFileSync(FILE, 'utf8')) : []

/** Games that count: both players still have these settings, and they are not both from the gauntlet. */
const apart = (x, y) => x && y && !(x.kind === 'human' && y.kind === 'human')
const valid = () => games.filter(([a, b]) => apart(by.get(a), by.get(b)))
if (GAUNTLET && WITHIN) throw new Error('--gauntlet and --within do not work together.')
/** How long a game of each pair takes, from the games so far. Until one is over, longer for stronger players. */
const spent = new Map(), couple = (a, b) => [a, b].sort().join('|')
const seconds = (x, y) => { const s = spent.get(couple(x.key, y.key)); return s ? s[0] / s[1] : Math.max(0.5, (x.start + y.start) / 400) }
/** With --within, the games that help most for the time they take, through all the players in between. Otherwise each bot against those nearest to it. */
function nextPairs() {
  const good = valid(), r = fit(players, good), played = new Map()
  for (const [a, b] of good) for (const k of [a, b]) played.set(k, (played.get(k) ?? 0) + 1)
  const wanted = players.filter((p) => !p.anchor && p.kind !== 'helper' && (only.length ? only.includes(p.id) : !GAUNTLET || p.kind === 'human')), pairs = []
  const add = (p, q) => { const moves = lines[Math.floor(Math.random() * lines.length)]; pairs.push([p.key, q.key, moves], [q.key, p.key, moves]) }
  if (WITHIN) {
    const net = new Network(players, r, games), goal = new Map(wanted.map((p) => [p.key, p.start < WEAK_BELOW ? WEAK : WITHIN]))
    for (let i = 0; i < Math.max(40, games.length / 200); i++) { const b = net.best(goal, seconds); if (!b) break; net.add(...b, 2); add(...b) }
    return pairs
  }
  for (const p of wanted) {
    if ((played.get(p.key) ?? 0) >= target) continue
    const near = players.filter((q) => q !== p && apart(p, q)).sort((a, b) => Math.abs(r.get(a.key) - r.get(p.key)) - Math.abs(r.get(b.key) - r.get(p.key))).slice(0, 5)
    for (const q of near) add(p, q)
  }
  return pairs
}

let queue = nextPairs()
let ending = false, lost = 0, told = Date.now()
const crew = await startCrew(workers)
// Written beside the old file first, so that a run cut short while saving loses nothing.
const save = () => { writeFileSync(`${FILE}.new`, JSON.stringify(games)); renameSync(`${FILE}.new`, FILE) }
function finish() {
  if (ending) return
  ending = true
  save()
  for (const w of crew) w.kill()
  report()
  if (WITHIN) console.log([...spent].map(([k, [s, n]]) => `${k.split('|').map((x) => x.split(' ')[0]).join(' - ')}: ${(s / n).toFixed(1)} s a game, ${n} games`).join('\n'))
}
function report() {
  const mine = valid(), r = fit(players, mine), wide = ranges(players, mine)
  console.log(`\n${mine.length} games\nbot                 rating  +/-  games  now shown`)
  for (const p of [...players].sort((a, b) => r.get(a.key) - r.get(b.key))) {
    console.log(`${p.id.padEnd(18)} ${String(Math.round(r.get(p.key))).padStart(7)} ${p.anchor ? 'fixed' : String(Math.round(wide.get(p.key))).padStart(4)} ${String(mine.filter(([a, b]) => a === p.key || b === p.key).length).padStart(6)}  ${p.start}`)
  }
}
process.on('SIGINT', finish)
const watch = setInterval(() => { if (existsSync(STOP) || Date.now() > until) { clearInterval(watch); finish() } }, 1000)
function give(w) {
  if (ending) return
  if (!queue.length) queue = nextPairs()
  if (!queue.length) { clearInterval(watch); return finish() }
  const [white, black, opening] = queue.shift()
  w.send({ white, black, opening })
}
for (const w of crew) {
  w.on('message', ({ white, black, score, opening, seed, slower, took, error }) => {
    if (ending) return
    // One lost game must not end hours of measuring, but something is wrong when it keeps happening.
    if (error) { console.error(error); return ++lost > 20 + games.length / 500 ? finish() : give(w) }
    const s = spent.get(couple(white, black)) ?? [0, 0]
    spent.set(couple(white, black), [s[0] + took, s[1] + 1])
    games.push([white, black, score, ...(opening ? [opening.join(' '), seed] : [])])
    if (Date.now() - told > 60000) { told = Date.now(); save(); console.log(`${games.length} games, ${new Date().toLocaleTimeString()}, ${slower.toFixed(1)} times slower`) }
    if (games.length >= TOTAL) { clearInterval(watch); return finish() }
    give(w)
  })
  give(w)
}
