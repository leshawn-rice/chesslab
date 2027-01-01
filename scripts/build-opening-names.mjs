// Builds src/shared/opening-names.json from the Lichess list of openings (CC0, https://github.com/lichess-org/chess-openings).
// Usage: node scripts/build-opening-names.mjs [folder with a.tsv to e.tsv]. Downloads the five files when no folder is given.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Chess } from 'chess.js'

const source = 'https://raw.githubusercontent.com/lichess-org/chess-openings/master/'
const get = async (f) => {
  if (process.argv[2]) return readFileSync(join(process.argv[2], f), 'utf8')
  const res = await fetch(source + f)
  if (!res.ok) throw new Error(`${f}: ${res.status}`)
  return res.text()
}
const rows = []
for (const volume of 'abcde')
  for (const line of (await get(`${volume}.tsv`)).split(/\r?\n/).slice(1)) {
    const [eco, name, pgn] = line.split('\t')
    if (!pgn) continue
    const g = new Chess()
    g.loadPgn(pgn)
    // One name in the list ends in a stray digit.
    rows.push([eco, name.replace(/(?<=[a-z])\d$/, ''), g.history({ verbose: true }).map((m) => m.lan).join(' ')])
  }
writeFileSync(new URL('../src/shared/opening-names.json', import.meta.url), '[\n' + rows.map((r) => JSON.stringify(r)).join(',\n') + '\n]\n')
console.log(`${rows.length} named openings`)
