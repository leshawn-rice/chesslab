// Lets bots choose moves in positions from games between people that were not used to fit anything, for `rate-play.mjs places`.
//
//   node scripts/measure-positions.mjs out/lichess-2026-11.jsonl [--positions 3000] [--minutes 120] [--workers 6] [--depth 16] [--file out/places.json]
//
// Takes three positions at most from a game, after the opening and before it is decided, as many from each 200 rating points. Everybody
// answers the same positions, so easy or hard ones make no difference. Runs at low priority. Adds to the file, and asks only bots that are
// new or whose settings changed.
import { createHash } from 'node:crypto'
import { createReadStream, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { build } from 'esbuild'
import { Chess } from 'chess.js'
import { startCrew } from './crew.mjs'
import { chancesOf, look } from './rate-play.mjs'

const arg = (n, or) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? or : process.argv[i + 1] }
const want = Number(arg('positions', 3000)), until = Date.now() + Number(arg('minutes', 120)) * 60000, FILE = arg('file', 'out/places.json'), LOOK = `go depth ${arg('depth', 16)}`
await build({ entryPoints: ['scripts/measure-player.ts'], outfile: 'out/measure-player.mjs', bundle: true, platform: 'node', format: 'esm', packages: 'external', alias: { '@shared': './src/shared' }, logLevel: 'error' })
const { PLAYERS } = await import('../out/measure-player.mjs')
const who = PLAYERS.filter((p) => p.kind !== 'helper' && (p.kind !== 'maia' || p.id.startsWith('maia3-app'))).map((p) => p.key)

const done = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : [], had = new Map(done.map((d) => [d.id, d]))
let answered = 0
const FROM = 500, BANDS = 11, count = Array(BANDS).fill(0), todo = []
for await (const l of createInterface({ input: createReadStream(process.argv[2]) })) {
  if (todo.length >= want) break
  const g = JSON.parse(l), band = Math.round(((g.r[0] + g.r[1]) / 2 - FROM) / 200)
  if (g.plain || g.pace === 'classical' || !g.test.includes(true) || Math.abs(g.r[0] - g.r[1]) > 200 || !(count[band] < want / BANDS)) continue
  const sans = g.sans.split(' '), chances = chancesOf(sans, g.evals.split(' '))
  if (!chances) continue
  const kept = look(sans, chances).flatMap((side, i) => side.map((m) => ({ ...m, side: i }))).sort((a, b) => a.ply - b.ply)
  const c = new Chess(), moves = sans.map((s) => c.move(s).lan), third = Math.floor(kept.length / 3)
  // One from each third of the game, always the same ones, so that a second run goes on where the first stopped.
  if (third) for (const i of [0, 1, 2]) { const m = kept[third * i + (g.who[0] % third)]; count[band]++; todo.push({ id: `${g.who.join('-')}-${moves.length}-${m.ply}`, rating: g.r[m.side], pace: g.pace, cell: m.cell, lost: m.lost, moves: moves.slice(0, m.ply), played: moves[m.ply] }) }
}
console.log(`${todo.length} positions`, count.join(' '), `${had.size} answered before`)
const left = todo.filter((t) => who.some((k) => !(k in (had.get(t.id)?.chosen ?? {})))).sort((a, b) => (a.id < b.id ? -1 : 1)), began = Date.now()
const crew = await startCrew(Number(arg('workers', 6)))
await Promise.all(crew.map((child) => new Promise((end) => {
  let now
  const next = () => { now = Date.now() < until && left.pop(); if (now) child.send({ positions: true, moves: now.moves, played: now.played, who: who.filter((k) => !(k in (had.get(now.id)?.chosen ?? {}))), look: LOOK, before: had.get(now.id)?.before, after: had.get(now.id)?.after, seed: createHash('sha256').update(now.id).digest().readUInt32BE() }); else { child.kill(); end() } }
  child.on('message', (m) => {
    if (m.error) console.error(m.error)
    else { const old = had.get(now.id); if (old) { Object.assign(old.chosen, m.chosen); Object.assign(old.ms, m.ms); Object.assign(old.after, m.after) } else { const { slower, ...rest } = m; done.push({ ...now, ...rest }) } answered++; if (answered % 50 === 0) { writeFileSync(FILE, JSON.stringify(done)); console.log(answered, `${((Date.now() - began) / 60000).toFixed(1)} min, ${m.slower.toFixed(1)} times slower`) } }
    next()
  })
  next()
})))
writeFileSync(FILE, JSON.stringify(done))
console.log(`Done: ${done.length}`)
