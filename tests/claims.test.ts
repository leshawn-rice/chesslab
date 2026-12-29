import { readFileSync } from 'node:fs'
import { Chess, type Color } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { answerNow, type Tools } from '@shared/ask'
import { momentOf, staysOnFacts } from '@shared/coach'
import { openSubject, pawnFacts } from '@shared/open-subjects'
import type { Evaluation } from '@shared/review'

// Sentences about eleven positions that sound right. Most are wrong or cannot be known, and the coach may not show those.
interface Position { id: string; startFen: string; line: string; color: Color; evals: [Evaluation, Evaluation]; cases: Array<[string, string]> }
const positions = JSON.parse(readFileSync('tests/fixtures/coach-claims.json', 'utf8')) as Position[]

describe("claims in the model's words", () => {
  it.each(positions)('keeps only what is known: $id', ({ startFen, line, color, evals, cases }) => {
    const g = new Chess(startFen), moves = line.split(' ').map((m) => g.move(m).lan)
    const view = { startFen, moves, color, playing: false }, m = momentOf(view, ...evals)
    for (const [kind, text] of cases) expect(staysOnFacts(text, m, view), text).toBe(kind === 'true')
  })
})

describe('subjects ChessLab does not work out', () => {
  const start = new Chess().fen(), me = { color: 'w' as const, playing: false }
  it.each(['does this move weaken my king and why', 'why is my king unsafe', 'what is my long-term plan', 'which is my worst piece', 'is my bishop better than their knight', 'who controls more space', 'do I have a weak square', 'who has the initiative', 'did that weaken my kingside', 'does this open the king side', 'is my king position ok', 'who has the better pieces', 'is my bishop bad', 'what should my strategy be', 'am i behind in development'])('says so: %s', (q) => expect(openSubject(q, start, me)).toMatch(/^I cannot/))
  it.each(['is my king safe', 'why was that bad', 'what should I play', 'can they take my knight', 'is it weak to play on the kingside', 'what is the best plan', 'is my bishop on c4 safe', 'is the d file open'])('does not say so: %s', (q) => expect(openSubject(q, start, me)).toBeNull())
  it('names doubled, isolated and passed pawns, and nothing else about the structure', () => {
    expect(pawnFacts(start, me)).toBe('Neither side has doubled, isolated or passed pawns. I cannot judge the pawn structure beyond that.')
    expect(pawnFacts('4k3/pp6/8/8/8/2P5/2P4P/4K3 w - - 0 1', me)).toBe("Your pawns on c2 and c3 are doubled. Your pawns on c2, c3 and h2 are isolated, with no pawn on the files beside them. Your pawn on h2 is passed. Your opponent's pawn on a7 is passed. I cannot judge how much that matters here.")
  })
  it('puts it before what is known, instead of "I am not sure what you mean"', async () => {
    const tools: Tools = { look: async () => ({ cp: 20, best: 'e2e4' }), among: async (_, m) => m[0], known: () => false }
    const said = await answerNow({ startFen: start, moves: [], ...me, question: 'is my king weak', earlier: [] }, tools)
    expect(said).toMatch(/^I cannot judge how weak a king is\. .*The best move for you is e4/)
    expect(said).not.toContain('not sure what you mean')
  })
})

it('has a piece take from where it stands', () => {
  // The rook on a8 can take the knight on a5.
  const fen = 'r5k1/5ppp/8/8/8/1N6/5PPP/6K1 w - - 0 1', g = new Chess(fen), view = { startFen: fen, moves: [g.move('Na5').lan], color: 'w' as const, playing: false }
  const m = momentOf(view, { cp: -200, best: 'b3d4' }, { cp: -500, best: 'a8a5' })
  for (const [ok, text] of [[true, 'That lets your opponent take your knight on a5 with their rook.'], [false, 'That lets your opponent take your knight on a5 with their rook on a5.'], [false, "Your opponent's rook on a5 can take your knight."]] as const) expect(staysOnFacts(text, m, view), text).toBe(ok)
})
