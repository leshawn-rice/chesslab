// Asks Stockfish whether the answers in the interactive lessons are really good moves.
// Usage: node scripts/check-lessons.mjs [course-id ...] [--depth 16]
// In a lesson with an objective, a wrong move must be clearly worse, and an exercise that many moves solve is reported,
// because the learner can get through it without the idea.
// The unit tests only prove that moves are legal; this looks at whether they are right.
import { spawn } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { cpus } from 'node:os'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { Chess } from 'chess.js'
import { parse } from 'yaml'
import { checkCourse, CourseSchema, readGame } from '../src/shared/content.ts'

const args = process.argv.slice(2)
const d = args.indexOf('--depth')
const depth = d >= 0 ? Number(args.splice(d, 2)[1]) : 16
const root = new URL('..', import.meta.url)
/** One Stockfish process. evaluate() gives centipawns for the side to move, with mates near 100000. */
function engine() {
  const sf = spawn(process.execPath, [fileURLToPath(new URL('node_modules/stockfish/bin/stockfish-19-lite-single.js', root))])
  const lines = createInterface({ input: sf.stdout })
  const send = (s) => sf.stdin.write(s + '\n')
  return {
    quit: () => sf.kill(),
    evaluate: (fen, only) => new Promise((resolve) => {
      let score = 0, pv = ''
      const on = (l) => {
        const m = / score (cp|mate) (-?\d+)\b(?! \w+bound).*? pv (.+)/.exec(l)
        if (m) { score = m[1] === 'cp' ? +m[2] : (m[2] > 0 ? 100000 : -100000) - m[2] * 100; pv = m[3] }
        if (l.startsWith('bestmove')) { lines.off('line', on); resolve({ score, pv }) }
      }
      lines.on('line', on)
      send(`position fen ${fen}`)
      send(`go depth ${depth} movetime 3000${only ? ` searchmoves ${only}` : ''}`)
    })
  }
}
const san = (fen, pv, n = 5) => { const g = new Chess(fen); return pv.split(' ').slice(0, n).map((u) => g.move(u).san).join(' ') }
const show = (s) => (Math.abs(s) > 50000 ? `${s > 0 ? '' : '-'}mate` : (s / 100).toFixed(1))
/** How much of the win is given away. Big leads count for less, as they do for people. */
const chance = (s) => 100 / (1 + Math.exp(-0.00368 * Math.max(-2000, Math.min(2000, s))))

const found = []
const flag = (at, text) => found.push(`${at}\n    ${text}`)
const jobs = []
for (const f of readdirSync(new URL('content/courses/', root)).filter((n) => n.endsWith('.yaml'))) {
  const id = f.replace('.yaml', '')
  if (args.length ? !args.includes(id) : id.startsWith('video-')) continue
  try {
    const course = CourseSchema.parse(parse(readFileSync(new URL(`content/courses/${f}`, root), 'utf8')))
    for (const e of checkCourse(course)) flag(id, e)
    for (const lesson of course.lessons) lesson.steps.forEach((s, i) => {
      const at = `${id}/${lesson.id} step ${i + 1}`
      if (s.type !== 'game') return jobs.push({ at, s, strict: !!lesson.objective })
      // Each "What would you play?" in a master game is checked like a lesson's move.
      for (const q of readGame(s).stops) if (q.ask === 'move') jobs.push({ at: `${at}, ${q.at}`, s: { ...q, type: 'move', fen: q.played.before, line: [q.played.san] } })
    })
  } catch (e) { flag(id, e.message) }
}

async function checkStep({ at, s, strict }, evaluate) {
  try {
    if (s.type === 'play') {
      const { score } = await evaluate(s.fen)
      if (s.goal === 'draw' ? Math.abs(score) > 150 : score < 300) flag(at, `play goal ${s.goal}, but the position is ${show(score)}  ${s.fen}`)
    }
    if (s.type !== 'move') return
    const g = new Chess(s.fen)
    for (const [ply, m] of s.line.entries()) {
      const fen = g.fen()
      const best = await evaluate(fen)
      const uci = (x) => { const v = new Chess(fen).move(x); return v.from + v.to + (v.promotion ?? '') }
      const lost = async (x) => { if (best.pv.split(' ')[0] === uci(x)) return { r: best, drop: 0 }; const r = await evaluate(fen, uci(x)); return { r, drop: chance(best.score) - chance(r.score) } }
      const mine = await lost(m)
      // An opponent's reply may be a natural mistake, so only a real blunder there is worth a look.
      if (mine.drop > (ply % 2 ? 25 : 6) && !s.human) flag(at, `${ply % 2 ? 'reply' : 'answer'} ${m} ${show(mine.r.score)}, best ${show(best.score)} ${san(fen, best.pv)}  ${fen}`)
      if (ply === 0) {
        const named = [...s.accept, ...(s.good ?? [])]
        for (const a of named) { const x = await lost(a); if (x.drop > 6) flag(at, `accepted ${a} ${show(x.r.score)}, best ${show(best.score)}`) }
        for (const w of Object.keys(s.wrong)) { const x = await lost(w); if (x.drop < (strict ? 8 : 4)) flag(at, `"wrong" ${w} ${show(x.r.score)} is ${x.drop < 4 ? 'as good as' : 'not clearly worse than'} ${m} ${show(mine.r.score)}`) }
        if (strict && !s.only) {
          // Take away the answers one by one. If a fourth other move is still as good, the position does not test much.
          let left = g.moves({ verbose: true }).filter((v) => v.san !== m && !named.includes(v.san)).map((v) => v.from + v.to + (v.promotion ?? '')), as = []
          while (left.length && as.length < 4) {
            const next = await evaluate(fen, left.join(' '))
            if (chance(best.score) - chance(next.score) > 4) break
            as.push(san(fen, next.pv, 1)); left = left.filter((u) => u !== next.pv.split(' ')[0])
          }
          if (as.length) flag(at, `${as.length > 3 ? 'solved without its idea' : 'could be accepted'}: ${as.join(', ')} as good as ${m} ${show(mine.r.score)}`)
        }
        if (s.only) {
          const rest = new Chess(fen).moves({ verbose: true }).filter((v) => v.san !== m && !named.includes(v.san)).map((v) => v.from + v.to + (v.promotion ?? ''))
          if (rest.length) { const second = await evaluate(fen, rest.join(' ')); if (chance(mine.r.score) - chance(second.score) < 6) flag(at, `another move is as good: ${san(fen, second.pv)} ${show(second.score)} against ${m} ${show(mine.r.score)}`) }
        }
      }
      g.move(m)
    }
  } catch (e) { flag(at, e.message) }
}

const total = jobs.length
await Promise.all(Array.from({ length: Math.max(1, Math.min(10, cpus().length >> 1)) }, async () => {
  const sf = engine()
  for (let job; (job = jobs.shift());) await checkStep(job, sf.evaluate)
  sf.quit()
}))
console.log(found.sort().join('\n'))
console.log(`${total} steps checked, ${found.length} to look at`)
