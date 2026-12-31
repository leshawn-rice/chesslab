// Compares games that somebody had Lichess analyze with games nobody did. The tables behind the bots' ratings only come from the first kind,
// so this shows how far they may be off for the rest.
//
//   node scripts/compare-analyzed.mjs <reviewed analyzed games.json> <reviewed other games.json>
//
// Both files come from review-human-games.mjs, so the same engine looked at both kinds. Only games of the same pace and about the same
// ratings are compared with each other.
import { readFileSync } from 'node:fs'
import { build } from 'esbuild'
import { mean, mid } from './rate-play.mjs'

for (const name of ['game-rating', 'played-like']) await build({ entryPoints: [`src/shared/${name}.ts`], outfile: `out/${name}.mjs`, bundle: true, platform: 'node', format: 'esm', packages: 'external', alias: { '@shared': './src/shared' }, logLevel: 'error' })
const { playOf } = await import('../out/game-rating.mjs')
const { likely, situations, tablesOf } = await import('../out/played-like.mjs')
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', FEWEST_GAMES = 10
const saved = JSON.parse(readFileSync('src/shared/human-play.json', 'utf8')), tables = tablesOf(saved.rapid.curves)

/** Games by pace and by 200 points of rating. */
const cells = (file) => {
  const all = new Map()
  for (const g of JSON.parse(readFileSync(file, 'utf8'))) {
    const key = `${g.pace} ${Math.floor((g.ratings[0] + g.ratings[1]) / 400) * 200}`, plays = playOf(START, g.moves, g.evals)
    const moves = situations(START, g.moves, g.evals).flat(), n = plays[0].moves + plays[1].moves
    if (!moves.length) continue
    ;(all.get(key) ?? all.set(key, []).get(key)).push({ moves, n, loss: plays[0].loss * plays[0].moves + plays[1].loss * plays[1].moves, best: plays[0].best * plays[0].moves + plays[1].best * plays[1].moves, rating: (g.ratings[0] + g.ratings[1]) / 2, length: g.moves.length })
  }
  return all
}
/** What a group of games says together: the rating the moves look like compared with the real one, and the plain averages. */
const look = (list) => {
  const n = list.reduce((s, g) => s + g.n, 0)
  return { lean: likely(list.flatMap((g) => g.moves), { middle: 1300, width: 1e5 }, tables, 1) - mean(list.map((g) => g.rating)), loss: list.reduce((s, g) => s + g.loss, 0) / n, best: 100 * list.reduce((s, g) => s + g.best, 0) / n, length: mean(list.map((g) => g.length)) }
}
const again = (list) => Array.from(list, () => list[Math.floor(Math.random() * list.length)])
const [one, other] = process.argv.slice(2).map(cells), keys = [...one.keys()].filter((k) => one.get(k).length >= FEWEST_GAMES && other.get(k)?.length >= FEWEST_GAMES)
/** Analyzed minus the rest, each group weighing as much as its smaller side has games. */
const differences = (pick, keys) => {
  const sum = { lean: 0, loss: 0, best: 0, length: 0 }
  let all = 0
  for (const k of keys) { const w = Math.min(one.get(k).length, other.get(k).length), a = look(pick(one.get(k))), b = look(pick(other.get(k))); all += w; for (const x in sum) sum[x] += w * (a[x] - b[x]) }
  for (const x in sum) sum[x] /= all
  return sum
}
const games = (m) => keys.reduce((s, k) => s + m.get(k).length, 0)
console.log(`${games(one)} analyzed games and ${games(other)} others, in ${keys.length} groups`)
const line = (name, keys) => {
  if (!keys.length) return
  const d = differences((l) => l, keys), many = Array.from({ length: 400 }, () => differences(again, keys))
  console.log(name.padEnd(12), Object.entries({ lean: 'rating', loss: 'given up per move', best: "engine's choice, %", length: 'length' }).map(([x, label]) => { const v = many.map((m) => m[x]); return `${label} ${d[x].toFixed(x === 'loss' ? 2 : 1)} (${mid(v, 0.025).toFixed(x === 'loss' ? 2 : 1)} to ${mid(v, 0.975).toFixed(x === 'loss' ? 2 : 1)})` }).join(' | '))
}
console.log('Analyzed minus the others, with 95% ranges. "rating": how much stronger the moves look at the same rating')
line('all', keys)
for (const p of new Set(keys.map((k) => k.split(' ')[0]))) line(p, keys.filter((k) => k.startsWith(`${p} `)))
for (const [name, a, b] of [['under 1200', 0, 1200], ['1200 to 1800', 1200, 1800], ['1800 and up', 1800, 9999]]) line(name, keys.filter((k) => Number(k.split(' ')[1]) >= a && Number(k.split(' ')[1]) < b))
