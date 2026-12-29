// Looks for lesson texts that say something the board does not show. What it reports is worth reading, and not always wrong.
// - A reply named in the answer to a wrong move ("Black plays h6", "White takes the knight") that is far worse than the best one.
// - "The bishop takes back", when no bishop can, and "only traded", when a queen went for a rook.
// - "The open e-file", with a pawn on it, and "the loose queen on d7", when she is protected.
// - "The knight sits on b7" in a prompt, when it stands elsewhere, "a check on c7" that is none, and "wants to push c5" without such a move.
// - "attacks your knight", when nothing does.
// - "the bishop on b4", when no such piece stands there at any time.
// Usage: node scripts/check-claims.mjs [course-id …] [--depth 14]
import { spawn } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { cpus } from 'node:os'
import { createInterface } from 'node:readline'
import { Chess } from 'chess.js'
import { parse } from 'yaml'

const args = process.argv.slice(2), d = args.indexOf('--depth'), depth = d >= 0 ? Number(args.splice(d, 2)[1]) : 14
const dir = new URL('../content/courses/', import.meta.url)
const courses = readdirSync(dir).filter((f) => f.endsWith('.yaml')).map((f) => parse(readFileSync(new URL(f, dir), 'utf8'))).filter((c) => !args.length || args.includes(c.id))
const TYPE = { king: 'k', queen: 'q', rook: 'r', bishop: 'b', knight: 'n', pawn: 'p' }
const WORTH = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }
const PIECE = '(king|queen|rook|bishop|knight|pawn)', SAN = /^(?:[KQRBN][a-h]?[1-8]?x?[a-h][1-8]|[a-h]x[a-h][1-8]|O-O(?:-O)?|[a-h][1-8])/
/** The board of a step. `after` goes on from `fen` when there is one. */
const start = (s) => { const g = new Chess(s.fen); for (const m of (s.after ?? '').replace(/\d+\.+/g, ' ').split(/\s+/).filter(Boolean)) g.move(m); return new Chess(g.fen()) }
/** The same board with the other side to move. */
const turned = (fen) => { const f = fen.split(' '); return [f[0], f[1] === 'w' ? 'b' : 'w', f[2], '-', ...f.slice(4)].join(' ') }
const pawnOn = (fen, file) => new Chess(fen).board().flat().some((p) => p?.type === 'p' && p.square[0] === file)
const guarded = (fen, sq) => { const g = new Chess(fen), p = g.get(sq); return !p || g.attackers(sq, p.color).length > 0 }
const next = (fen) => new Chess(fen).moves({ verbose: true }).map((m) => m.after)
/** Whether a piece of `color`, of one type if given, could take a piece of type `target`. */
const hits = (fen, color, target, type) => {
  const g = new Chess(fen)
  return g.board().flat().some((p) => p && p.type === target && p.color !== color && g.attackers(p.square, color).some((q) => !type || g.get(q).type === type))
}

function engine() {
  const sf = spawn(process.execPath, ['node_modules/stockfish/bin/stockfish-19-lite-single.js'])
  let score = 0, done = () => {}
  createInterface({ input: sf.stdout }).on('line', (l) => {
    const m = /score (cp|mate) (-?\d+)/.exec(l)
    if (m) score = m[1] === 'cp' ? +m[2] : Math.sign(+m[2]) * 10000 - +m[2]
    if (l.startsWith('bestmove')) done(l.split(' ')[1])
  })
  return { quit: () => sf.kill(), look: (fen, only) => new Promise((r) => { done = (best) => r({ score, best }); sf.stdin.write(`position fen ${fen}\ngo depth ${depth}${only ? ` searchmoves ${only.join(' ')}` : ''}\n`) }) }
}

const out = [], jobs = []
/** What a text says about files and loose pieces must be so in at least one of these positions. */
const describes = (at, text, fens) => {
  for (const m of text.matchAll(/\bopen ([a-h])-file\b|\b([a-h])-file is open\b/gi)) {
    if (/half-$/.test(text.slice(0, m.index))) continue
    const file = (m[1] ?? m[2]).toLowerCase()
    if (fens.every((f) => pawnOn(f, file))) out.push(`${at}: the ${file}-file has a pawn on it | ${text}`)
  }
  for (const m of text.matchAll(new RegExp(`\\b(?:loose|unprotected) ${PIECE} on ([a-h][1-8])\\b|\\b${PIECE} on ([a-h][1-8]) (?:is|was) (?:loose|unprotected|not protected)`, 'gi'))) {
    const sq = m[2] ?? m[4]
    if (fens.every((f) => guarded(f, sq))) out.push(`${at}: ${sq} is protected or empty | ${text}`)
  }
}
for (const c of courses) for (const l of c.lessons) l.steps.forEach((s, i) => {
  if ((s.type === 'text' || s.type === 'choice') && (s.fen || s.after)) {
    const fen = start(s).fen()
    for (const t of [s.md, s.prompt, s.explain]) if (t) describes(`${c.id}/${l.id} step ${i + 1}`, t, [fen])
  }
  if (s.type !== 'move') return
  const at = `${c.id}/${l.id} step ${i + 1}`, g = start(s), me = g.turn(), them = me === 'w' ? 'b' : 'w', g0 = start(s), seen = [g.fen()]
  for (const m of s.line) { g.move(m); seen.push(g.fen()) }
  const stands = (text, fens) => {
    for (const m of text.matchAll(new RegExp(`(?:\\b(white|black|your) )?\\b${PIECE} on ([a-h][1-8])\\b`, 'gi'))) {
      // "White has taken your bishop on b4" speaks of a piece that is gone.
      if (/\b(took|taken|grabbed|eaten|put)\b[^.]*$/.test(text.slice(0, m.index))) continue
      const w = m[1]?.toLowerCase(), color = w === 'white' ? 'w' : w === 'black' ? 'b' : w ? me : null
      if (!fens.some((f) => { const p = new Chess(f).get(m[3].toLowerCase()); return p && p.type === TYPE[m[2].toLowerCase()] && (!color || p.color === color) })) out.push(`${at}: no ${m[0].trim()} | ${text}`)
    }
  }
  const later = seen.concat(seen.flatMap(next))
  for (const t of [s.prompt, s.hint, s.explain]) if (t) { stands(t, later); describes(at, t, later) }
  for (const m of s.prompt.matchAll(new RegExp(`\\battack(?:s|ed) your ${PIECE}(?: with (?:a|the) ${PIECE})?`, 'gi')))
    if (!hits(seen[0], them, TYPE[m[1].toLowerCase()], m[2] && TYPE[m[2].toLowerCase()])) out.push(`${at}: nothing ${m[0]} | ${s.prompt}`)
  for (const m of s.prompt.matchAll(new RegExp(`\\b${PIECE} (?:sits|stands|is) on ([a-h][1-8])\\b`, 'gi')))
    if (g0.get(m[2])?.type !== TYPE[m[1].toLowerCase()]) out.push(`${at}: no ${m[0]} | ${s.prompt}`)
  for (const m of s.prompt.matchAll(new RegExp(`\\b${PIECE} (?:wants to come|wants to go|is coming|is going) to ([a-h][1-8])\\b`, 'gi')))
    if (g0.get(m[2])?.type === TYPE[m[1].toLowerCase()]) out.push(`${at}: ${m[1]} is on ${m[2]} already | ${s.prompt}`)
  const moves = [seen[0], turned(seen[0])].flatMap((f) => { try { return new Chess(f).moves({ verbose: true }) } catch { return [] } })
  for (const m of s.prompt.matchAll(/(?<!given a )\bcheck on ([a-h][1-8])\b/gi)) if (!moves.some((x) => x.to === m[1] && /[+#]/.test(x.san))) out.push(`${at}: no ${m[0]} | ${s.prompt}`)
  for (const m of s.prompt.matchAll(/\b(?:wants|would like|threatens|plans) to (?:push|play) ([a-h][1-8])\b/gi)) if (!moves.some((x) => x.san.replace(/[+#]/, '') === m[1])) out.push(`${at}: ${m[1]} is not possible | ${s.prompt}`)
  for (const [san, text] of Object.entries(s.wrong ?? {})) {
    const h = start(s); h.move(san)
    const fen = h.fen(), near = [fen, ...next(fen)]
    stands(text, seen.concat(near, near.slice(1).flatMap(next)))
    // "The bishop takes back" needs a capture, and a bishop that reaches the square. "Only traded" needs even material after it.
    const last = h.history({ verbose: true }).at(-1), back = next(fen).length ? h.moves({ verbose: true }).filter((m) => m.to === last.to && m.captured) : []
    for (const m of text.matchAll(new RegExp(`\\b${PIECE} takes back`, 'gi'))) if (last.captured && !back.some((x) => x.piece === TYPE[m[1].toLowerCase()])) out.push(`${at} ${san}: no ${m[1]} can take back | ${text}`)
    if (/only traded/.test(text) && last.captured && back.length && Math.abs(WORTH[last.captured] - WORTH[last.piece]) > 1) out.push(`${at} ${san}: the trade is not even | ${text}`)
    const legal = h.moves({ verbose: true }), who = them === 'w' ? 'White' : 'Black'
    const named = new RegExp(`\\b(?:${who}(?: just| simply)? (?:plays|answers with|answers|replies)) (\\S+)`).exec(text)
    const takes = new RegExp(`\\b${who} (?:can |just |simply )*takes? (?:the|your) ${PIECE}\\b`).exec(text)
    const only = named && SAN.test(named[1]) ? legal.filter((m) => m.san.replace(/[+#]/, '') === SAN.exec(named[1])[0]) : takes ? legal.filter((m) => m.captured === TYPE[takes[1]]) : null
    if (!only) continue
    if (!only.length) { out.push(`${at} ${san}: that reply is not possible | ${text}`); continue }
    jobs.push(async (look) => {
      const best = await look(fen), said = await look(fen, only.map((m) => m.lan))
      if (best.score - said.score > 150) out.push(`${at} ${san}: ${new Chess(fen).move(best.best).san} (${best.score}) is much better than the reply it names (${said.score}) | ${text}`)
    })
  }
})
await Promise.all(Array.from({ length: Math.max(1, Math.min(4, cpus().length - 2)) }, async () => { const e = engine(); while (jobs.length) await jobs.shift()(e.look); e.quit() }))
console.log(out.sort().join('\n') || 'Nothing to look at')
