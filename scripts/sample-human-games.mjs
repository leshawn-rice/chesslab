// Takes a sample of rated games that carry Stockfish scores from a monthly file of Lichess (CC0, https://database.lichess.org).
//
//   node scripts/sample-human-games.mjs 2026-11 [--gigabytes 4] [--games 6000] [--out out/lichess-2026-11.jsonl]
//
// Reads only the start of the file and keeps nothing but the sample: up to --games for each 200 rating points, spread over blitz, rapid and
// classical. All games of one player in eight are kept as well, for testing how well a rating is worked out from many games of one player.
// Up to --plain games for each 200 points come from those without scores, to see whether people ask for scores of unusual games.
// Names are replaced by numbers that cannot be turned back. Runs at low priority.
import { spawn } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { createWriteStream, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { constants, setPriority } from 'node:os'
import { createInterface } from 'node:readline'
import { createZstdDecompress } from 'node:zlib'

setPriority(constants.priority.PRIORITY_BELOW_NORMAL)
const arg = (n, or) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? or : process.argv[i + 1] }
const month = process.argv[2], limit = Number(arg('gigabytes', 4)) * 1e9, most = Number(arg('games', 6000))
if (!/^\d{4}-\d\d$/.test(month ?? '')) throw new Error('Name a month, such as 2026-11.')
const SHARE = { blitz: 0.4, rapid: 0.4, classical: 0.2 }, LOW = 400, HIGH = 2800, EACH = 60, PLAIN = Number(arg('plain', 0))
// The same for every month, so that a player for testing never helps to fit. It stays in out/, which git ignores.
const SALT = 'out/salt'
if (!existsSync(SALT)) writeFileSync(SALT, randomBytes(16))
const salt = readFileSync(SALT)
const code = (name) => createHash('sha256').update(salt).update(name.toLowerCase()).digest().readUIntBE(0, 6)

const curl = spawn('curl', ['-sSfL', `https://database.lichess.org/standard/lichess_db_standard_rated_${month}.pgn.zst`], { stdio: ['ignore', 'pipe', 'inherit'] })
let bytes = 0, over = false
curl.stdout.on('data', (d) => { bytes += d.length })
const out = createWriteStream(arg('out', `out/lichess-${month}.jsonl`))
const text = curl.stdout.pipe(createZstdDecompress())
text.on('error', (e) => { if (!over) throw e })
const count = new Map(), players = new Map()
let read = 0, scored = 0, kept = 0, h = {}
const table = () => { console.log(`${(bytes / 1e9).toFixed(1)} GB, ${read} games, ${scored} with scores, ${kept} kept`); for (let b = LOW; b < HIGH; b += 200) console.log(String(b).padStart(6), ...Object.keys(SHARE).map((t) => `${t} ${count.get(`${b} ${t}`) ?? 0}`.padEnd(16))) }
const timer = setInterval(table, 120000)
for await (const l of createInterface({ input: text })) {
  if (l.startsWith('[')) { const m = /^\[(\w+) "(.*)"\]/.exec(l); if (m) { if (m[1] === 'Event') h = {}; h[m[1]] = m[2] } continue }
  if (!l.startsWith('1. ')) continue
  if (++read % 1000 === 0 && bytes > limit) break
  const plain = !l.includes('[%eval ')
  if (!plain) scored++; else if (read % 10) continue
  const pace = /\b(blitz|rapid|classical)\b/i.exec(h.Event)?.[1].toLowerCase(), r = [Number(h.WhiteElo), Number(h.BlackElo)]
  if (!pace || !r[0] || !r[1] || h.WhiteTitle === 'BOT' || h.BlackTitle === 'BOT' || !['Normal', 'Time forfeit'].includes(h.Termination)) continue
  const who = [code(h.White), code(h.Black)], test = who.map((w) => w % 8 === 0)
  const band = Math.floor((r[0] + r[1]) / 400) * 200, cell = `${band} ${pace}`
  if (plain) {
    if (Math.abs(r[0] - r[1]) > 200 || pace === 'classical' || (count.get(`${cell} plain`) ?? 0) >= PLAIN / 2) continue
    count.set(`${cell} plain`, (count.get(`${cell} plain`) ?? 0) + 1)
  } else if (test[0] || test[1]) {
    if (!who.some((w, i) => test[i] && (players.get(w) ?? 0) < EACH)) continue
    who.forEach((w, i) => { if (test[i]) players.set(w, (players.get(w) ?? 0) + 1) })
  } else {
    if (Math.abs(r[0] - r[1]) > 200 || band < LOW || band >= HIGH || (count.get(cell) ?? 0) >= most * SHARE[pace]) continue
    count.set(cell, (count.get(cell) ?? 0) + 1)
  }
  const sans = [], evals = []
  for (const m of l.matchAll(/\d+\.+ ([^\s{]+) (?:\{([^}]*)\})?/g)) { sans.push(m[1].replace(/[?!]+$/, '')); evals.push(/\[%eval ([^\],]+)/.exec(m[2] ?? '')?.[1] ?? null) }
  if (sans.length < 20 || (!plain && evals.slice(0, -1).includes(null))) continue
  kept++
  if (!out.write(JSON.stringify({ r, pace, clock: h.TimeControl, result: h.Result, end: h.Termination, who, test, ...(plain ? { plain } : {}), sans: sans.join(' '), evals: evals.join(' ') }) + '\n')) await new Promise((go) => out.once('drain', go))
}
over = true; clearInterval(timer); curl.kill(); table()
const many = [...players.values()]
console.log(`Players for testing: ${many.length}, with 20 games or more: ${many.filter((n) => n >= 20).length}`)
out.end(() => process.exit(0))
