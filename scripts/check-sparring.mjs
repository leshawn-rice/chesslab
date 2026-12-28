// Checks whether a sparring opponent's habit really brings a problem up more often than the usual bot for the level does.
//
//   node scripts/check-sparring.mjs [--minutes 30] [--games 60] [--workers 5] [--file out/sparring.json] [--only queen,knights] [--report]
//
// A stand-in without habits plays each bot that sparring could choose, and the usual bot, at several levels. The mistakes of the
// stand-in are then counted the way the app counts a person's. Adds to the file, so it can be stopped and started again.
// With --report it only counts. Runs at low priority.
import { fork } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
process.chdir(root)
const arg = (name, or) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? or : Number(process.argv[i + 1]) }
const named = process.argv.indexOf('--file'), FILE = named < 0 ? 'out/sparring.json' : process.argv[named + 1]
const EACH = arg('games', 60), until = Date.now() + arg('minutes', 30) * 60000
mkdirSync('out', { recursive: true })
const bundle = (from, to) => build({ entryPoints: [from], outfile: to, bundle: true, platform: 'node', format: 'esm', packages: 'external', alias: { '@shared': join(root, 'src/shared') }, logLevel: 'error' })
await Promise.all([bundle('scripts/measure-player.ts', 'out/measure-player.mjs'), bundle('src/shared/bots.ts', 'out/bots.mjs'), bundle('src/shared/insights.ts', 'out/insights.mjs'), bundle('src/shared/maia.ts', 'out/maia.mjs'), bundle('src/shared/maia3.ts', 'out/maia3.mjs')])
const { BUILT_IN_BOTS, botNear, coachOpponent } = await import('../out/bots.mjs')
const { askFor } = await import('../out/maia.mjs')
const { MAIA3_SEEN } = await import('../out/maia3.mjs')
if (!existsSync('models/maia3-5m.onnx')) throw new Error('This needs models/maia3-5m.onnx, which the app uses.')

const LEVELS = [500, 750, 1000, 1200, 1350, 1500, 1700, 1900, 2100], NEAR = 250
/** Someone who plays at a level and has no habits. */
const player = (id, bot, rating) => ({ key: id, id: bot.kind === 'maia' ? `maia3-${id}` : id, kind: bot.kind === 'maia' ? 'maia' : 'house', start: bot.kind === 'maia' ? askFor(rating, MAIA3_SEEN) : rating, ...(bot.level ? { level: bot.level, openings: bot.openings } : {}) })
const house = BUILT_IN_BOTS.filter((b) => b.kind === 'house')
/** The best bot without a habit above Maia's range: the house bot nearest in strength, with its habit taken away. */
const plain = (rating) => { const c = coachOpponent(rating); if (c.bot.kind !== 'stockfish') return c.bot; const { style: _s, taste: _t, ...level } = botNear(house, rating).bot.level; return { kind: 'house', level } }
const only = process.argv.indexOf('--only') < 0 ? null : process.argv[process.argv.indexOf('--only') + 1].split(',')
const cells = LEVELS.flatMap((level) => {
  const usual = botNear(BUILT_IN_BOTS, level)
  const me = player(`me-${level}`, plain(level), level)
  const foes = [{ bot: usual.bot, rating: usual.rating, usual: true }, ...house.filter((b) => b !== usual.bot && Math.abs(b.rating - level) <= NEAR).map((bot) => ({ bot, rating: bot.rating, usual: false }))]
  if (only) foes.splice(1, Infinity, ...foes.slice(1).filter((f) => only.includes(f.bot.level.style)))
  if (foes.length < 2) return []
  return foes.map((f) => ({ level, me, foe: player(`${f.bot.id}-${f.rating}`, f.bot, f.rating), usual: f.usual, bot: f.bot.id, style: f.bot.level?.style ?? '' }))
})
const games = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : []

if (!process.argv.includes('--report')) {
  const count = new Map(cells.map((c) => [`${c.level} ${c.bot}`, games.filter((g) => g.level === c.level && g.bot === c.bot).length]))
  const players = [...new Map(cells.flatMap((c) => [c.me, c.foe]).map((p) => [p.key, p])).values()]
  await Promise.all(Array.from({ length: arg('workers', 5) }, () => new Promise((done) => {
    const child = fork('out/measure-player.mjs', ['--play'], { env: { ...process.env, BOTS: JSON.stringify(players) } })
    let now
    const next = () => {
      const c = cells.map((c) => ({ c, n: count.get(`${c.level} ${c.bot}`) })).sort((a, b) => a.n - b.n)[0]
      if (c.n >= EACH || Date.now() > until) { child.kill(); return done() }
      count.set(`${c.c.level} ${c.c.bot}`, c.n + 1)
      now = { ...c.c, color: c.n % 2 ? 'b' : 'w' }
      child.send({ white: (c.n % 2 ? now.foe : now.me).key, black: (c.n % 2 ? now.me : now.foe).key, review: true, plies: 120, look: 'go depth 11 movetime 1500' })
    }
    child.on('message', (m) => {
      if (m.error) console.error(m.error)
      else {
        games.push({ level: now.level, bot: now.bot, usual: now.usual, style: now.style, color: now.color, score: now.color === 'w' ? m.score : 1 - m.score, moves: m.moves, evals: m.evals })
        writeFileSync(FILE, JSON.stringify(games))
        if (games.length % 50 === 0) console.log(`${games.length} games, ${new Date().toLocaleTimeString('en-US')}`)
      }
      next()
    })
    next()
  })))
}
console.log(`${games.length} games, ${cells.length} pairings`)

const { studyGame } = await import('../out/insights.mjs')
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
/** For each game: how often a problem came up. For things to find, that is how often they were there, found or not. */
const seen = games.map((g) => {
  const f = studyGame({ startFen: START, moves: g.moves, evals: g.evals }, g.color), n = {}
  const add = (k) => { n[k] = (n[k] ?? 0) + 1 }
  for (const s of f.slips) { if (!['tactics', 'mates'].includes(s.area)) add(`area:${s.area}`); for (const d of s.details) if (!d.startsWith('missed:')) add(`detail:${d}`) }
  for (const c of f.chances) { add(`detail:missed:${c.motif}`); add(['backRank', 'smothered'].includes(c.motif) ? 'area:mates' : 'area:tactics') }
  if (f.lossByPhase.endgame.moves >= 5) add('reached an endgame')
  return { level: g.level, bot: g.bot, usual: g.usual, style: g.style, moves: Object.values(f.lossByPhase).reduce((a, p) => a + p.moves, 0), n }
})
const kinds = [...new Set(seen.flatMap((s) => Object.keys(s.n)))].sort()
const styles = [...new Set(seen.filter((s) => !s.usual).map((s) => s.style))]
const rate = (list, k) => list.reduce((a, s) => a + (s.n[k] ?? 0), 0) / Math.max(1, k.startsWith('reached') ? list.length : list.reduce((a, s) => a + s.moves, 0))
const draw = (list) => list.map(() => list[Math.floor(Math.random() * list.length)])
/** How many times as often as with the usual bot, over all levels where both were played, each level weighted by its games. */
function ratio(style, k, pick = (l) => l) {
  let a = 0, b = 0
  for (const level of LEVELS) {
    const mine = seen.filter((s) => s.level === level && s.style === style && !s.usual), usual = seen.filter((s) => s.level === level && s.usual)
    if (!mine.length || !usual.length) continue
    a += mine.length * rate(pick(mine), k); b += mine.length * rate(pick(usual), k)
  }
  return b ? a / b : NaN
}
for (const style of styles) {
  const n = seen.filter((s) => s.style === style && !s.usual).length
  console.log(`\n${style} (${n} games)`)
  for (const k of kinds) {
    const total = seen.filter((s) => s.style === style && !s.usual).reduce((t, s) => t + (s.n[k] ?? 0), 0), r = ratio(style, k)
    if (!Number.isFinite(r)) continue
    const many = Array.from({ length: 400 }, () => ratio(style, k, draw)).filter(Number.isFinite).sort((x, y) => x - y)
    const [lo, hi] = [many[Math.floor(many.length * 0.05)], many[Math.floor(many.length * 0.95)]]
    console.log(`  ${k.padEnd(28)} ${String(total).padStart(4)} times  ${r.toFixed(2)}x (${lo.toFixed(2)} to ${hi.toFixed(2)})${lo > 1 ? '  MORE' : hi < 1 ? '  less' : ''}`)
  }
}
