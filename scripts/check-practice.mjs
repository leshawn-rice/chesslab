// Checks content/practice with Stockfish: opening moves must be sound, and each position's goal must be reachable.
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { Chess } from 'chess.js'
import { parse } from 'yaml'

const depth = Number(process.argv[2]) || 18
const sf = spawn(process.execPath, ['node_modules/stockfish/bin/stockfish-19-lite-single.js'])
const lines = createInterface({ input: sf.stdout })
let score = 0, best = '', done = () => {}
lines.on('line', (l) => {
  const m = /score (cp|mate) (-?\d+)/.exec(l)
  if (m) score = m[1] === 'cp' ? +m[2] : Math.sign(+m[2]) * 10000
  if (l.startsWith('bestmove')) { best = l.split(' ')[1]; done() }
})
/** Score for the side to move, in hundredths of a pawn. */
const look = (fen, d = depth) => new Promise((r) => { done = () => r({ score, best }); sf.stdin.write(`position fen ${fen}\ngo depth ${d}\n`) })
const read = (f) => parse(readFileSync(new URL(`../content/practice/${f}.yaml`, import.meta.url), 'utf8'))
let bad = 0
const say = (ok, text) => { if (!ok) bad++; if (!ok || process.argv.includes('-v')) console.log(ok ? 'ok ' : 'BAD', text) }

// Openings take a few minutes; --positions skips them.
for (const o of process.argv.includes('--positions') ? [] : read('openings'))
  for (const line of o.lines) {
    const g = new Chess()
    for (const san of line.pgn.replace(/\{[^}]*\}/g, ' ').split(/\s+/).filter(Boolean)) {
      const mine = (g.turn() === 'w') === (o.side === 'white')
      const before = await look(g.fen())
      const bestSan = new Chess(g.fen()).move(best).san
      g.move(san)
      const loss = before.score + (await look(g.fen())).score
      say(loss <= (mine ? 60 : 90) || (!mine && o.id === 'black-open-games'), `${o.id} / ${line.name}: ${mine ? 'learner' : 'other side'} ${san} loses ${loss} (best ${bestSan})`)
    }
    const end = -(await look(g.fen())).score
    say(end > -90, `${o.id} / ${line.name}: ends at ${end} for the learner`)
  }
for (const p of read('positions')) {
  const g = new Chess(p.fen)
  if (p.moves) for (const m of p.moves.split(/\s+/)) g.move(m)
  const { score: s } = await look(g.fen(), depth + 4)
  const mine = (g.turn() === 'w') === (p.side === 'white') ? s : -s
  say(p.goal === 'win' ? mine > 150 : p.goal === 'draw' ? mine > -160 : Math.abs(mine) < 120, `${p.id}: ${p.goal}, learner's score ${mine}, ${g.turn() === (p.side === 'white' ? 'w' : 'b') ? 'learner' : 'opponent'} to move`)
}
sf.kill()
console.log(bad ? `${bad} to look at` : 'All sound')
process.exit(bad ? 1 : 0)
