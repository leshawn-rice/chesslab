// Works out what is usual for players of different ratings, for the Statistics page: accuracy by skill, how good their moves are, when
// they make mistakes, and what they do with their chances. Prints src/shared/usual.ts. Takes about 20 seconds.
//
//   node scripts/usual-play.mjs out/reviewed-analyzed.json out/reviewed-plain.json > src/shared/usual.ts
//
// The files come from review-human-games.mjs: Lichess games between people, analyzed by the app's own Stockfish at the normal quality.
import { readFileSync } from 'node:fs'
import { availableParallelism, constants, setPriority } from 'node:os'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'

const FIRST = 900, LAST = 2300, START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
if (!isMainThread) {
  const { studyGame } = await import('../out/usual-insights.mjs'), { mistakesByMove, STAGES } = await import('../out/usual-stats.mjs')
  const out = []
  for (const file of workerData.files) JSON.parse(readFileSync(file, 'utf8')).forEach((g, i) => {
    if (i % workerData.of !== workerData.at) return
    for (const [side, color] of ['w', 'b'].entries()) {
      const game = { startFen: START, moves: g.moves, evals: g.evals }, f = studyGame(game, color)
      const won = g.result === (side ? '0-1' : '1-0'), lost = g.result === (side ? '1-0' : '0-1'), all = Object.values(f.verdicts).reduce((a, b) => a + b, 0)
      const row = {}
      for (const [k, t] of Object.entries(f.skills)) row[k] = [t.sum, t.moves]
      for (const [k, n] of Object.entries(f.verdicts)) row[k] = [100 * n, all]
      mistakesByMove(game, color, f).forEach((t, k) => { row[STAGES[k].label] = [100 * t.count, t.of] })
      row.punished = [100 * f.gifts.filter((x) => x.taken).length, f.gifts.length]
      row.won = [f.wasWinning && won ? 100 : 0, f.wasWinning ? 1 : 0]
      row.saved = [f.wasLosing && !lost ? 100 : 0, f.wasLosing ? 1 : 0]
      out.push({ rating: g.ratings[side], row })
    }
  })
  parentPort.postMessage(out)
} else {
  setPriority(constants.priority.PRIORITY_BELOW_NORMAL)
  const files = process.argv.slice(2), { bundle } = await import('./bundle.mjs')
  for (const n of ['insights', 'stats']) await bundle(`src/shared/${n}.ts`, `out/usual-${n}.mjs`)
  const of = Math.min(8, availableParallelism()), rows = []
  await Promise.all(Array.from({ length: of }, (_, at) => new Promise((done, failed) => {
    new Worker(new URL(import.meta.url), { workerData: { files, at, of } }).on('message', (m) => rows.push(...m)).on('error', failed).on('exit', done)
  })))
  /** Two straight lines that meet at the middle rating, fitted to all moves alike. Returns the three corners. */
  const fit = (key) => {
    const m = Array.from({ length: 3 }, () => [0, 0, 0, 0]), bands = new Map()
    for (const { rating, row: { [key]: [sum, count] } } of rows) {
      const r = (2 * (rating - FIRST)) / (LAST - FIRST) - 1, x = [Math.max(0, -r), 1 - Math.abs(r), Math.max(0, r)]
      const b = Math.min(2200, Math.max(800, Math.floor(rating / 200) * 200)), t = bands.get(b) ?? bands.set(b, [0, 0]).get(b)
      for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) m[i][j] += x[i] * x[j] * count; m[i][3] += x[i] * sum }
      t[0] += sum; t[1] += count
    }
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if (i !== j) { const k = m[j][i] / m[i][i]; for (let c = 0; c < 4; c++) m[j][c] -= k * m[i][c] }
    const at = m.map((row, i) => Math.round((row[3] / row[i]) * 10) / 10)
    console.error(key.padEnd(12), at.join(' to ').padEnd(22), [...bands].sort((a, b) => a[0] - b[0]).map(([, [s, c]]) => (c ? (s / c).toFixed(1) : '-')).join(' '), ` n=${m[0][0] ? rows.reduce((a, r) => a + r.row[key][1], 0) : 0}`)
    return at
  }
  const table = Object.fromEntries(Object.keys(rows[0].row).map((k) => [k, fit(k)]))
  console.log(`// What is usual for players of different ratings. Made by scripts/usual-play.mjs from ${(rows.length / 2).toLocaleString('en-US')} Lichess games. Do not edit.
/** For each number, what players rated \`first\`, halfway and \`last\` on Lichess have, in percent. In between it changes about evenly. */
export const USUAL = {
  first: ${FIRST}, last: ${LAST}, games: ${rows.length / 2},
  at: {
${Object.entries(table).map(([k, v]) => `    '${k}': [${v.join(', ')}]`).join(',\n')}
  }
} as const`)
}
