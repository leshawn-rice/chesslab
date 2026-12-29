// Every small ending in the lessons and the practice positions, checked against exact results.
// Endings with 5 pieces are checked too when CHESSLAB_TABLES names a folder with those tables.
import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { Chess } from 'chess.js'
import { parse } from 'yaml'
import { Tablebase } from '../src/main/tablebase'
import { CourseSchema, readGame } from '../src/shared/content'
import { PositionSchema, setUp } from '../src/shared/practice'
import { inTables, slip } from '../src/shared/tablebase'

const extra = process.env.CHESSLAB_TABLES
const tb = new Tablebase(['content/tablebases', ...(extra ? [extra] : [])])
const most = extra ? 5 : 4
const read = (f: string) => parse(readFileSync(f, 'utf8'))
const courses = readdirSync('content/courses').filter((f) => !f.startsWith('video-')).map((f) => CourseSchema.parse(read(`content/courses/${f}`)))

/** What is wrong with a question to be answered by a move. For beginners, a "wrong" move may simply be a slower win, so that is checked only when strict. */
function faults(at: string, strict: boolean, s: { fen: string; line: string[]; accept: string[]; good?: string[]; only: boolean; wrong: Record<string, string> }): string[] {
  const out: string[] = [], g = new Chess(s.fen)
  s.line.forEach((san, ply) => {
    const fen = g.fen(), table = inTables(fen, most) ? tb.look(fen) : null
    if (table) {
      const does = (m: string) => { const x = table.moves.find((t) => t.san === m); return x ? slip(table.wdl, x.wdl) : 'missing' }
      // The other side may go wrong in a lesson, and a lost side has nothing to give away.
      if (ply % 2 === 0) {
        if (does(san) !== 'same') out.push(`${at}: ${san} (${does(san)}) in ${fen}`)
        if (table.wdl === -2) out.push(`${at}: the learner is lost in ${fen}`)
      }
      if (ply === 0) {
        for (const a of [...s.accept, ...(s.good ?? [])]) if (does(a) !== 'same') out.push(`${at}: accepts ${a} (${does(a)})`)
        if (strict) for (const w of Object.keys(s.wrong)) if (does(w) === 'same') out.push(`${at}: calls ${w} wrong, but it keeps the result`)
        const others = table.moves.filter((m) => slip(table.wdl, m.wdl) === 'same' && m.san !== san && !s.accept.includes(m.san) && !s.good?.includes(m.san)).map((m) => m.san)
        if (s.only && others.length) out.push(`${at}: says only ${san}, but ${others.join(', ')} also keep the result`)
      }
    }
    g.move(san)
  })
  return out
}

describe('goals of small endings match the exact results', () => {
  it('in the lessons', () => {
    const wrong = courses.flatMap((c) => c.lessons.flatMap((l) => l.steps.flatMap((s, i) => {
      const at = `${l.id} step ${i + 1}`
      if (s.type === 'move') return faults(at, c.area === 'endgames', s)
      if (s.type === 'game') return readGame(s).stops.filter((q) => q.ask === 'move' && !q.human).flatMap((q) => faults(`${at} ${q.at}`, true, { ...q, fen: q.played.before, line: [q.played.san] }))
      if (s.type === 'play' && inTables(s.fen, most)) return tb.wdl(s.fen) === (s.goal === 'draw' ? 0 : 2) ? [] : [`${at}: ${s.goal}, but the result is ${tb.wdl(s.fen)}`]
      return []
    })))
    expect(wrong).toEqual([])
  })
  it('in the practice positions', () => {
    const wrong = (read('content/practice/positions.yaml') as unknown[]).map((p) => PositionSchema.parse(p)).flatMap((p) => {
      const { fen } = setUp(p)
      if (!inTables(fen, most) || p.goal === 'play') return []
      const found = tb.wdl(fen)
      if (found === null) return [] // The folder may not have every table.
      const wdl = found * (fen.split(' ')[1] === p.side[0] ? 1 : -1)
      return wdl === (p.goal === 'win' ? 2 : 0) ? [] : [`${p.id}: ${p.goal}, but the result is ${wdl}`]
    })
    expect(wrong).toEqual([])
  })
})
