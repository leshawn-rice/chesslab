// Measures how well a language model does the coach's work, the way the app asks for it. This decides which models ChessLab offers to download.
//
//   node scripts/measure-coach.mjs <model.gguf> [--comments 120] [--cpu] [--seed 7] [--games out/human-games.json] [--out out/coach-<model>.json]
//
// Comments: a comment counts only if it says nothing beyond the facts (staysOnFacts), as in the app, which tries twice and then uses plain words.
// Requests: what the model makes of "I want to practice the Caro-Kann as Black" and the like. The games come from review-human-games.mjs.
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { basename, resolve } from 'node:path'
import { build } from 'esbuild'

const arg = (n, or) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? or : process.argv[i + 1] }
const MODEL = resolve(process.argv[2]), CPU = process.argv.includes('--cpu')
await build({
  stdin: { contents: `export * from './src/shared/coach.ts'; export { planPrompt, readPlan, openingChoices } from './src/shared/plan.ts'; export { loadPractice } from './src/main/content.ts'; export { LlamaServer } from './src/main/llama.ts'; export { chat } from './src/main/llm.ts'`, resolveDir: process.cwd() },
  outfile: 'out/measure-coach.mjs', bundle: true, platform: 'node', format: 'esm', packages: 'external', alias: { '@shared': './src/shared' }, logLevel: 'error'
})
const { momentOf, worthWords, commentPrompt, leadOf, afterLead, tidy, staysOnFacts, planPrompt, readPlan, openingChoices, loadPractice, LlamaServer, chat } = await import('../out/measure-coach.mjs')

/** The same choices on every run. */
let seed = Number(arg('seed', 7))
const random = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31)
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const games = JSON.parse(readFileSync(arg('games', 'out/human-games.json'), 'utf8')).filter((g) => g.moves.length > 20)
const wanted = Number(arg('comments', 120)), each = Math.ceil(wanted / 5), count = {}, cases = []
for (let tries = 0; cases.length < wanted && tries < 20000; tries++) {
  const g = games[Math.floor(random() * games.length)], n = 1 + Math.floor(random() * (g.moves.length - 1))
  const mover = n % 2 ? 'w' : 'b'
  // Mostly the player's own moves, some of the opponent's, and some of games between other people.
  const color = [mover, mover, mover, mover === 'w' ? 'b' : 'w', null][Math.floor(random() * 5)]
  const view = { startFen: START, moves: g.moves.slice(0, n), color, playing: false }
  const m = momentOf(view, g.evals[n - 1], g.evals[n])
  if (!worthWords(m) || (count[m.verdict] ?? 0) >= each) continue
  count[m.verdict] = (count[m.verdict] ?? 0) + 1
  cases.push({ view, m })
}

const REQUESTS = [
  ['I want to practice the Caro-Kann as Black', (d) => d.opening === 'Caro-Kann Defense' && d.color !== 'w'],
  ['play the italian game with me, i have white', (d) => d.opening?.startsWith('Italian Game') && d.color === 'w'],
  ['teach me the london', (d) => d.opening === 'London System'],
  ['lets do the sicilian dragon', (d) => d.opening === 'Sicilian Defense, Dragon'],
  ['I keep losing to the kings gambit', (d) => d.opening?.startsWith("King's Gambit")],
  ['Can we play the Ruy Lopez at about 1200?', (d) => d.opening === 'Ruy Lopez' && d.level === 1200],
  ['queens gambit declined please, me as black', (d) => /Queen's Gambit Declined|Queen's Gambit, Declined/.test(d.opening ?? '') && d.color !== 'w'],
  ['attack my king so I learn to defend', (d) => d.style === 'attack'],
  ['play super solid and defend everything', (d) => d.style === 'defend'],
  ['trade off all the pieces whenever you can', (d) => d.style === 'trade'],
  ['a normal game at 900', (d) => d.level === 900 && !d.opening],
  ['play like a 1500 player, I want black', (d) => d.level === 1500 && d.color === 'b'],
  ['help me with endgames', (_, a) => a.broad === 'endgame'],
  ['I want to get better at openings', (_, a) => a.broad === 'opening'],
  ['make it harder for me', (_, a) => a.harder === 1],
  ['go easy on me today', (_, a) => a.harder === -1 || (_.level ?? 9999) <= 800]
]

const memory = () => { try { return Number(execFileSync('nvidia-smi', ['--query-gpu=memory.used', '--format=csv,noheader,nounits']).toString().trim().split('\n')[0]) } catch { return null } }
const server = new LlamaServer(resolve('vendor/llama/llama-server.exe'), CPU ? ['--device', 'none'] : [])
const before = memory(), begun = Date.now()
const { url, key } = await server.connect(MODEL)
const loaded = (Date.now() - begun) / 1000
const realFetch = globalThis.fetch
globalThis.fetch = (u, init) => realFetch(u, { ...init, headers: { ...init?.headers, Authorization: `Bearer ${key}` } })
const ask = async (messages, heat) => { const t = Date.now(); const text = await chat(url, 'm', messages, heat); return { text, s: (Date.now() - t) / 1000 } }
const middle = (list, at = 0.5) => [...list].sort((a, b) => a - b)[Math.floor((list.length - 1) * at)]
try {
  const lines = []
  for (const { view, m } of cases) {
    const lead = leadOf(m, view), tried = []
    for (const heat of [0.3, 0.6]) {
      const { text, s } = await ask(commentPrompt(m, view), heat)
      const said = afterLead(tidy(text), lead)
      tried.push({ said, s, fits: !!said && staysOnFacts(said, m, view) })
      if (tried.at(-1).fits) break
    }
    lines.push({ moves: view.moves.join(' '), player: view.color, verdict: m.verdict, san: m.san, lead, facts: commentPrompt(m, view)[1].content, tried })
  }
  const used = memory()
  const practice = loadPractice('content'), choices = openingChoices(practice)
  const plans = []
  for (const [request, right] of REQUESTS) {
    const { text, s } = await ask(planPrompt(request, choices, practice), 0)
    const a = readPlan(text, request, choices, practice)
    plans.push({ request, ok: !!a && !!right(a.draft, a), s, got: a })
  }
  const at = (n) => lines.filter((l) => l.tried.length >= n && l.tried[n - 1].fits).length
  const share = (n) => `${n} of ${lines.length} (${Math.round((100 * n) / lines.length)}%)`
  const times = lines.map((l) => l.tried.reduce((a, t) => a + t.s, 0))
  console.log(`${basename(MODEL)}${CPU ? ' on the processor' : ''}`)
  console.log(`  loaded in ${loaded.toFixed(1)} s, graphics memory ${before === null || CPU ? 'not measured' : `${used - before} MiB`}`)
  console.log(`  comments that keep to the facts: ${share(at(1))} at the first try, ${share(at(1) + at(2))} after the second`)
  console.log(`  seconds for a comment: ${middle(times).toFixed(1)} in the middle, ${middle(times, 0.9).toFixed(1)} for the slowest tenth`)
  console.log(`  requests understood: ${plans.filter((p) => p.ok).length} of ${plans.length}, ${middle(plans.map((p) => p.s)).toFixed(1)} s each`)
  for (const p of plans.filter((x) => !x.ok)) console.log(`    not: ${p.request} -> ${JSON.stringify(p.got)}`)
  writeFileSync(arg('out', `out/coach-${basename(MODEL, '.gguf')}${CPU ? '-cpu' : ''}.json`), JSON.stringify({ lines, plans }, null, 1))
} finally { server.stop() }
