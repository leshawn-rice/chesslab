// Asks Stockfish whether the answers in the interactive lessons are really good moves.
// Usage: node scripts/check-lessons.mjs [course-id ...] [--depth 18]
// The unit tests only prove that moves are legal; this looks at whether they are right.
import { spawn } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { Chess } from 'chess.js'
import { parse } from 'yaml'
import { checkCourse, CourseSchema } from '../src/shared/content.ts'

const args = process.argv.slice(2)
const d = args.indexOf('--depth')
const depth = d >= 0 ? Number(args.splice(d, 2)[1]) : 18
const root = new URL('..', import.meta.url)
const sf = spawn(process.execPath, [fileURLToPath(new URL('node_modules/stockfish/bin/stockfish-19-lite-single.js', root))])
const lines = createInterface({ input: sf.stdout })
const send = (s) => sf.stdin.write(s + '\n')
/** Score in centipawns for the side to move, with mates near 100000. */
const evaluate = (fen, only) => new Promise((resolve) => {
  let score = 0, pv = ''
  const on = (l) => {
    const m = / score (cp|mate) (-?\d+).*? pv (.+)/.exec(l)
    if (m && !/bound/.test(l)) { score = m[1] === 'cp' ? +m[2] : (m[2] > 0 ? 100000 : -100000) - m[2] * 100; pv = m[3] }
    if (l.startsWith('bestmove')) { lines.off('line', on); resolve({ score, pv }) }
  }
  lines.on('line', on)
  send(`position fen ${fen}`)
  send(`go depth ${depth}${only ? ` searchmoves ${only}` : ''}`)
})
const san = (fen, pv, n = 5) => { const g = new Chess(fen); return pv.split(' ').slice(0, n).map((u) => g.move(u).san).join(' ') }
const show = (s) => (Math.abs(s) > 50000 ? `${s > 0 ? '' : '-'}mate` : (s / 100).toFixed(1))
/** How much of the win is given away. Big leads count for less, as they do for people. */
const chance = (s) => 100 / (1 + Math.exp(-0.00368 * Math.max(-2000, Math.min(2000, s))))

let flagged = 0
const flag = (at, text) => { flagged++; console.log(`${at}\n    ${text}`) }
for (const f of readdirSync(new URL('content/courses/', root)).filter((n) => n.endsWith('.yaml'))) {
  const id = f.replace('.yaml', '')
  if (args.length ? !args.includes(id) : id.startsWith('video-')) continue
  const course = CourseSchema.parse(parse(readFileSync(new URL(`content/courses/${f}`, root), 'utf8')))
  for (const e of checkCourse(course)) flag(id, e)
  for (const lesson of course.lessons)
    for (const [i, s] of lesson.steps.entries()) {
      const at = `${id}/${lesson.id} step ${i + 1}`
      try {
        if (s.type === 'play') {
          const { score } = await evaluate(s.fen)
          if (s.goal === 'draw' ? Math.abs(score) > 150 : score < 300) flag(at, `play goal ${s.goal}, but the position is ${show(score)}  ${s.fen}`)
        }
        if (s.type !== 'move') continue
        const g = new Chess(s.fen)
        for (const [ply, m] of s.line.entries()) {
          const fen = g.fen()
          const best = await evaluate(fen)
          const uci = (x) => { const v = new Chess(fen).move(x); return v.from + v.to + (v.promotion ?? '') }
          const lost = async (x) => { const r = await evaluate(fen, uci(x)); return { r, drop: chance(best.score) - chance(r.score) } }
          const mine = await lost(m)
          // An opponent's reply may be a natural mistake, so only a real blunder there is worth a look.
          if (mine.drop > (ply % 2 ? 25 : 6)) flag(at, `${ply % 2 ? 'reply' : 'answer'} ${m} ${show(mine.r.score)}, best ${show(best.score)} ${san(fen, best.pv)}  ${fen}`)
          if (ply === 0) {
            for (const a of s.accept) { const x = await lost(a); if (x.drop > 6) flag(at, `accepted ${a} ${show(x.r.score)}, best ${show(best.score)}`) }
            for (const w of Object.keys(s.wrong)) { const x = await lost(w); if (x.drop < 4) flag(at, `"wrong" ${w} ${show(x.r.score)} is as good as ${m} ${show(mine.r.score)}`) }
            if (s.only) {
              const rest = new Chess(fen).moves({ verbose: true }).filter((v) => v.san !== m && !s.accept.includes(v.san)).map((v) => v.from + v.to + (v.promotion ?? ''))
              if (rest.length) { const second = await evaluate(fen, rest.join(' ')); if (chance(mine.r.score) - chance(second.score) < 6) flag(at, `another move is as good: ${san(fen, second.pv)} ${show(second.score)} against ${m} ${show(mine.r.score)}`) }
            }
          }
          g.move(m)
        }
      } catch (e) { flag(at, e.message) }
    }
  console.log(`checked ${id}`)
}
console.log(flagged ? `${flagged} to look at` : 'All good.')
sf.kill()
