// Reviews games between people the way the app does, to check on real play what is found in it.
//
//   node scripts/review-human-games.mjs <games.pgn from https://database.lichess.org (CC0)> [--games 240] [--minutes 20] [--from 800] [--out out/human-games.json]
//
// Also takes a .jsonl from sample-human-games.mjs. --plain then takes only the games that had no scores yet. --more goes on with a stopped run.
// Writes the games without names. Runs at low priority on at most half the cores.
import { fork } from 'node:child_process'
import { createReadStream, existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { availableParallelism, constants, setPriority } from 'node:os'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { Chess } from 'chess.js'
import { build } from 'esbuild'

if (process.argv[2] === '--work') {
  setPriority(constants.priority.PRIORITY_LOW)
  const { UciEngine } = await import('../out/uci.mjs')
  const engine = new UciEngine({ command: process.execPath, args: ['node_modules/stockfish/bin/stockfish-19-lite-single.js'], cwd: process.cwd() })
  process.on('exit', () => engine.stop())
  process.on('disconnect', () => process.exit())
  process.on('message', async (g) => {
    const c = new Chess(), evals = []
    for (let i = 0; i <= g.moves.length; i++) {
      evals.push(c.isCheckmate() ? { cp: c.turn() === 'b' ? 10000 : -10000, best: null } : c.isGameOver() ? { cp: 0, best: null } : await engine.search(c.fen(), [], 'go depth 14 movetime 4000', {}, 60000, true))
      if (i < g.moves.length) c.move(g.moves[i])
    }
    process.send({ ...g, evals })
  })
} else {
  const arg = (n, or) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? or : Number(process.argv[i + 1]) }
  const want = arg('games', 240), until = Date.now() + arg('minutes', 20) * 60000
  await build({ entryPoints: ['src/main/uci.ts'], outfile: 'out/uci.mjs', bundle: true, platform: 'node', format: 'esm', packages: 'external', alias: { '@shared': './src/shared' }, logLevel: 'error' })
  const low = Math.floor(arg('from', 800) / 200), named = process.argv.indexOf('--out'), OUT = named < 0 ? 'out/human-games.json' : process.argv[named + 1]
  // The same number from each stretch of 200 points.
  const bands = new Map()
  let picked = []
  let h = {}
  if (process.argv[2].endsWith('.jsonl')) for await (const l of createInterface({ input: createReadStream(process.argv[2]) })) {
    const g = JSON.parse(l), band = Math.floor((g.r[0] + g.r[1]) / 400)
    if (!!g.plain !== process.argv.includes('--plain') || g.pace === 'classical' || g.test.includes(true) || band < low || band > 11 || (bands.get(band) ?? 0) >= want / (12 - low)) continue
    const c = new Chess()
    bands.set(band, (bands.get(band) ?? 0) + 1)
    picked.push({ ratings: g.r, pace: g.pace, result: g.result, moves: g.sans.split(' ').map((s) => c.move(s).lan), ...(g.plain ? {} : { lichess: g.evals.split(' ') }) })
  }
  else for await (const l of createInterface({ input: createReadStream(process.argv[2]) })) {
    const m = /^\[(\w+) "(.*)"\]/.exec(l)
    if (m) { if (m[1] === 'Event') h = {}; h[m[1]] = m[2]; continue }
    if (!l.startsWith('1.')) continue
    const [w, b] = [Number(h.WhiteElo), Number(h.BlackElo)], band = Math.floor((w + b) / 400)
    if (!w || !b || Math.abs(w - b) > 200 || band < low || band > 10 || (bands.get(band) ?? 0) >= want / (11 - low) || /bullet/i.test(h.Event) || h.Termination === 'Abandoned') continue
    const c = new Chess()
    try { c.loadPgn(l) } catch { continue }
    const moves = c.history({ verbose: true }).map((x) => x.lan)
    if (moves.length < 30) continue
    bands.set(band, (bands.get(band) ?? 0) + 1)
    picked.push({ ratings: [w, b], result: h.Result, moves })
    if (picked.length >= want) break
  }
  // Games that are already in the file are kept, so a stopped run goes on where it was.
  const done = process.argv.includes('--more') && existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : []
  const had = new Set(done.map((g) => `${g.ratings} ${g.moves.join(' ')}`))
  picked = picked.filter((g) => !had.has(`${g.ratings} ${g.moves.join(' ')}`))
  picked.sort(() => Math.random() - 0.5)
  console.log(`${picked.length} games to do, ${done.length} done`, Object.fromEntries(bands))
  await Promise.all(Array.from({ length: Math.min(6, Math.floor(availableParallelism() / 2)) }, () => new Promise((end) => {
    const child = fork(fileURLToPath(import.meta.url), ['--work'])
    const next = () => { const g = Date.now() < until && picked.pop(); if (g) child.send(g); else { child.kill(); end() } }
    child.on('message', (g) => { done.push(g); writeFileSync(`${OUT}.new`, JSON.stringify(done)); renameSync(`${OUT}.new`, OUT); if (done.length % 40 === 0) console.log(done.length); next() })
    next()
  })))
  console.log(`Done: ${done.length}`)
}
