// Questions to the coach that get their meaning from the board and from what was said before. The first ones are one conversation about
// 1. e4 d5 2. Nc3 d4, where the coach once repeated itself instead of answering.
import { afterAll, describe, expect, it } from 'vitest'
import { resolve } from 'node:path'
import { Chess } from 'chess.js'
import { answerNow } from '@shared/ask'
import { askedAbout } from '@shared/answers'
import type { Earlier } from '@shared/coach'
import { QUALITIES } from '@shared/review'
import { compareMoves, goOn, meaning, meantByRules, meantPrompt, pastMove, readMeant, unclear } from '@shared/talk'
import { BotManager } from '../src/main/bot-manager'

// A busy computer would reach the time limit before the depth.
;(QUALITIES.normal as { ms: number }).ms = 60_000
const bots = new BotManager({ stockfish: { command: process.execPath, args: [resolve('node_modules/stockfish/bin/stockfish-19-lite-single.js')] }, maia: { maia3: '', maia2: '' }, houseWorker: '' })
afterAll(() => bots.close())
const tools = { look: (f: string) => bots.look(f), among: (f: string, m: string[]) => bots.among(f, m), several: (f: string) => bots.several(f) }
type Said = Earlier[]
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
    expect(await meaning(asked(LINE, 'is my knight in danger?'), reply({ now: ['Nb1'] }))).toBeNull()
  })
  it('never takes a question about what the opponent did for one about a move to choose', async () => {
    expect(await meaning(asked(LINE, 'why did they push that pawn?', BEST), reply({ now: ['e5'], played: null, question: 'Why not push e5?' }))).toEqual({ moves: [], aim: 4 })
  })
  it('turns to the move that a model points out', async () => {
    const q = asked(LINE, 'and my move before it?', [{ question: 'why d4', answer: 'x' }]), m = await meaning(q, reply({ now: [], played: 3, question: 'Was my move Nc3 good?' }))
    expect(m).toEqual({ moves: [], aim: 3, question: 'Was my move Nc3 good?' })
    expect(askedAbout({ ...q, ...m!, question: m!.question! })).toBe(3)
  })
})

describe('what is not a choice of moves', () => {
  const WON = 'e4 e5 Nf3 Nc6 Nxe5 Nxe5 Nc3 Nf6', H4 = 'e4 e5 Nf3 Nc6 h4 Nf6'
  it('does not take other uses of back and ahead for directions', () => {
    for (const s of ['Can I win my knight back?', 'How can I get my knight back?', 'Should I trade my queen when I am ahead?', 'Should I trade knights when ahead?', 'Should I move my queen when I am ahead?', "Why can't Black's knight move back?", 'Can the enemy knight go back?', 'Is my advanced knight good?', 'why did I move my knight back?']) expect(meantByRules(asked(WON, s)), s).toBeNull()
    for (const s of ['Should I bring my knight back?', "why isn't it better for White to move the knight back", 'should I retreat my knight?']) expect(meantByRules(asked(WON, s))?.moves.sort(), s).toEqual(['Nb1', 'Ne2'])
    expect(meantByRules(asked(LINE, 'should I advance my knight?'))?.moves.sort()).toEqual(['Na4', 'Nb5', 'Nd5'])
  })
  it('forgets advice from another position', async () => {
    const q = asked(H4, 'why?', [{ question: 'what should I play', answer: 'The best move for you is d4.', elsewhere: true }])
    expect(meantByRules(q)).toBeNull()
    expect(unclear(q)).toBe(false)
    expect(meantPrompt(q)[1].content).not.toContain('best move for you is d4')
  })
  it('stays with a move that was played', () => {
    const first = asked(H4, 'Was my last move good?'), answer = 'You played h4, and it was an inaccuracy. You should have played Bb5 instead.'
    expect(pastMove(first, answer)).toBe(5)
    expect(meantByRules(asked(H4, 'why?', [{ question: first.question, answer, about: 5 }]))).toEqual({ moves: [], aim: 5 })
    expect(pastMove(asked(H4, 'what should I play?'), 'The best move for you is Bb5. It brings your bishop into the game.')).toBeUndefined()
  })
  it('takes the move from the answer when the answer picked it', () => {
    const WRONG = 'e4 e5 Nf3 Nc6 Nxe5 Nxe5 d4 Ng6 Bc4 Nf6', said = 'Your biggest mistake came on move 3, when you played Nxe5. It was a blunder. It let your opponent play Nxe5, taking your knight on e5.', q = asked(WRONG, 'What was my biggest mistake?')
    expect(pastMove(q, said)).toBe(5)
    expect(meantByRules(asked(WRONG, 'why?', [{ question: q.question, answer: said, about: 5 }]))).toEqual({ moves: [], aim: 5 })
    // Nxe5 was played by both sides on move 3.
    for (const s of ['It started on move 3, with your move Nxe5.', 'The turning point was Nxe5 by you on move 3, a blunder.']) expect(pastMove(asked(WRONG, 'Where did I go wrong?'), s), s).toBe(5)
    for (const s of ["It started on move 3, with your opponent's move Nxe5.", 'The turning point was Nxe5 by your opponent on move 3, a blunder.', "It started on move 3, with Black's move Nxe5."]) expect(pastMove(asked(WRONG, 'Where did I go wrong?'), s), s).toBe(6)
    expect(pastMove(asked(WRONG, 'Where did I go wrong?'), 'You made two mistakes. The most costly was Nxe5 on move 3.')).toBe(5)
    expect(pastMove(asked(WRONG, 'Where did my opponent go wrong?'), 'The most costly was Nxe5 on move 3.')).toBe(6)
    // The same question at the start of a review, before any move is on the board.
    expect(pastMove({ ...q, moves: [], game: { moves: q.moves, result: '1-0', ending: null, from: 0, evals: null } }, said)).toBe(5)
    expect(pastMove(asked(QUIET + ' h3 h6', 'Was it good to castle?'), 'Yes. Castling on move 6 was a good move. It put your king in a safer place.')).toBe(11)
    expect(pastMove(asked(QUIET, 'was that good'), 'You played Qh5, and it was a mistake.')).toBeUndefined()
  })
  it('knows who played a move, also when another sentence says whose turn it is', () => {
    const q = asked(QUIET + ' h3 h6', 'what now')
    expect(pastMove(q, 'It is your move. Your opponent played h6, which stops Ng5.')).toBe(q.moves.length)
    expect(pastMove(q, 'You played h3, a good move.')).toBe(q.moves.length - 1)
    expect(pastMove(q, 'It is your move. They played h6.')).toBe(q.moves.length)
  })
  it('does not judge a move now that was better back then', async () => {
    const q = asked('e4 e5 Nf3 Nc6 h4 Nf6', 'why?', [{ question: 'was that good', answer: 'Bb5 was better.' }])
    expect(meantByRules(q)).toBeNull()
    expect((await meaning(q, reply({ now: ['Bb5'], played: 5 })))).toMatchObject({ moves: [], aim: 5 })
  })
  it('explains the move that the coach commented on last', () => {
    expect(meantByRules({ ...asked('e4 e5 Nf3 Nc6 h4 Nf6', 'why?', [{ question: 'x', answer: 'The best move for you is d4.', elsewhere: true }]), commented: 5 })).toEqual({ moves: [], aim: 5 })
  })
  it('does not take a target for the piece that moved', async () => {
    expect((await meaning(asked('e4 e5 Nf3 Nc6 Bc4 Bb4 c3 Ba5 O-O b5', 'Why did they attack my bishop?'), reply({ now: [], played: null })))?.aim).toBeUndefined()
    for (const s of ['Can I play a move that wins my knight back?', 'Could I come back from being a knight down?']) expect(meantByRules(asked('e4 e5 Nf3 Nc6 Nxe5 Nxe5 Nc3 Nf6', s)), s).toBeNull()
  })
  it('never compares moves of the other side', async () => {
    const m = await meaning(asked('e4 e5 Nf3 Nf6 Bc4 Bc5 h3', "why didn't I castle?"), reply({ now: ['O-O'], played: null }))
    expect(m?.moves).toEqual([])
    expect((await meaning(asked('e4 e5 Nf3 Nf6 Bc4 Bc5 h3', 'what about the other side'), reply({ now: ['O-O'] })))?.moves).toEqual([])
  })
  it('knows whose move was meant', async () => {
    const coach = { ...asked(LINE, 'why did you push that pawn?'), playing: true }
    expect(await meaning(coach, reply({ now: ['e5'], played: null }))).toEqual({ moves: [], aim: 4 })
    expect((await meaning(asked(LINE, 'Why did they push that pawn?'), reply({ now: [], played: 1 })))?.aim).toBe(4)
    expect((await meaning(asked(QUIET + ' h3 h6', 'did I castle too early'), reply({ now: [], played: null })))?.aim).toBe(11)
    // "Why did you suggest that?" is about advice.
    expect((await meaning(asked(LINE, 'why did you suggest that knight move', BEST), reply({ now: ['Nb1'] })))?.moves).toEqual(['Nb1'])
  })
  it('does not wait for a model to say what is in danger', () => {
    expect(unclear(asked(LINE, 'is my knight in danger?'))).toBe(false)
    expect(unclear(asked(LINE, 'why is my knight in danger?'))).toBe(true)
  })
})

describe('comparing the moves', { timeout: 120_000 }, () => {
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
  it('does not call a move the best when one of another piece is as good', async () => {
    const g = new Chess(), scores: Record<string, number> = { Bb3: 40, h3: 38, Bb5: 0, Bd5: -10 }
    for (const m of QUIET.split(' ')) g.move(m)
    const at = new Map(g.moves({ verbose: true }).map((m) => [m.after, { cp: scores[m.san] ?? -100, best: null, line: [] }])), lan = (san: string) => g.moves({ verbose: true }).find((m) => m.san === san)!.lan
    const fixed = { look: async (f: string) => at.get(f) ?? { cp: 40, best: lan('Bb3'), line: [lan('Bb3')] }, among: async (_: string, m: string[]) => m[0], several: async () => Object.entries(scores).map(([san, cp]) => ({ cp, moves: [lan(san)] })) }
    expect(await compareMoves(asked(QUIET, 'what about the other bishop move'), ['Bb3'], fixed)).toMatch(/^Bb3 and h3 are about equally good here\./)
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
