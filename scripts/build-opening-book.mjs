// Builds src/shared/opening-book.json: which opening moves people play, by rating, counted in games from Lichess (CC0, https://database.lichess.org).
// Usage: node scripts/build-opening-book.mjs <lichess_db_standard_rated_....pgn.zst>...
// Stockfish then drops moves that throw the game away. No game or player name is kept.
import { spawn } from 'node:child_process'
import { createReadStream, writeFileSync } from 'node:fs'
import { cpus } from 'node:os'
import { createInterface } from 'node:readline'
import { createZstdDecompress } from 'node:zlib'
import { Chess } from 'chess.js'

/** Half-moves counted, and the ratings that split players into three groups. */
const PLIES = 14, BANDS = [1500, 1800]
/** A position needs this many games, and a move this share of them in some group. */
const GAMES = 100, SHARE = 0.04
/** Hundredths of a pawn a move may give up against the best one. */
const LOSS = 100, DEPTH = 14

const node = () => ({ n: 0, by: [0, 0, 0], next: new Map() })
const root = node()
let games = 0
for (const file of process.argv.slice(2)) {
  let white = 0, black = 0, skip = false
  for await (const line of createInterface({ input: createReadStream(file).pipe(createZstdDecompress()) })) {
    if (line.startsWith('[Event ')) { skip = /bullet/i.test(line); white = black = 0; continue }
    if (line.startsWith('[WhiteElo ')) { white = parseInt(line.slice(11)); continue }
    if (line.startsWith('[BlackElo ')) { black = parseInt(line.slice(11)); continue }
    if (!line.startsWith('1. ') || skip || !white || !black || Math.abs(white - black) > 300) continue
    games++
    let at = root
    const sans = line.slice(0, 1200).replace(/\{[^}]*\}/g, '').split(' ').filter((t) => /^[a-hKQRBNO]/.test(t)).slice(0, PLIES)
    for (let i = 0; i < sans.length; i++) {
      const san = sans[i].replace(/[?!+#]+$/, ''), rating = i % 2 ? black : white
      let next = at.next.get(san)
      if (!next) { if (at !== root && at.n < 20) break; at.next.set(san, (next = node())) }
      next.n++
      next.by[BANDS.filter((b) => rating >= b).length]++
      at = next
    }
  }
}
console.log(`${games} games`)

const keyOf = (fen) => fen.split(' ').slice(0, 4).join(' ')
/** Counts by position, so that another order of moves counts too. */
const positions = new Map()
const gather = (n, fen, ply) => {
  const key = keyOf(fen)
  const p = positions.get(key) ?? positions.set(key, { fen, ply, moves: new Map() }).get(key)
  for (const [san, next] of n.next) {
    if (next.n < 10) continue
    const g = new Chess(fen)
    const m = g.move(san)
    const c = p.moves.get(m.lan) ?? p.moves.set(m.lan, { by: [0, 0, 0], after: g.fen() }).get(m.lan)
    next.by.forEach((v, i) => { c.by[i] += v })
    gather(next, g.fen(), ply + 1)
  }
}
gather(root, new Chess().fen(), 0)

/** The positions that people really reach, following only moves that are kept. */
const start = keyOf(new Chess().fen())
const wanted = new Map()
const todo = [start]
for (const key of todo) {
  const p = positions.get(key)
  if (wanted.has(key) || !p) continue
  const total = [0, 1, 2].map((i) => [...p.moves.values()].reduce((a, m) => a + m.by[i], 0))
  if (total[0] + total[1] + total[2] < GAMES) continue
  const moves = [...p.moves].map(([uci, m]) => ({ uci, after: m.after, share: m.by.map((v, i) => (total[i] >= 30 ? v / total[i] : 0)), n: m.by.reduce((a, b) => a + b) })).filter((m) => m.n >= 15 && Math.max(...m.share) >= SHARE)
  if (!moves.length) continue
  wanted.set(key, { fen: p.fen, moves })
  todo.push(...moves.map((m) => keyOf(m.after)))
}
console.log(`${wanted.size} positions to check`)

class Engine {
  constructor() {
    this.sf = spawn(process.execPath, ['node_modules/stockfish/bin/stockfish-19-lite-single.js'])
    createInterface({ input: this.sf.stdout }).on('line', (l) => {
      const m = /score (cp|mate) (-?\d+)/.exec(l)
      if (m) this.score = m[1] === 'cp' ? +m[2] : Math.sign(+m[2]) * 10000
      if (l.startsWith('bestmove')) this.done(this.score)
    })
  }
  look(fen) { return new Promise((r) => { this.done = r; this.sf.stdin.write(`position fen ${fen}\ngo depth ${DEPTH}\n`) }) }
}
const scores = new Map()
const fens = [...new Map([...wanted].flatMap(([key, p]) => [[key, p.fen], ...p.moves.map((m) => [keyOf(m.after), m.after])]))]
let i = 0
await Promise.all(Array.from({ length: Math.max(1, cpus().length >> 1) }, async () => {
  const e = new Engine()
  while (i < fens.length) { const [key, fen] = fens[i++]; scores.set(key, await e.look(fen)) }
  e.sf.kill()
}))

/** Each position is written where it is first reached: { move: [percent in each group, the moves after it] }. */
const written = new Set()
let kept = 0, dropped = 0
const write = (key) => {
  const p = wanted.get(key)
  if (!p || written.has(key)) return null
  written.add(key)
  const out = {}
  const best = Math.max(scores.get(key), ...p.moves.map((m) => -scores.get(keyOf(m.after))))
  for (const m of p.moves.sort((a, b) => b.n - a.n)) {
    if (best + scores.get(keyOf(m.after)) > LOSS) { dropped++; continue }
    const share = m.share.map((s) => Math.round(s * 100))
    if (Math.max(...share) < SHARE * 100) continue
    kept++
    const after = write(keyOf(m.after))
    out[m.uci] = after && Object.keys(after).length ? [...share, after] : share
  }
  return out
}
writeFileSync(new URL('../src/shared/opening-book.json', import.meta.url), JSON.stringify(write(start)) + '\n')
console.log(`${written.size} positions, ${kept} moves kept, ${dropped} dropped as too weak`)
process.exit(0)
