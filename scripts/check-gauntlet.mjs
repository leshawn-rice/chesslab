// Checks whether each opponent in the gauntlet really makes its typical mistake more often than it would without its weak spot.
//
//   node scripts/check-gauntlet.mjs [--minutes 15] [--games 30] [--workers 8] [--only benny,walt] [--file out/gauntlet-mistakes.json] [--report]
//   node scripts/check-gauntlet.mjs --openings
//
// Every opponent plays a stand-in: the same bot, with the same openings and strength settings, but without the weak spot. Both sides of a
// game are reviewed as with the app's Fast setting, and their typical mistakes are counted the way the app counts them. Adds to the file, so it
// can be stopped and started again. An opponent whose settings, openings or rules changed starts over. With --report it only counts.
// --openings has Stockfish look at the opponents' own opening moves instead, and lists the ones that give something away.
import { fork } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { bundle } from './bundle.mjs'
import { Chess } from 'chess.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
process.chdir(root)
const arg = (name, or) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? or : process.argv[i + 1] }
const FILE = arg('file', 'out/gauntlet-mistakes.json'), EACH = Number(arg('games', 30)), until = Date.now() + Number(arg('minutes', 15)) * 60000, WORKERS = Number(arg('workers', 8)), only = arg('only', '').split(',').filter(Boolean)
mkdirSync('out', { recursive: true })
await Promise.all([bundle('scripts/measure-player.ts', 'out/measure-player.mjs'), bundle('src/shared/gauntlet.ts', 'out/gauntlet.mjs'), bundle('src/shared/insights.ts', 'out/insights.mjs'), bundle('src/shared/human.ts', 'out/human.mjs'), bundle('src/shared/review.ts', 'out/review.mjs')])
const { GAUNTLET, isTypical } = await import('../out/gauntlet.mjs')
const { studyGame, phaseOf } = await import('../out/insights.mjs')
const { RULES } = await import('../out/human.mjs')
const { winChance } = await import('../out/review.mjs')
const START = new Chess().fen()
const bots = GAUNTLET.filter((b) => !only.length || only.includes(b.id))

if (process.argv.includes('--openings')) {
  const seen = new Map()
  for (const b of bots) for (const color of ['w', 'b']) for (const { name, lines } of b.own[color]) for (const line of lines) {
    const g = new Chess(), moves = []
    for (const san of line.split(' ')) {
      const mine = g.turn() === color
      moves.push(g.move(san).lan)
      const key = moves.join(' ')
      if (mine && !seen.has(key)) seen.set(key, { bot: b.name, name, moves: moves.slice(0, -1), played: moves.at(-1), san })
    }
  }
  const queue = [...seen.values()], bad = []
  console.log(`${queue.length} moves to look at`)
  await Promise.all(Array.from({ length: WORKERS }, () => new Promise((done) => {
    const child = fork('out/measure-player.mjs', ['--play'])
    let now
    const next = () => { now = queue.shift(); if (!now) { child.kill(); return done() } child.send({ positions: true, moves: now.moves, played: now.played, who: [], look: 'go depth 16 movetime 1500', seed: 1 }) }
    child.on('message', (m) => {
      if (m.error) console.error(m.error)
      else { const side = now.moves.length % 2 ? -1 : 1, loss = side * (m.before.cp - m.after[now.played].cp); if (loss >= 50) bad.push({ ...now, loss, best: m.before.best }) }
      next()
    })
    next()
  })))
  for (const x of bad.sort((a, b) => b.loss - a.loss)) console.log(`${x.bot}, ${x.name}: ${x.moves.join(' ')} ${x.san} loses ${(x.loss / 100).toFixed(1)}, ${x.best} was better`)
  console.log(`${bad.length} moves lose half a pawn or more`)
  process.exit()
}

/** The same bot without its weak spot: being ahead then changes nothing. */
const sound = (b) => ({ ...b.level, failing: 'ahead', much: 1 })
const cells = bots.map((b) => ({ b, key: `${b.id} ${JSON.stringify(b.level)} ${createHash('sha256').update(JSON.stringify([RULES, b.own])).digest('hex').slice(0, 8)}`, me: { key: `${b.id}-as-is`, id: `${b.id}-as-is`, kind: 'human', start: b.rating, human: b.level, own: b.own }, foe: { key: `${b.id}-sound`, id: `${b.id}-sound`, kind: 'human', start: b.rating, human: sound(b), own: b.own } }))
const games = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : []
if (!process.argv.includes('--report')) {
  const count = new Map(cells.map((c) => [c.key, games.filter((g) => g.key === c.key).length]))
  await Promise.all(Array.from({ length: WORKERS }, () => new Promise((done) => {
    const child = fork('out/measure-player.mjs', ['--play'], { env: { ...process.env, BOTS: JSON.stringify(cells.flatMap((c) => [c.me, c.foe])) } })
    let now
    const next = () => {
      const c = [...cells].sort((x, y) => count.get(x.key) - count.get(y.key))[0], n = count.get(c.key)
      if (n >= EACH || Date.now() > until) { child.kill(); return done() }
      count.set(c.key, n + 1)
      now = { key: c.key, id: c.b.id, color: n % 2 ? 'b' : 'w' }
      child.send({ white: (n % 2 ? c.foe : c.me).key, black: (n % 2 ? c.me : c.foe).key, review: true, plies: 160, look: 'go depth 11 movetime 1500' })
    }
    child.on('message', (m) => {
      if (m.error) console.error(m.error)
      else { games.push({ ...now, score: now.color === 'w' ? m.score : 1 - m.score, moves: m.moves, evals: m.evals }); writeFileSync(FILE, JSON.stringify(games)) }
      next()
    })
    next()
  })))
}

/** Per game and side: its typical mistakes, all its mistakes, and the moves in which the typical one could happen. */
function count(g, color, failing) {
  const f = studyGame({ startFen: START, moves: g.moves, evals: g.evals }, color), c = new Chess()
  let could = 0, castled = 0
  g.moves.forEach((m, i) => {
    const mine = c.turn() === color, fen = c.fen()
    const move = c.move(m)
    if (!mine) return
    if (move.isKingsideCastle() || move.isQueensideCastle()) castled = 1
    // Every move is a chance to go wrong, except that being ahead, behind or in an endgame only counts while it lasts. A king in the center
    // is something the bot brings about itself, so there every move counts too. In a lost position there is nothing left to lose.
    const chance = color === 'w' ? winChance(g.evals[i]) : 100 - winChance(g.evals[i])
    if (failing === 'behind' && chance < 15) return
    could += !['ahead', 'behind', 'endgame'].includes(failing) || isTypical(failing, { before: g.evals[i], phase: phaseOf(fen), fen, details: [] }, color) ? 1 : 0
  })
  return { typical: f.slips.filter((s) => isTypical(failing, s, color, g.evals[s.ply + 1].line)).length, all: f.slips.length, moves: Object.values(f.lossByPhase).reduce((a, p) => a + p.moves, 0), could, castled }
}
const sum = (list, k) => list.reduce((a, x) => a + x[k], 0), draw = (list) => list.map(() => list[Math.floor(Math.random() * list.length)])
console.log('bot     games  score   typical mistakes per 100 moves    all mistakes per 100      castles\n                       as is   without   number, times as often   as is   without    as is  without')
for (const c of cells) {
  const list = games.filter((g) => g.key === c.key).map((g) => ({ me: count(g, g.color, c.b.level.failing), foe: count(g, g.color === 'w' ? 'b' : 'w', c.b.level.failing), score: g.score }))
  if (!list.length) continue
  const rate = (l, side, k = 'typical', per = 'could') => (100 * sum(l.map((x) => x[side]), k)) / Math.max(1, sum(l.map((x) => x[side]), per)), per = (l, side) => (sum(l.map((x) => x[side]), 'typical') + 0.5) / Math.max(1, sum(l.map((x) => x[side]), 'could')), times = (l) => per(l, 'me') / per(l, 'foe')
  const many = Array.from({ length: 1000 }, () => times(draw(list))).sort((a, b) => a - b), n = (x, w = 6) => x.toFixed(1).padStart(w)
  console.log(`${c.b.id.padEnd(7)} ${String(list.length).padStart(5)} ${n((100 * sum(list, 'score')) / list.length)}% ${n(rate(list, 'me'))} ${n(rate(list, 'foe'), 9)} ${`${sum(list.map((x) => x.me), 'typical')}:${sum(list.map((x) => x.foe), 'typical')}`.padStart(8)} ${n(times(list), 5)}x (${many[50].toFixed(1)} to ${many[949].toFixed(1)}) ${n(rate(list, 'me', 'all', 'moves'), 8)} ${n(rate(list, 'foe', 'all', 'moves'), 9)} ${n(100 * sum(list.map((x) => x.me), 'castled') / list.length, 8)}% ${n(100 * sum(list.map((x) => x.foe), 'castled') / list.length, 7)}%`)
}
