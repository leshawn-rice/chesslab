// Measures the names in src/shared/motifs.ts against the tags of the Lichess puzzle database (CC0, https://database.lichess.org).
//
//   node scripts/check-motifs.mjs <puzzles.csv, unpacked> [--from 0] [--count 20000] [--plies 99] [--show fork]
//
// The tags are made by a program too, so a disagreement is not always a mistake here.
import { createReadStream } from 'node:fs'
import { createInterface } from 'node:readline'
import { Chess } from 'chess.js'
import { build } from 'esbuild'

const arg = (n, or) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? or : process.argv[i + 1] }
const from = Number(arg('from', 0)), count = Number(arg('count', 20000)), plies = Number(arg('plies', 99)), show = arg('show', '')
await build({ entryPoints: ['src/shared/motifs.ts'], outfile: 'out/motifs.mjs', bundle: true, platform: 'node', format: 'esm', packages: 'external', logLevel: 'error' })
const { MOTIFS, motifsOf } = await import('../out/motifs.mjs')
const ALSO = { discovered: ['discoveredAttack', 'discoveredCheck', 'doubleCheck'] }
const tally = Object.fromEntries(Object.keys(MOTIFS).map((m) => [m, { both: 0, only: 0, missed: 0 }]))
let i = -1, n = 0
for await (const l of createInterface({ input: createReadStream(process.argv[2]) })) {
  if (++i <= from) continue
  if (n >= count) break
  const [id, fen, moves, rating, , , , themes] = l.split(',')
  if (!themes) continue
  n++
  const all = moves.split(' '), tags = themes.split(' ')
  const c = new Chess(fen)
  const m = c.move(all[0])
  const got = motifsOf(c.fen(), all.slice(1, 1 + plies), { to: m.to, captured: !!m.captured })
  for (const [k, t] of Object.entries(tally)) {
    const real = (ALSO[k] ?? [MOTIFS[k].theme]).some((x) => tags.includes(x)), here = got.includes(k)
    if (real && here) t.both++; else if (here) t.only++; else if (real) t.missed++
    if (show && k === show.replace('-', '') && (show.startsWith('-') ? real && !here : here && !real) && (show.startsWith('-') ? t.missed : t.only) <= 12) console.log(id, rating, c.fen(), all.slice(1).join(' '), themes)
  }
}
console.log(`${n} puzzles`)
for (const [k, t] of Object.entries(tally)) console.log(k.padEnd(12), 'right when named', `${((100 * t.both) / (t.both + t.only || 1)).toFixed(1)}%`.padStart(6), `of ${t.both + t.only}`.padEnd(9), ' found', `${((100 * t.both) / (t.both + t.missed || 1)).toFixed(1)}%`.padStart(6), `of ${t.both + t.missed}`)
