// Adds to content/puzzles.json from the Lichess puzzle database (CC0, https://database.lichess.org).
// Usage: node scripts/fetch-puzzles.mjs [local copy of lichess_db_puzzle.csv.zst, whole or cut short]
// Without a local copy it reads the first 110 MB, which is about a third of the file. Puzzles already in the app always stay.
import { createReadStream, readFileSync, writeFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { Readable } from 'node:stream'
import { createZstdDecompress } from 'node:zlib'

const URL_ = 'https://database.lichess.org/lichess_db_puzzle.csv.zst'
const BYTES = 110_000_000
/** How many of each theme to have in every band of 200 rating points, where the database has that many. */
const WANT = 26
const THEMES = [
  'hangingPiece', 'fork', 'pin', 'skewer', 'discoveredAttack', 'trappedPiece', 'deflection', 'attraction', 'sacrifice', 'defensiveMove', 'quietMove',
  'capturingDefender', 'intermezzo', 'clearance', 'interference', 'xRayAttack', 'doubleCheck', 'zugzwang',
  'mateIn1', 'mateIn2', 'mateIn3', 'mateIn4', 'backRankMate', 'smotheredMate', 'operaMate', 'anastasiaMate', 'arabianMate', 'bodenMate', 'blindSwineMate',
  'dovetailMate', 'swallowstailMate', 'epauletteMate', 'hookMate', 'morphysMate', 'pillsburysMate', 'doubleBishopMate',
  'endgame', 'pawnEndgame', 'rookEndgame', 'bishopEndgame', 'knightEndgame', 'queenEndgame', 'queenRookEndgame', 'promotion', 'underPromotion'
]
const file = new URL('../content/puzzles.json', import.meta.url)
const old = new Map(JSON.parse(readFileSync(file, 'utf8')).map((p) => [p.id, p]))

async function source() {
  if (process.argv[2]) return createReadStream(process.argv[2])
  const res = await fetch(URL_, { headers: { Range: `bytes=0-${BYTES - 1}` } })
  if (res.status !== 206) throw new Error(`Expected a partial response, got ${res.status}`)
  return Readable.fromWeb(res.body)
}
const zstd = createZstdDecompress()
const rl = createInterface({ input: (await source()).pipe(zstd) })
// A part of the file ends in the middle of a frame.
zstd.on('error', () => rl.close())
rl.on('error', () => rl.close())
let seen = 0
const candidates = []
rl.on('line', (line) => {
  const [id, fen, moves, rating, rd, pop, plays, themes] = line.split(',')
  if (id === 'PuzzleId' || !themes) return
  seen++
  const tags = themes.split(' ').filter((t) => THEMES.includes(t))
  if (old.has(id)) old.get(id).themes = tags
  else if (tags.length && +rd <= 90 && +pop >= 90 && +plays >= 600 && +rating >= 400 && +rating <= 2300) candidates.push({ plays: +plays, p: { id, fen, moves: moves.split(' '), rating: +rating, themes: tags } })
})
rl.on('close', () => {
  const count = {}
  const band = (p) => Math.floor(p.rating / 200)
  const keep = (p) => p.themes.forEach((t) => { const k = t + band(p); count[k] = (count[k] ?? 0) + 1 })
  const items = [...old.values()]
  items.forEach(keep)
  // The most played first: their ratings are the surest. Rare themes choose before common ones, which they often bring along.
  candidates.sort((a, b) => b.plays - a.plays)
  const total = {}
  for (const { p } of candidates) for (const t of p.themes) total[t] = (total[t] ?? 0) + 1
  const taken = new Set()
  for (const t of THEMES.toSorted((a, b) => (total[a] ?? 0) - (total[b] ?? 0)))
    for (const { p } of candidates) {
      if (taken.has(p.id) || !p.themes.includes(t) || (count[t + band(p)] ?? 0) >= WANT) continue
      taken.add(p.id); keep(p); items.push(p)
    }
  items.sort((a, b) => a.rating - b.rating)
  writeFileSync(file, '[\n' + items.map((p) => JSON.stringify(p)).join(',\n') + '\n]\n')
  console.log(`${items.length} puzzles, ${taken.size} of them new, from ${seen} read`)
  console.log(THEMES.map((t) => `${t} ${items.filter((p) => p.themes.includes(t)).length}`).join(', '))
  process.exit(0)
})
