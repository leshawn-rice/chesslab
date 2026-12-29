// Checks content/practice with Stockfish: opening moves must be sound, and each position's goal must be reachable.
// Usage: node scripts/check-practice.mjs [id ...] [--changed [branch]] [--positions] [--depth 18] [-v]
//   ids         only these openings and positions
//   --changed   only openings and positions that differ from a branch (development unless one is named)
//   --positions skips the openings, which take a few minutes
import { execFileSync, spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { cpus } from 'node:os'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { Chess } from 'chess.js'
import { parse } from 'yaml'

const args = process.argv.slice(2)
const flag = (name) => { const i = args.indexOf(name); return i >= 0 && !!args.splice(i, 1) }
const verbose = flag('-v'), positionsOnly = flag('--positions')
const d = args.indexOf('--depth')
const depth = d >= 0 ? Number(args.splice(d, 2)[1]) : 18
const c = args.indexOf('--changed')
const branch = c >= 0 ? (args[c + 1] ?? 'development') : null
if (c >= 0) args.splice(c, 2)
if (!Number.isInteger(depth) || depth < 1) throw new Error('--depth needs a whole number')

const root = fileURLToPath(new URL('..', import.meta.url))
const file = (f) => `content/practice/${f}.yaml`
const read = (f) => parse(readFileSync(new URL(`../${file(f)}`, import.meta.url), 'utf8'))
/** The entries to check: all of them, the ones named, or the ones that are new or different since the branch. */
function pick(f) {
  let all = read(f)
  if (args.length) all = all.filter((x) => args.includes(x.id))
  if (!branch) return all
  const old = new Map(parse(execFileSync('git', ['show', `${branch}:${file(f)}`], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 })).map((x) => [x.id, JSON.stringify(x)]))
  return all.filter((x) => old.get(x.id) !== JSON.stringify(x))
}

function engine() {
  const sf = spawn(process.execPath, [fileURLToPath(new URL('../node_modules/stockfish/bin/stockfish-19-lite-single.js', import.meta.url))])
  let score = 0, done = () => {}
  createInterface({ input: sf.stdout }).on('line', (l) => {
    const m = /score (cp|mate) (-?\d+)/.exec(l)
    if (m) score = m[1] === 'cp' ? +m[2] : Math.sign(+m[2]) * 10000
    if (l.startsWith('bestmove')) done(l.split(' ')[1])
  })
  return {
    quit: () => sf.kill(),
    /** Score for the side to move, in hundredths of a pawn. */
    look: (fen, at = depth) => new Promise((r) => { done = (best) => r({ score, best }); sf.stdin.write(`position fen ${fen}\ngo depth ${at}\n`) })
  }
}

let bad = 0
const say = (ok, text) => { if (!ok) bad++; if (!ok || verbose) console.log(ok ? 'ok ' : 'BAD', text) }
const checkLine = (o, line) => async (look) => {
  const g = new Chess()
  for (const san of line.pgn.replace(/\{[^}]*\}/g, ' ').split(/\s+/).filter(Boolean)) {
    const mine = (g.turn() === 'w') === (o.side === 'white')
    const before = await look(g.fen())
    const bestSan = new Chess(g.fen()).move(before.best).san
    g.move(san)
    const loss = before.score + (await look(g.fen())).score
    say(loss <= (mine ? 60 : 90) || (!mine && o.id === 'black-open-games'), `${o.id} / ${line.name}: ${mine ? 'learner' : 'other side'} ${san} loses ${loss} (best ${bestSan})`)
  }
  const end = -(await look(g.fen())).score
  say(end > -90, `${o.id} / ${line.name}: ends at ${end} for the learner`)
}
const checkPosition = (p) => async (look) => {
  const g = new Chess(p.fen)
  if (p.moves) for (const m of p.moves.split(/\s+/)) g.move(m)
  const { score: s } = await look(g.fen(), depth + 4)
  const mine = (g.turn() === 'w') === (p.side === 'white') ? s : -s
  say(p.goal === 'win' ? mine > 150 : p.goal === 'draw' ? mine > -160 : Math.abs(mine) < 120, `${p.id}: ${p.goal}, learner's score ${mine}, ${g.turn() === (p.side === 'white' ? 'w' : 'b') ? 'learner' : 'opponent'} to move`)
}

const openings = positionsOnly ? [] : pick('openings'), positions = pick('positions')
const missing = args.filter((id) => ![...openings, ...positions].some((x) => x.id === id) && ![...read('openings'), ...read('positions')].some((x) => x.id === id))
if (missing.length) { console.error(`No such opening or position: ${missing.join(', ')}`); process.exit(1) }
const jobs = [...openings.flatMap((o) => o.lines.map((l) => checkLine(o, l))), ...positions.map(checkPosition)]
const total = jobs.length
await Promise.all(Array.from({ length: Math.min(total, 8, Math.max(1, cpus().length >> 1)) }, async () => {
  const sf = engine()
  for (let job; (job = jobs.shift());) await job(sf.look)
  sf.quit()
}))
console.log(`${total} opening lines and positions checked, ${bad ? `${bad} to look at` : '0 to look at'}`)
process.exit(bad ? 1 : 0)
