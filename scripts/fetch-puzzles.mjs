// Chooses the puzzles in content/puzzles.csv from the Lichess puzzle database (CC0, https://database.lichess.org).
//
//   node scripts/fetch-puzzles.mjs [local copy of lichess_db_puzzle.csv.zst]
//
// Without a local copy it downloads the database, about 310 MB. Puzzles already in the app always stay, because people have solved them.
// Checking which of them save a piece takes a few minutes on half of the computer's processors.
import { createReadStream, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { cpus } from 'node:os'
import { createInterface } from 'node:readline'
import { Readable } from 'node:stream'
import { Worker } from 'node:worker_threads'
import { createZstdDecompress } from 'node:zlib'
import { build } from 'esbuild'

await build({ entryPoints: ['src/shared/puzzles.ts'], outfile: 'out/puzzles.mjs', bundle: true, platform: 'node', format: 'esm', packages: 'external', alias: { '@shared': './src/shared' }, logLevel: 'error' })
const { PUZZLE_OPENINGS, readPuzzles, writePuzzle } = await import('../out/puzzles.mjs')

const URL_ = 'https://database.lichess.org/lichess_db_puzzle.csv.zst'
const FILE = 'content/puzzles.csv'
const LOWEST = 400, HIGHEST = 2600
/** How many of each theme to have in every band of 200 rating points, and of each opening in every band of 400. */
const WANT = 50, WANT_OPENING = 45
const DEFENSE = ['keepSafe', 'defensiveMove', 'equality']
/** Subjects that had too few to practice them for long. */
const MORE = {
  equality: 250, defensiveMove: 160, keepSafe: 130, quietMove: 100,
  interference: 90, intermezzo: 90, capturingDefender: 90, xRayAttack: 90, clearance: 90, zugzwang: 90, trappedPiece: 90, underPromotion: 90, doubleCheck: 90,
  pawnEndgame: 90, rookEndgame: 90, bishopEndgame: 90, knightEndgame: 90, queenEndgame: 90, queenRookEndgame: 90,
  // Not themes of their own: four moves or more to find, and a tactic in an endgame.
  long: 90, endgameTactic: 90
}
const TACTICS = ['fork', 'pin', 'skewer', 'deflection', 'attraction', 'sacrifice', 'discoveredAttack', 'interference', 'clearance', 'intermezzo']
const THEMES = [
  'hangingPiece', 'fork', 'pin', 'skewer', 'discoveredAttack', 'trappedPiece', 'deflection', 'attraction', 'sacrifice', 'quietMove',
  'capturingDefender', 'intermezzo', 'clearance', 'interference', 'xRayAttack', 'doubleCheck', 'zugzwang',
  'mateIn1', 'mateIn2', 'mateIn3', 'mateIn4', 'backRankMate', 'smotheredMate', 'operaMate', 'anastasiaMate', 'arabianMate', 'bodenMate', 'blindSwineMate',
  'cornerMate', 'vukovicMate', 'killBoxMate', 'triangleMate', 'balestraMate', 'enPassant', 'discoveredCheck', 'attackingF2F7',
  'dovetailMate', 'swallowstailMate', 'epauletteMate', 'hookMate', 'morphysMate', 'pillsburysMate', 'doubleBishopMate',
  'endgame', 'pawnEndgame', 'rookEndgame', 'bishopEndgame', 'knightEndgame', 'queenEndgame', 'queenRookEndgame', 'promotion', 'underPromotion', ...DEFENSE
]
const known = new Set(THEMES), families = new Map(Object.entries(PUZZLE_OPENINGS).map(([id, [, tag]]) => [tag, id]))
const old = new Map((existsSync(FILE) ? readPuzzles(readFileSync(FILE, 'utf8')) : []).map((p) => [p.id, p]))

async function source() {
  if (process.argv[2]) return createReadStream(process.argv[2])
  const res = await fetch(URL_)
  if (!res.ok) throw new Error(`The download failed: ${res.status}`)
  return Readable.fromWeb(res.body)
}
/** Players liked it, its rating is sure, and many have tried it. */
const quality = (rd, pop, plays) => pop + 4 * Math.log10(plays) - Math.max(0, rd - 75)

let seen = 0
const candidates = []
for await (const line of createInterface({ input: (await source()).pipe(createZstdDecompress()) })) {
  const [id, fen, moves, rating, rd, pop, plays, themes, , openings] = line.split(',')
  if (id === 'PuzzleId' || !themes) continue
  seen++
  const tags = themes.split(' ')
  // Few puzzles save a lost game, so those may be less popular and less played.
  const rare = tags.includes('equality') || tags.includes('underPromotion') || tags.includes('doubleBishopMate')
  const good = rare ? +rd <= 90 && +pop >= 85 && +plays >= 200 : +rd <= 80 && +pop >= 93 && +plays >= 2000
  if (!old.has(id) && (!good || +rating < LOWEST || +rating > HIGHEST)) continue
  const p = { id, fen, moves: moves.split(' '), rating: old.get(id)?.rating ?? +rating, themes: tags.filter((t) => known.has(t)) }
  const opening = families.get(openings?.split(' ')[0])
  if (opening) p.opening = opening
  if (old.has(id)) old.set(id, p)
  else candidates.push({ q: quality(+rd, +pop, +plays), p })
}
console.log(`${seen} read, ${candidates.length} good ones`)

candidates.sort((a, b) => b.q - a.q)
/** Mates cannot be, and in longer lines it is not what the puzzle is about. */
const asked = candidates.filter(({ p }) => p.themes.every((t) => !t.startsWith('mateIn')) && p.moves.length <= 6)
const check = [...old.values(), ...asked.map((c) => c.p)].filter((p) => !p.themes.some((t) => t.startsWith('mateIn')) && p.moves.length <= 6)
const WORKER = `
  const { parentPort, workerData } = require('node:worker_threads')
  const { Chess } = require('chess.js')
  import(workerData.url).then(({ savesPiece }) => parentPort.postMessage(workerData.list.map(([fen, moves]) => {
    const g = new Chess(fen); g.move(moves[0])
    return savesPiece(g.fen(), moves.slice(1))
  })))`
const many = Math.max(1, cpus().length >> 1), url = new URL('../out/puzzles.mjs', import.meta.url).href
await Promise.all(Array.from({ length: many }, (_, n) => new Promise((resolve, reject) => {
  const mine = check.filter((_, i) => i % many === n)
  new Worker(WORKER, { eval: true, workerData: { url, list: mine.map((p) => [p.fen, p.moves]) } })
    .on('message', (saves) => { mine.forEach((p, i) => { if (saves[i]) p.themes.push('keepSafe') }); resolve() }).on('error', reject)
})))

const count = {}, taken = new Set(), items = [...old.values()]
const subjects = (p) => [...p.themes, ...(p.moves.length >= 8 ? ['long'] : []), ...(p.themes.includes('endgame') && p.themes.some((t) => TACTICS.includes(t)) ? ['endgameTactic'] : [])]
const slots = (p) => [...subjects(p).map((t) => [`${t} ${Math.floor(p.rating / 200)}`, MORE[t] ?? WANT]), ...(p.opening ? [[`${p.opening}: ${Math.floor(p.rating / 400)}`, WANT_OPENING]] : [])]
const keep = (p) => { for (const [k] of slots(p)) count[k] = (count[k] ?? 0) + 1 }
items.forEach(keep)
// Rare subjects choose before common ones, which they often bring along.
const by = new Map()
for (const { p } of candidates) for (const [k, want] of slots(p)) { if (!by.has(k)) by.set(k, { want, list: [] }); by.get(k).list.push(p) }
for (const [k, { want, list }] of [...by].sort((a, b) => a[1].list.length - b[1].list.length))
  for (const p of list) {
    if ((count[k] ?? 0) >= want) break
    if (!taken.has(p.id)) { taken.add(p.id); keep(p); items.push(p) }
  }
items.sort((a, b) => a.rating - b.rating || (a.id < b.id ? -1 : 1))
writeFileSync(FILE, items.map(writePuzzle).join('\n') + '\n')
console.log(`${items.length} puzzles, ${taken.size} of them new`)
console.log(THEMES.map((t) => `${t} ${items.filter((p) => p.themes.includes(t)).length}`).join(', '))
console.log(Object.keys(PUZZLE_OPENINGS).map((o) => `${o} ${items.filter((p) => p.opening === o).length}`).join(', '))
