// Questions to the coach that get their meaning from the board and from what was said before. The first ones are one conversation about
// 1. e4 d5 2. Nc3 d4, where the coach once repeated itself instead of answering.
import { afterAll, describe, expect, it } from 'vitest'
import { resolve } from 'node:path'
import { Chess } from 'chess.js'
import { answerNow } from '@shared/ask'
import { askedAbout } from '@shared/answers'
import { QUALITIES } from '@shared/review'
import { compareMoves, goOn, meaning, meantByRules, meantPrompt, readMeant, unclear } from '@shared/talk'
import { BotManager } from '../src/main/bot-manager'

// A busy computer would reach the time limit before the depth.
;(QUALITIES.normal as { ms: number }).ms = 60_000
const bots = new BotManager({ stockfish: { command: process.execPath, args: [resolve('node_modules/stockfish/bin/stockfish-19-lite-single.js')] }, maia: { maia3: '', maia2: '' }, houseWorker: '' })
afterAll(() => bots.close())
const tools = { look: (f: string) => bots.look(f), among: (f: string, m: string[]) => bots.among(f, m), several: (f: string) => bots.several(f) }
type Said = Array<{ question: string; answer: string }>
const asked = (line: string, question: string, earlier: Said = [], color: 'w' | 'b' | null = 'w') => {
  const g = new Chess()
  return { startFen: g.fen(), moves: line.split(' ').map((m) => g.move(m).lan), color, playing: false, question, earlier }
}
const LINE = 'e4 d5 Nc3 d4', QUIET = 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O'
const FORWARD = "Right but why isn't it better to move my knight forward out of danger?"
const BEST: Said = [{ question: 'whats the best move for white here?', answer: 'The best move for you is Nb1. It moves your knight out of danger. Nce2 is about as good.' }]
const reply = (x: object) => async () => JSON.stringify(x)

describe('what a question means', () => {
  it('knows which moves are meant without a model', () => {
    expect(meantByRules(asked(LINE, 'why undo the last move?', BEST))?.moves).toEqual(['Nb1'])
    expect(meantByRules(asked(LINE, FORWARD, BEST))?.moves.sort()).toEqual(['Na4', 'Nb5', 'Nd5'])
    expect(meantByRules(asked(LINE, 'should I move my knight back?'))?.moves.sort()).toEqual(['Nb1', 'Nce2'])
    expect(meantByRules(asked(LINE, 'Why?', BEST))?.moves.sort()).toEqual(['Nb1', 'Nce2'])
    // The other side's e5 is not White's e5.
    expect(meantByRules(asked(LINE, 'but why', [{ question: 'x', answer: 'Na4 is playable but a little worse. After Na4, the strongest answer is e5, which takes space in the center.' }]))?.moves).toEqual(['Na4'])
  })
  it('leaves other questions alone', () => {
    for (const s of ['why?', 'who is winning', 'is my knight in danger?', 'why did they move their knight back?', 'is Nb5 good?', 'what is a fork?']) expect(meantByRules(asked(LINE, s)), s).toBeNull()
    // It is Black's move, so nothing can be compared for White.
    expect(meantByRules(asked('e4 d5 Nc3', FORWARD, BEST))).toBeNull()
    for (const s of ['whats the best move for white here?', 'what should I play then?', 'who is winning', 'how do I get better at endgames']) expect(unclear(asked(LINE, s)), s).toBe(false)
  })
  it('takes only legal moves and real move numbers from a model', () => {
    const q = asked(LINE, 'x')
    expect(readMeant('Sure! {"now": ["Nd5", "Qh7", "nb5", 3, "Nd5"], "played": 9, "question": " y "}', q)).toEqual({ moves: ['Nd5'], aim: undefined, question: 'y' })
    expect(readMeant('{"now": [], "played": 4}', q)?.aim).toBe(4)
    expect(readMeant('{"now": [], "played": null, "question": "Why was Nb1 the best move?"}', q)?.moves).toEqual(['Nb1'])
    for (const bad of ['', 'Nb1', '{"now": [', '[]', 'null']) expect(readMeant(bad, q)?.moves ?? []).toEqual([])
    expect(meantPrompt(q)[1].content).toContain('- knight on c3: forward Na4, Nb5, Nd5; back Nce2, Nb1')
  })
  it('asks a model only when the words do not say it all, and does without it when it fails', async () => {
    let calls = 0
    const count = async () => { calls++; return '{"now": ["Nd5"], "played": null, "question": "Why not Nd5?"}' }
    expect((await meaning(asked(LINE, 'why not jump into the middle with it', BEST), count))?.moves).toEqual(['Nd5'])
    await meaning(asked(LINE, FORWARD, BEST), count)
    await meaning(asked(LINE, 'who is winning'), count)
    expect(calls).toBe(1)
    expect(await meaning(asked(LINE, 'why not jump into the middle with it'), async () => { throw new Error('gone') })).toBeNull()
    // Danger has an answer of its own.
    expect((await meaning(asked(LINE, 'is my knight in danger?'), reply({ now: ['Nb1'] })))?.moves).toEqual([])
  })
  it('never takes a question about what the opponent did for one about a move to choose', async () => {
    expect(await meaning(asked(LINE, 'why did they push that pawn?', BEST), reply({ now: ['e5'], played: null, question: 'Why not push e5?' }))).toEqual({ moves: [], aim: undefined })
  })
  it('turns to the move that a model points out', async () => {
    const q = asked(LINE, 'and my move before it?', [{ question: 'why d4', answer: 'x' }]), m = await meaning(q, reply({ now: [], played: 3, question: 'Was my move Nc3 good?' }))
    expect(m).toEqual({ moves: [], aim: 3, question: 'Was my move Nc3 good?' })
    expect(askedAbout({ ...q, ...m!, question: m!.question! })).toBe(3)
  })
})

describe('comparing the moves', { timeout: 60000 }, () => {
  const talk = async (questions: string[], line = LINE, first = BEST) => {
    const earlier = [...first]
    for (const s of questions) { const q = asked(line, s, earlier.slice(-3)); earlier.push({ question: s, answer: (await compareMoves(q, meantByRules(q)!.moves, tools))! }) }
    return earlier.slice(first.length).map((e) => e.answer)
  }
  it('answers each question of the conversation', async () => {
    const [undo, forward, why, more] = await talk(['why undo the last move?', FORWARD, 'Why?', 'Why?'])
    expect(undo).toMatch(/^Your knight on c3 is under attack: your opponent could take it with dxc3\. Nb1 does undo Nc3, and that costs time\. Still, Nb1 and Nce2 are about equally good here\./)
    // A deep search agrees: Nce2 and Nb1 are about equal, and the moves forward are a little worse.
    expect(forward).toMatch(/(Nb1|Nce2) and (Nb1|Nce2) are about equally good here\. .*Nd5.* are playable but a little worse\./)
    expect(forward).toMatch(/After Nd5, Stockfish expects c6 to attack the knight, which then has to move again, to b4\./)
    expect(why).toMatch(/^Here is how Stockfish expects the game to go on\. .*After Nd5: /)
    expect(more).toMatch(/^That is all I can say for sure/)
    expect(new Set([undo, forward, why, more]).size).toBe(4)
  })
  it('says what is wrong with a move that loses something', async () => {
    const said = await compareMoves(asked(LINE, 'what if I ignore it and push my e pawn'), ['e5'], tools)
    expect(said).toMatch(/e5 would be a (mistake|blunder)\. It lets your opponent play dxc3, taking your knight on c3/)
  })
  it('finds checkmate, and says nothing without a move', async () => {
    expect(await compareMoves(asked('e4 e5 Bc4 Nc6 Qh5 Nf6', 'why not take'), ['Qxf7#', 'Qxe5+'], tools)).toMatch(/^Qxf7# is checkmate\./)
    expect(await compareMoves(asked(LINE, 'x'), ['Qh7'], tools)).toBeNull()
  })
  it('names a move that is as good as the best one', async () => {
    expect(await answerNow(asked(LINE, 'whats the best move for white here?'), tools)).toMatch(/^The best move for you is N(b1|ce2)\. It .* N(b1|ce2) is about as good\.$/)
  })
  it('goes on instead of repeating itself about a move that was played', async () => {
    const q = asked(QUIET, 'why?', [{ question: 'why did they castle', answer: 'Your opponent played O-O, and it was a good move.' }])
    expect(await goOn(q, 'Your opponent played O-O, and it was a good move.', 12, tools.look)).toMatch(/^After O-O, Stockfish expects the game to go on with /)
    expect(await goOn(q, 'Something new.', 12, tools.look)).toBe('Something new.')
  })
})
