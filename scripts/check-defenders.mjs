// Checks with Stockfish whether the overloaded and deflected defenders that src/shared/motifs.ts names were really needed: with the defender
// put back on the square it left, the move that profits must fail. It also counts how often no other move would have been as good.
//
//   node scripts/check-defenders.mjs <puzzles.csv> out/human-2026.json [more games] [--count 100] [--from 60000] [--show]
//
// The games come from review-human-games.mjs. Runs at low priority.
import { createReadStream, readFileSync } from 'node:fs'
import { constants, setPriority } from 'node:os'
import { createInterface } from 'node:readline'
import { Chess } from 'chess.js'
import { build } from 'esbuild'

setPriority(constants.priority.PRIORITY_LOW)
const arg = (n, or) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? or : Number(process.argv[i + 1]) }
const files = process.argv.slice(2).filter((a, i, all) => !a.startsWith('--') && !all[i - 1]?.startsWith('--')), count = arg('count', 100), from = arg('from', 60000)
for (const [f, name] of [['src/shared/motifs.ts', 'motifs'], ['src/shared/weakness.ts', 'weakness'], ['src/main/uci.ts', 'uci']]) await build({ entryPoints: [f], outfile: `out/${name}.mjs`, bundle: true, platform: 'node', format: 'esm', packages: 'external', alias: { '@shared': './src/shared' }, logLevel: 'error' })
const { motifsOf, defenderIn } = await import('../out/motifs.mjs'), { lineWins } = await import('../out/weakness.mjs'), { UciEngine } = await import('../out/uci.mjs')

const cases = { puzzles: [], games: [] }
let i = -1
for await (const l of createInterface({ input: createReadStream(files[0]) })) {
  if (++i <= from) continue
  if (cases.puzzles.length >= count) break
  const [id, fen, moves] = l.split(','), all = moves.split(' '), c = new Chess(fen), m = c.move(all[0]), last = { to: m.to, captured: !!m.captured }
  if (motifsOf(c.fen(), all.slice(1), last).includes('deflection')) cases.puzzles.push({ id, fen: c.fen(), line: all.slice(1) })
}
for (const f of files.slice(1)) for (const [n, g] of JSON.parse(readFileSync(f, 'utf8')).entries()) {
  const c = new Chess()
  let last
  for (const [k, uci] of g.moves.entries()) {
    const { line } = g.evals[k], fen = c.fen()
    if (line?.length > 2 && lineWins(fen, line) >= 2 && motifsOf(fen, line, last).includes('deflection')) cases.games.push({ id: `${f} ${n}/${k}`, fen, line })
    const m = c.move(uci)
    last = { to: m.to, captured: !!m.captured }
  }
}
const engine = new UciEngine({ command: process.execPath, args: ['node_modules/stockfish/bin/stockfish-19-lite-single.js'], cwd: process.cwd() })
/** How the side to move in `fen` stands, in pawns, after `uci` or after its best move. */
const stands = async (fen, uci) => {
  const c = new Chess(fen), sign = c.turn() === 'w' ? 1 : -1
  if (uci) { try { c.move(uci) } catch { return null } if (c.isCheckmate()) return 20; if (c.isGameOver()) return 0 }
  const e = await engine.search(c.fen(), [], 'go depth 14 movetime 4000', {}, 60000, true)
  return Math.max(-20, Math.min(20, sign * (e.mate !== undefined ? (e.mate > 0 ? 20 : -20) : e.cp / 100)))
}
for (const [name, list] of Object.entries(cases)) {
  let fails = 0, needed = 0, tried = 0
  for (const { id, fen, line } of list) {
    const d = defenderIn(fen, line), c = new Chess(fen)
    for (const uci of line.slice(0, d.at)) c.move(uci)
    const now = c.fen(), next = line[d.at], piece = c.remove(d.now)
    if (!piece || c.get(d.was)) continue
    c.put(piece, d.was)
    let home
    try { home = new Chess(c.fen().replace(/ (\S+) (\S+) (\d+) (\d+)$/, ' - - $3 $4')).fen() } catch { continue }
    // With the defender back, the other side may stand in check without being on the move, which is no position at all.
    const at = new Chess(home), them = at.turn() === 'w' ? 'b' : 'w'
    if (at.attackers(at.findPiece({ type: 'k', color: them })[0], at.turn()).length) continue
    const real = await stands(now, next), same = await stands(home, next), best = await stands(home)
    if (same === null || real === null) continue
    tried++
    const drop = real - same >= 1.5, needs = real - best >= 1
    if (drop) fails++
    if (needs) needed++
    if (process.argv.includes('--show')) { const s = new Chess(fen); console.log(drop ? (needs ? '   ' : 'alt') : 'NO ', id, fen, line.map((u) => { try { return s.move(u).san } catch { return '' } }).join(' '), `${d.was}: ${real.toFixed(1)}, with the defender ${same.toFixed(1)}, best ${best.toFixed(1)}`) }
  }
  const share = (n) => `${n} of ${tried} (${((100 * n) / (tried || 1)).toFixed(0)}%)`
  console.log(`${name}: ${list.length} named. With the defender at home the move that profits fails in ${share(fails)}, and nothing else is as good in ${share(needed)}`)
}
engine.stop()
