// Builds content/puzzles.json from the Lichess puzzle database (CC0, https://database.lichess.org).
// Reads only the start of the file, which is enough for a well-spread selection.
import { writeFileSync } from 'node:fs'
import { createZstdDecompress } from 'node:zlib'
import { createInterface } from 'node:readline'
import { Readable } from 'node:stream'

const URL_ = 'https://database.lichess.org/lichess_db_puzzle.csv.zst'
const BYTES = 24_000_000
const PER_BAND = 220
const THEMES = ['fork', 'pin', 'skewer', 'hangingPiece', 'discoveredAttack', 'mateIn1', 'mateIn2', 'mateIn3', 'backRankMate', 'smotheredMate', 'deflection', 'attraction', 'trappedPiece', 'endgame', 'pawnEndgame', 'rookEndgame', 'promotion', 'sacrifice', 'defensiveMove', 'quietMove']

const res = await fetch(URL_, { headers: { Range: `bytes=0-${BYTES - 1}` } })
if (res.status !== 206) throw new Error(`Expected a partial response, got ${res.status}`)
const bands = new Map()
const zstd = createZstdDecompress()
zstd.on('error', () => rl.close()) // the range ends mid-frame
const rl = createInterface({ input: Readable.fromWeb(res.body).pipe(zstd) })
let seen = 0
rl.on('line', (line) => {
  const [id, fen, moves, rating, rd, pop, plays, themes] = line.split(',')
  if (id === 'PuzzleId' || !themes) return
  seen++
  const r = +rating
  if (+rd > 90 || +pop < 90 || +plays < 800 || r < 400 || r > 2200) return
  const tags = themes.split(' ').filter((t) => THEMES.includes(t))
  if (!tags.length) return
  const band = Math.floor(r / 100) * 100
  const list = bands.get(band) ?? bands.set(band, { n: 0, byTheme: {}, items: [] }).get(band)
  // Keep any one theme from filling the band.
  if (list.items.length >= PER_BAND || tags.every((t) => (list.byTheme[t] ?? 0) >= PER_BAND / 6)) return
  tags.forEach((t) => (list.byTheme[t] = (list.byTheme[t] ?? 0) + 1))
  list.items.push({ id, fen, moves: moves.split(' '), rating: r, themes: tags })
})
rl.on('close', () => {
  const items = [...bands.values()].flatMap((b) => b.items).sort((a, b) => a.rating - b.rating)
  writeFileSync(new URL('../content/puzzles.json', import.meta.url), '[\n' + items.map((p) => JSON.stringify(p)).join(',\n') + '\n]\n')
  console.log(`${items.length} puzzles kept of ${seen} read`)
  for (const [b, l] of [...bands].sort((a, b) => a[0] - b[0])) console.log(b, l.items.length)
  process.exit(0)
})
