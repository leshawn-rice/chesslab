// Checks the positions in content/practice/opening-ideas.yaml with Stockfish.
// An idea is worth knowing without winning anything, so other moves may be as good.
// Usage: node scripts/check-opening-ideas.mjs [opening id]
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { Chess } from 'chess.js'
import { parse } from 'yaml'

const DEPTH = 18
const read = (f) => parse(readFileSync(new URL(`../content/practice/${f}.yaml`, import.meta.url), 'utf8'))
const side = Object.fromEntries(read('openings').map((o) => [o.id, o.side[0]]))
const sf = spawn(process.execPath, ['node_modules/stockfish/bin/stockfish-19-lite-single.js'])
let lines = {}, done = () => {}
createInterface({ input: sf.stdout }).on('line', (l) => {
  const m = / multipv (\d+) .*?score (cp|mate) (-?\d+).* pv (.+)/.exec(l)
  if (m) lines[m[1]] = { cp: m[2] === 'cp' ? +m[3] : Math.sign(+m[3]) * 10000 - +m[3], pv: m[4].split(' ') }
  if (l.startsWith('bestmove')) done(Object.values(lines))
})
const look = (fen, moves) => new Promise((r) => { lines = {}; done = r; sf.stdin.write(`setoption name MultiPV value ${moves ? 1 : 3}\nposition fen ${fen}\ngo depth ${DEPTH}${moves ? ` searchmoves ${moves}` : ''}\n`) })
const sans = (fen, pv) => { const g = new Chess(fen); return pv.slice(0, 6).map((m) => g.move(m).san).join(' ') }

let bad = 0
for (const o of read('opening-ideas')) {
  if (process.argv[2] && process.argv[2] !== o.id) continue
  for (const s of o.spots) {
    const say = (t) => { bad++; console.log(`${o.id} / ${s.name}: ${t}`) }
    try {
      const g = new Chess()
      for (const m of s.play.split(' ')) g.move(m)
      if (g.turn() !== side[o.id]) { say('it is not the learner\'s turn'); continue }
      const start = g.fen()
      for (const [i, m] of s.find.split(' ').entries()) {
        const fen = g.fen(), top = await look(fen)
        const lan = g.move(m).lan
        const mine = top.find((t) => t.pv[0] === lan) ?? (await look(fen, lan))[0]
        const other = top.find((t) => t.pv[0] !== lan)
        const tops = top.map((t) => `${sans(fen, t.pv)} (${t.cp})`).join(' | ')
        if (i % 2 === 0 && top[0].cp - mine.cp > 40) say(`${m} (${mine.cp}) is not best: ${tops}`)
        else if (i % 2 === 0 && !['danger', 'idea'].includes(s.kind) && other && mine.cp < 9000 && mine.cp - other.cp < 50) say(`${m} (${mine.cp}) is not the only good move: ${tops}`)
        else if (i === 0 && !['danger', 'idea'].includes(s.kind) && mine.cp < 50) say(`${m} wins little (${mine.cp}): ${tops}`)
      }
      if (s.wrong) {
        const top = await look(start), w = (await look(start, new Chess(start).move(s.wrong).lan))[0]
        if (top[0].cp - w.cp < 90) say(`${s.wrong} (${w.cp}) is not so bad: ${top.map((t) => `${sans(start, t.pv)} (${t.cp})`).join(' | ')}`)
        else console.log(`  ${o.id} / ${s.name}: ${s.wrong} loses ${top[0].cp - w.cp}: ${sans(start, w.pv)}`)
      }
    } catch (e) { say(e.message) }
  }
}
console.log(bad ? `${bad} to look at` : '0 to look at')
sf.kill()
process.exit(bad ? 1 : 0)
