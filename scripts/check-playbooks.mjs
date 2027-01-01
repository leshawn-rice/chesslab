// Checks the ready-made playbooks in content/playbooks with Stockfish: the moves to learn must be sound, and mistakes must be marked.
// Usage: node scripts/check-playbooks.mjs [playbook id ...] [--depth 18] [--jobs 4] [-v]
//   -v  lists every move, with the best one beside it
import { spawn } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { constants, setPriority } from 'node:os'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { Chess } from 'chess.js'
import { parse } from 'yaml'

const args = process.argv.slice(2)
const number = (name, usual) => { const i = args.indexOf(name); return i < 0 ? usual : Number(args.splice(i, 2)[1]) }
const depth = number('--depth', 18), jobs = number('--jobs', 4)
const v = args.indexOf('-v'), verbose = v >= 0 && !!args.splice(v, 1)
if (![depth, jobs].every((n) => Number.isInteger(n) && n > 0)) throw new Error('--depth and --jobs need a whole number')

const dir = fileURLToPath(new URL('../content/playbooks/', import.meta.url))
const books = readdirSync(dir).map((f) => parse(readFileSync(dir + f, 'utf8'))).filter((b) => !args.length || args.includes(b.id))
if (!books.length) throw new Error(`No such playbook: ${args.join(', ')}`)

/** Every move of a line with its variations, and whether it is marked as a mistake or follows one by the same side. */
function moves(line) {
  const out = [], open = []
  let at = new Chess(line.fen).fen(), before = at, off = '', last = null
  for (const [t] of line.pgn.replace(/\{[^}]*\}/g, ' ').matchAll(/[()]|\$\d+|[^\s()]+/g)) {
    if (t === '(') { open.push([at, before, off]); at = before; off = last.off; continue }
    if (t === ')') { [at, before, off] = open.pop(); continue }
    if (t[0] === '$') { if (['$2', '$4', '$6'].includes(t)) { last.marked = t; off += last.turn } continue }
    const san = t.replace(/^\d+\.+/, '')
    if (!san) continue
    const g = new Chess(at)
    before = at
    const m = g.move(san)
    last = { off, fen: at, san: m.san, after: g.fen(), turn: m.color, marked: false, wasOff: off.includes(m.color), over: g.isGameOver(), draw: g.isDraw() }
    out.push(last)
    at = last.after
  }
  return out
}

/** Looks at positions with several engines at once. */
async function lookAt(fens, depth, seen) {
  let next = 0
  await Promise.all(Array.from({ length: Math.min(jobs, fens.length) }, async () => { const sf = engine(depth); while (next < fens.length) { const f = fens[next++]; seen.set(f, await sf.look(f)) } sf.quit() }))
}

function engine(depth) {
  const sf = spawn(process.execPath, [fileURLToPath(new URL('../node_modules/stockfish/bin/stockfish-19-lite-single.js', import.meta.url))])
  setPriority(sf.pid, constants.priority.PRIORITY_LOW)
  let score = 0, done = () => {}
  createInterface({ input: sf.stdout }).on('line', (l) => {
    const m = /score (cp|mate) (-?\d+)/.exec(l)
    if (m) score = m[1] === 'cp' ? +m[2] : Math.sign(+m[2]) * (10000 - Math.abs(+m[2]))
    if (l.startsWith('bestmove')) done(l.split(' ')[1])
  })
  return { quit: () => sf.kill(), look: (fen) => new Promise((r) => { done = (best) => r({ score, best }); sf.stdin.write(`position fen ${fen}\ngo depth ${depth}\n`) }) }
}

const list = books.flatMap((b) => b.lines.flatMap((l) => moves(l).map((m) => ({ ...m, at: `${b.id} / ${l.id}`, mine: m.turn === ((l.side ?? b.group) === 'black' ? 'b' : 'w') }))))
const around = (list) => [...new Set(list.flatMap((m) => (m.over ? [m.fen] : [m.fen, m.after])))]
const seen = new Map()
await lookAt(around(list), depth, seen)

/** Beyond this, a side wins either way. */
const cap = (n) => Math.max(-900, Math.min(900, n))
/** From here on a slower win is no mistake, and the losing side may try anything. */
const WON = 250
function judge(m) {
  const { score, best } = seen.get(m.fen), then = m.over ? (m.draw ? 0 : 10000) : -seen.get(m.after).score, loss = cap(score) - cap(then)
  const ok = m.marked ? loss >= (m.marked === '$6' ? 40 : 80) : loss <= (m.mine ? 60 : 90) && (!m.mine || then > -90) || m.wasOff || then >= WON || (!m.mine && score <= -WON)
  return { ok, loss, then, best }
}
// One search can be off near the limits, so what it flags gets a deeper one.
await lookAt(around(list.filter((m) => !judge(m).ok)), depth + 5, seen)
let bad = 0
for (const m of list) {
  const { ok, loss, then, best } = judge(m)
  if (!ok) bad++
  if (!ok || verbose) console.log(`${ok ? 'ok ' : 'BAD'} ${m.at}: ${m.mine ? 'learner' : 'other side'} ${m.san}${m.marked ? ' (marked)' : ''} loses ${loss}, now ${then} (best ${new Chess(m.fen).move(best).san}) in ${m.fen}`)
}
console.log(`${list.length} moves in ${books.length} playbooks, ${bad} to look at.`)
process.exit(bad ? 1 : 0)
