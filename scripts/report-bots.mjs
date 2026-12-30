// Writes docs/bot-benchmark.md from what the measurements saved in out/, and keeps the numbers in scripts/bot-benchmark.json, so that the
// next report says what changed.
//
//   node scripts/report-bots.mjs [--games out/pool.json[,more.json]] [--places out/places.json] [--pace rapid] [--of 0.9.0]
//
// --of names the version whose bots were measured, when it is not the one in package.json.
// The measurements come from measure-bots.mjs and measure-positions.mjs. Results of bots whose settings have changed since are left out.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { build } from 'esbuild'
import { fit, ranges } from './elo.mjs'
import { expand, mean, mid, pack, rater, winChance } from './rate-play.mjs'

const arg = (n, or) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? or : process.argv[i + 1] }
const read = (f) => JSON.parse(readFileSync(f, 'utf8')), PACE = arg('pace', 'rapid'), SAVED = 'scripts/bot-benchmark.json'
await build({ entryPoints: ['scripts/measure-player.ts'], outfile: 'out/measure-player.mjs', bundle: true, platform: 'node', format: 'esm', packages: 'external', alias: { '@shared': './src/shared' }, logLevel: 'error' })
await build({ entryPoints: ['src/shared/bots.ts'], outfile: 'out/bots.mjs', bundle: true, platform: 'node', format: 'esm', packages: 'external', alias: { '@shared': './src/shared' }, logLevel: 'error' })
const { PLAYERS } = await import('../out/measure-player.mjs'), { BUILT_IN_BOTS } = await import('../out/bots.mjs')
const players = PLAYERS.filter((p) => p.kind !== 'helper' && (p.kind !== 'maia' || p.id.startsWith('maia3-app')))
const nameOf = (p) => (p.kind === 'house' ? BUILT_IN_BOTS.find((b) => b.id === p.id).name : p.kind === 'maia' ? `Maia at ${p.id.split('-').at(-1)}` : `Stockfish at ${p.start}`)
const shown = (p) => (p.kind === 'maia' ? Number(p.id.split('-').at(-1)) : p.start)

// Older games against Maia at other settings still say something about the bots.
const known = new Set(PLAYERS.map((p) => p.key))
const games = arg('games', 'out/pool.json').split(',').filter(existsSync).flatMap(read).filter(([a, b]) => known.has(a) && known.has(b))
const strength = fit(PLAYERS, games), wide = ranges(PLAYERS, games)
const played = (key) => games.filter(([a, b]) => a === key || b === key).length

const human = read('scripts/human-play.json')[PACE], { rate, spread } = rater(expand(human.curves))
const places = existsSync(arg('places', 'out/places.json')) ? read(arg('places', 'out/places.json')) : []
const answers = (of) => places.flatMap((d) => {
  const uci = of(d)
  if (!uci) return []
  const best = uci === d.before.best, lost = best ? 0 : Math.max(0, (d.moves.length % 2 ? -1 : 1) * (winChance(d.before) - winChance(d.after[uci])))
  return [{ rating: d.rating, lost, best, same: uci === d.played, moves: [pack({ cell: d.cell, lost })] }]
})
const again = (list) => { const all = Array.from({ length: 200 }, () => rate(list.map(() => list[Math.floor(Math.random() * list.length)]))); return [mid(all, 0.025), mid(all, 0.975)].map(Math.round) }
const quality = (list) => (list.length < 200 ? null : { positions: list.length, like: Math.round(rate(list)), range: again(list), loss: +mean(list.map((x) => x.lost)).toFixed(1), best: Math.round(100 * mean(list.map((x) => +x.best))), blunders: +(100 * mean(list.map((x) => +(x.lost >= 20)))).toFixed(1), same: Math.round(100 * mean(list.map((x) => +x.same))), parts: Object.fromEntries(Object.entries(spread(list)).slice(0, 3).map(([k, v]) => [k, Math.round(rate(list) + v)])) })

const bots = players.map((p) => {
  const n = played(p.key)
  return { id: p.id, kind: p.kind, name: nameOf(p), settings: p.key, shown: shown(p), games: n, strength: p.anchor ? null : n >= 100 ? Math.round(strength.get(p.key)) : null, off: p.anchor || n < 100 ? null : Math.round(wide.get(p.key)), play: quality(answers((d) => d.chosen[p.key])), ms: Math.round(mean(places.map((d) => d.ms[p.key]).filter((x) => x !== undefined).concat(places.length ? [] : [0]))) }
})
const people = [400, 800, 1200, 1600, 2000].map((lo) => { const list = answers((d) => (d.rating >= lo && d.rating < lo + 400 ? d.played : null)); return { from: lo, to: lo + 399, really: Math.round(mean(list.map((x) => x.rating).concat(list.length ? [] : [0]))), ...quality(list) } })

const share = (f) => `${Math.round((100 * places.filter(f).length) / places.length)}%`, paired = games.some((g) => g[3])
/** The ends of the tables only say "or less" and "or more". */
const about = (v) => (v <= 500 ? '500 or less' : v >= 2500 ? '2500 or more' : String(Math.round(v / 10) * 10))
const span = ([a, b]) => (a >= 2500 || b <= 500 ? '' : ` (${a <= 500 ? 'under 500' : Math.round(a / 10) * 10} to ${b >= 2500 ? 'over 2500' : Math.round(b / 10) * 10})`)
const row = (cells) => `| ${cells.join(' | ')} |`
const table = (head, rows) => [row(head), row(head.map((_, i) => (i ? '---:' : '---'))), ...rows.map(row)].join('\n')
const none = 'not measured'
const main = (list) => table(['Bot', 'Rating in the app', 'Rating from games', 'Games', 'Moves like people rated'], list.map((b) => [b.name, b.shown, b.kind === 'stockfish' ? 'fixed' : b.strength === null ? 'too few games' : `${b.strength} ± ${b.off}`, b.games, b.play ? about(b.play.like) + span(b.play.range) : none]))
const detail = (list) => table(['Bot', 'Winning chances lost per move', 'Stockfish\'s first choice', 'Blunders', 'Same move as the person', 'Opening', 'Middlegame', 'Endgame', 'Time per move while measuring'], list.filter((b) => b.play).map((b) => [b.name, `${b.play.loss}%`, `${b.play.best}%`, `${b.play.blunders}%`, `${b.play.same}%`, ...['early', 'middle', 'endings'].map((k) => about(b.play.parts[k])), b.ms === undefined ? '' : b.ms < 10 ? 'under 0.01 s' : `${(b.ms / 1000).toFixed(2)} s`]))

const before = existsSync(SAVED) ? read(SAVED) : null
const changes = before ? bots.flatMap((b) => {
  const o = before.bots.find((x) => x.id === b.id), out = []
  if (!o) return [`${b.name} is new.`]
  if (o.settings !== b.settings) out.push('has other settings')
  if (o.shown !== b.shown) out.push(`is shown as ${b.shown} instead of ${o.shown}`)
  if (o.strength !== null && b.strength !== null && Math.abs(o.strength - b.strength) > Math.hypot(o.off, b.off)) out.push(`went from ${o.strength} to ${b.strength} in games`)
  if (o.play && b.play && (b.play.range[0] > o.play.range[1] || b.play.range[1] < o.play.range[0])) out.push(`went from ${about(o.play.like)} to ${about(b.play.like)} by its moves`)
  return out.length ? [`${b.name} ${out.join(', and ')}.`] : []
}) : null
const house = bots.filter((b) => b.kind === 'house'), wanted = (b) => (b.strength !== null && b.strength < 900 ? 40 : 20)
const short = house.filter((b) => b.off === null || b.off > wanted(b)), rated = short.filter((b) => b.off !== null)
// Chance shrinks with the square root of the number of games.
const need = (b) => Math.round((b.games * (b.off / wanted(b)) ** 2) / 100) * 100
const open = [
  ...(short.length ? [`The aim is ± 20 points for each bot in games between them, and ± 40 for those below 900. ${short.length === house.length ? 'No bot is there yet' : `Not there yet: ${short.map((b) => b.name).join(', ')}`}, after ${games.length.toLocaleString('en-US')} games.${arg('note', '') && ` ${arg('note', '')}`}`] : []),
  ...(rated.length ? [`With the opponents they have now, they would need this many games each: ${rated.map((b) => `${b.name} about ${need(b).toLocaleString('en-US')}`).join(', ')}.`] : []),
  ...(rated.some((b) => b.off > 2 * wanted(b)) ? ['The widest ranges come from bots without an opponent close to them. A game that one side almost always wins says little about how far apart the two are.'] : []),
  ...(places.length < 4000 ? [`Positions: ${places.length} of about 4,400.`] : [])
]
const twenty = human.check.at(-1), date = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })

writeFileSync('docs/bot-benchmark.md', `# Bot benchmark

How strong ChessLab's bots are and how they play. Made on ${date} by \`scripts/report-bots.mjs\` for version ${arg('of', read('package.json').version)}.
${open.length ? `\n**What is missing:**\n${open.map((o) => `- ${o}`).join('\n')}\n` : ''}
## Results

${main(house)}

- **Rating from games** comes from ${games.length.toLocaleString('en-US')} games of the bots against each other, Maia and Stockfish at limited strengths. The ± holds with 95%, but only between these players. The scale is that of Stockfish's own strength setting, and it is not a rating against people.
- **Moves like people rated** compares moves with those of people on Lichess (${PACE}), in the same ${places.length.toLocaleString('en-US')} positions for every bot. The range in brackets is chance in these positions only, with 95%. See the next section for the error of the method.

${house.some((b) => b.strength === null) ? 'A bot needs 100 games with its settings of today to get a number. The ratings in the app come from an earlier, larger set of games.\n\n' : ''}## How far off the comparison with people is

The tables come from ${human.games.toLocaleString('en-US')} rated ${PACE} games on Lichess that Stockfish had analyzed. They were tried on ${twenty.players} players who were not used for the tables, with ${twenty.games} games each. The estimate was typically ${twenty.typical} points off, and more than ${twenty.most} off for one player in ten. How good somebody's moves are does not say more than that about their rating.

**Games that nobody had analyzed.** All the games behind the tables had been analyzed on Lichess, and people may pick special games for that. So 1,200 analyzed games and 1,135 others from November 2026, blitz and rapid with ratings from 800, were reviewed with the app's own Stockfish and compared at the same pace and rating. The analyzed games looked 28 points stronger, with a 95% range from 16 weaker to 82 stronger. That is no clear difference, but a small one is possible. \`scripts/compare-analyzed.mjs\` does this comparison.

People in the same positions as the bots, put into groups by their real rating:

${table(['People rated', 'Average rating', 'Estimate from their moves', 'Winning chances lost per move', 'Blunders'], people.filter((p) => p.like !== undefined).map((p) => [`${p.from} to ${p.to}`, p.really, about(p.like) + span(p.range), `${p.loss}%`, `${p.blunders}%`]))}

**A good result with people does not prove that this works for bots.** Bots make other mistakes than people: a weak bot can play ten strong moves and then give its queen away. Only rated games against people can settle it.

## Method and limits

**Positions.** ${places.length.toLocaleString('en-US')} positions from ${new Set(places.map((d) => d.id.split('-').slice(0, 3).join('-'))).size.toLocaleString('en-US')} games, all by players who were not used for the tables.
- Rating: spread evenly on purpose, with about 400 positions planned for each 200 points from 500 to 2500.
- Time control: ${share((d) => d.pace === 'blitz')} blitz and ${share((d) => d.pace === 'rapid')} rapid, as they came up. No bullet and no classical.
- Phase: at most one position from each third of a game, after the opening and before the game is decided. ${share((d) => d.cell < 20)} are early, ${share((d) => d.cell >= 20 && d.cell < 40)} middlegames and ${share((d) => d.cell >= 40)} endgames, so endgames are thin.
- Difficulty: not balanced, and not sorted into tactical and strategic. ${share((d) => (d.cell >> 1) % 2)} come right after a mistake by the other side.

**Players.** Each player counts in the tables with at most five games, so that busy players do not decide what is usual. One player in eight is kept out of the tables for the check, and counts there once.

**Games between bots.** ${paired ? `The openings are ${new Set(games.filter((g) => g[3]).map((g) => g[3])).size.toLocaleString('en-US')} different positions after four moves each, drawn at random from games between people. The same two bots play each one twice with colors swapped, and the ± treats such a pair as one result. The bots leave out their own favorite openings this way. Each game's seed is saved, so it can be repeated, except for Stockfish at limited strength and searches that run out of time.` : 'These games start from the first move with the bots\' own openings, and the bots play both colors in turn. No seeds were saved.'}

**Thinking time.** ${paired ? 'Bots that think for a set time get more of it when many games run at once, so that they search as deeply as in the app.' : 'These games ran several at a time on one computer, which may have cost the bots that think longest a little strength.'}

Otto needs far more time than he gets to search to his full depth, so his strength depends on the computer. His numbers hold for a computer as fast as the one used here (Intel Core i7-11700K) with nothing else running. He is weaker on a slower one.

**What the ± leaves out.** It covers chance only. Stockfish's strength levels may be off themselves, and one number cannot say that a bot does better against some opponents than against others.

## How the bots play

${detail(house)}

A blunder gives up 20% of the winning chances or more. The columns for the phases are ratings of people whose moves are about as good there.

## Maia and Stockfish

${main(bots.filter((b) => b.kind !== 'house'))}

${detail(bots.filter((b) => b.kind !== 'house'))}

The Stockfish levels hold the scale of the games in place, so their rating is not measured.

## Changes since the last report

${!changes ? 'This is the first report.' : changes.length ? changes.map((c) => `- ${c}`).join('\n') : 'Nothing changed by more than chance.'}

## Make it again

After a bot changes, run these from the project folder. They only measure what is new, save as they go, and can be stopped and started again. The first two need the sample of games from \`scripts/sample-human-games.mjs\`, which is not in the repository.

\`\`\`
node scripts/measure-positions.mjs out/lichess-2026-11.jsonl --positions 4400
node scripts/measure-bots.mjs --maia --within 20 --weak 40 --workers 10 --minutes 420 --openings out/lichess-2026-08.jsonl --file out/pool.json
node scripts/report-bots.mjs
\`\`\`

The tables for people are in \`scripts/human-play.json\`, made by \`scripts/rate-play.mjs\` from these files of the [Lichess database](https://database.lichess.org) (CC0):

${table(['File', 'SHA-256', 'Read from the start'], read('scripts/human-games-sources.json').map((s) => [s.file, `\`${s.sha256}\``, `${s.gigabytes} GB`]))}
`)
if (!process.argv.includes('--draft')) writeFileSync(SAVED, JSON.stringify({ made: date, bots, people }, null, 1) + '\n')
console.log(open.length ? `Written. Missing: ${open.join(' ')}` : 'Written')
