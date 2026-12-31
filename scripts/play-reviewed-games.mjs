// Plays games between bots of known strength and reviews every move, to calibrate and check the game ratings.
//
//   node scripts/play-reviewed-games.mjs [--games 180] [--minutes 25] [--file out/reviewed-games.json] [--maia]
//
// Adds to out/reviewed-games.json. scripts/compare-bots.mjs and rate-play.mjs read it. Runs at low priority on at most half the cores.
import { fork } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { build } from 'esbuild'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
process.chdir(root)
const arg = (name, or) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? or : Number(process.argv[i + 1]) }
const target = arg('games', 180), until = Date.now() + arg('minutes', 25) * 60000
const named = process.argv.indexOf('--file')
const FILE = named < 0 ? 'out/reviewed-games.json' : process.argv[named + 1], MAIA = process.argv.includes('--maia')
mkdirSync('out', { recursive: true })
await build({ entryPoints: ['scripts/measure-player.ts'], outfile: 'out/measure-player.mjs', bundle: true, platform: 'node', format: 'esm', packages: 'external', alias: { '@shared': join(root, 'src/shared') }, logLevel: 'error' })
const { PLAYERS } = await import('../out/measure-player.mjs')
// Maia needs many threads and its strength is less sure, so it stays out unless asked for. Then every game has a Maia in it.
const players = PLAYERS.filter((p) => MAIA || p.kind !== 'maia')
const games = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : []
const count = new Map(players.map((p) => [p.id, 0]))
for (const g of games) for (const id of [g.white, g.black]) count.set(id, (count.get(id) ?? 0) + 1)

/** The player with the fewest games, against anyone within 500 points. */
function pair() {
  const by = [...players].sort((a, b) => count.get(a.id) - count.get(b.id) || Math.random() - 0.5)
  if (MAIA && by[0].kind !== 'maia') by.unshift(...by.splice(by.findIndex((p) => p.kind === 'maia'), 1))
  const near = by.slice(1).filter((p) => Math.abs(p.start - by[0].start) <= 500)
  const foe = near[Math.floor(Math.random() * Math.min(5, near.length))]
  for (const p of [by[0], foe]) count.set(p.id, count.get(p.id) + 1)
  return Math.random() < 0.5 ? [by[0], foe] : [foe, by[0]]
}
let started = games.length
const rating = new Map(players.map((p) => [p.key, p]))
await Promise.all(Array.from({ length: Math.min(MAIA ? 2 : 6, Math.floor(availableParallelism() / 2)) }, () => new Promise((done) => {
  const child = fork('out/measure-player.mjs', ['--play'])
  const next = () => {
    if (started >= target || Date.now() > until) { child.kill(); return done() }
    started++
    const [w, b] = pair()
    child.send({ white: w.key, black: b.key, review: true })
  }
  child.on('message', (m) => {
    if (m.error) console.error(m.error)
    else {
      const [w, b] = [rating.get(m.white), rating.get(m.black)]
      games.push({ white: w.id, black: b.id, ratings: [w.start, b.start], score: m.score, moves: m.moves, evals: m.evals })
      writeFileSync(FILE, JSON.stringify(games))
      if (games.length % 20 === 0) console.log(`${games.length} games, ${new Date().toLocaleTimeString('en-US')}`)
    }
    next()
  })
  next()
})))
console.log(`Done: ${games.length} games`)
