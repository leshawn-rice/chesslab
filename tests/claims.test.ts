import { readFileSync } from 'node:fs'
import { Chess, type Color } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { answerNow, asksHere, judgment, type Tools } from '@shared/ask'
import { factsOf, momentOf, staysOnFacts } from '@shared/coach'
import { openSubject, pawnFacts } from '@shared/open-subjects'
import type { Evaluation } from '@shared/review'

// Sentences about 19 positions that sound right. Most are wrong or cannot be known, and must not be shown.
interface Position { id: string; startFen: string; line: string; color: Color; evals: [Evaluation, Evaluation]; cases: Array<[string, string]> }
const positions = JSON.parse(readFileSync('tests/fixtures/coach-claims.json', 'utf8')) as Position[]

describe("claims in the model's words", () => {
  it.each(positions)('keeps only what is known: $id', ({ startFen, line, color, evals, cases }) => {
    const g = new Chess(startFen), moves = line.split(' ').map((m) => g.move(m).lan)
    const view = { startFen, moves, color, playing: false }, m = momentOf(view, ...evals)
    for (const [kind, text] of cases) expect(staysOnFacts(text, m, view), text).toBe(kind === 'true')
  })
})

describe('what a position is like', () => {
  const start = new Chess().fen(), me = { color: 'w' as const, playing: false }
  it.each(['what is my long-term plan', 'what should my strategy be', 'who has the initiative'])('says that it cannot tell: %s', (q) => expect(openSubject(q, start, me)).toMatch(/^I cannot/))
  it.each(['does this move weaken my king and why', 'why is my king unsafe', 'which is my worst piece', 'is my bishop better than their knight', 'who controls more space', 'do I have a weak square', 'did that weaken my kingside', 'does this open the king side', 'is my king position ok', 'who has the better pieces', 'is my bishop bad', 'am i behind in development', 'is my king safe', 'is d5 weak', 'whose king is safer'])('has an answer: %s', (q) => expect(openSubject(q, start, me)).toMatch(/^(?!I cannot)./))
  it.each(['why was that bad', 'what should I play', 'can they take my knight', 'is it weak to play on the kingside', 'what is the best plan', 'is my bishop on c4 safe', 'is the d file open'])('leaves it to others: %s', (q) => expect(openSubject(q, start, me)).toBeNull())
  const opera = '3rkb1r/p2nqppp/5n2/1B2p1B1/4P3/1Q6/PPP2PPP/2KR3R w k - 3 13', attack = 'r1bq1rk1/pp3p1p/2n2p2/3p3Q/3P4/2PB4/P4PPP/R4RK1 w - - 0 1'
  const indian = 'r1bq1rk1/pp2n1bp/3p1n2/3Pp1p1/4Pp2/2NN1P2/PP1BB1PP/R2Q1RK1 w - - 0 15', sveshnikov = 'r1bq1rk1/5ppp/p1np4/1p1Np1b1/4P3/2P5/PPN2PPP/R2QKB1R w KQ - 3 13'
  it.each([
    [opera, 'is my king safe', 'Your king on c1 looks fairly safe. The pawns on b2 and c2 cover it.'],
    [opera, 'whose king is safer', /^Your king is safer\. .*Your opponent's king on e8 looks exposed\. It has no pawn close in front of it on the d- and e-files\. Your rook on d1 looks down the d-file\. Your bishops on b5 and g5, queen on b3 and rook on d1 attack squares near it\.$/],
    [attack, 'is their king weak', /^Your opponent's king on g8 looks exposed\. .*Only the king guards h7, and you attack it more than once\.$/],
    ['8/5pk1/6p1/3N4/8/6P1/5PK1/2b5 w - - 0 1', 'is my king exposed', 'Your king on g2 has little to fear from an attack, because your opponent has few pieces left.'],
    [indian, 'what are my weak squares', "e3 and d4 are weak for you, because no pawn of yours can protect them anymore. Your opponent's pawns protect e3 and d4, so a piece would stand well there."],
    [sveshnikov, 'is d5 weak', 'Yes. d5 is weak for your opponent, because no pawn of theirs can protect it anymore. Your knight already stands on d5.'],
    [indian, 'which is my worst piece', 'Your bishop on e2 is badly placed: its own pawns stand in its way and every square it could go to is blocked or guarded by a pawn.'],
    [sveshnikov, 'what is my best piece', 'Your knight on d5 is well placed: no enemy pawn can ever chase it away and it reaches 5 squares that no enemy pawn guards.'],
    ['r2qkb1r/pp1b1ppp/2n1p3/2NpPn2/1P1P4/P4N2/5PPP/R1BQKB1R b KQkq - 6 11', 'who has more space', "You have more space. Leaving out the queens, your pieces and pawns attack 12 squares in the other half of the board, and your opponent's attack 7. Your pawn on e5 has crossed the middle."],
    [sveshnikov, 'am I behind in development', 'You have 2 of your 3 knights and bishops off their starting squares. Your opponent has 2 of their 3 knights and bishops off their starting squares.'],
    [indian, 'is the position open or closed', /closed/]
  ])('%s | %s', (fen, q, want) => (typeof want === 'string' ? expect(openSubject(q, fen, me)).toBe(want) : expect(openSubject(q, fen, me)).toMatch(want)))
  it('names each side as the coach does', () => {
    expect(openSubject('is your king weak', opera, { color: 'w', playing: true })).toMatch(/^My king on e8 looks exposed\./)
    expect(openSubject("is black's king weak", opera, { color: null, playing: false })).toMatch(/^Black's king on e8 looks exposed\. .*White's rook on d1/)
  })
  it('does not call a king safe that is about to be checkmated', () => {
    const fen = 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 0 1'
    expect(openSubject('is their king safe', fen, me, null, { cp: 0, mate: 1, best: 'h5f7' })).toBe("Your opponent's king on e8 is in serious danger, because you can force checkmate.")
    expect(openSubject('is my king safe', fen, me, null, { cp: 0, mate: 1, best: 'h5f7' })).toMatch(/fairly safe/)
  })
  it('says what a move changed, also one that was not played', async () => {
    const g = new Chess(), moves = 'e4 e5 Nf3 Nc6 Bc4 Bc5 O-O Nf6 d3 h6 h3 d6'.split(' ').map((m) => g.move(m).lan), look = async () => ({ cp: 0, best: null })
    const say = (question: string, more: string[] = []) => judgment({ startFen: start, moves: [...moves, ...more], ...me, question, earlier: [] }, look)
    expect(await say('did that weaken my king', ['g2g4'])).toBe('g4 makes your king less safe. It has no pawn close in front of it on the g-file.')
    expect(await say('does g4 weaken my king')).toBe('g4 makes your king less safe. It has no pawn close in front of it on the g-file.')
    expect(await say('would a3 weaken my king')).toMatch(/^a3 changes little about the safety of your king\./)
    expect(await say('who has more space after Nc3')).toMatch(/^After Nc3: /)
  })
  it('names doubled, isolated and passed pawns, and nothing else about the structure', () => {
    expect(pawnFacts(start, me)).toBe('Neither side has doubled, isolated or passed pawns. I cannot judge the pawn structure beyond that.')
    expect(pawnFacts('4k3/pp6/8/8/8/2P5/2P4P/4K3 w - - 0 1', me)).toBe("Your pawns on c2 and c3 are doubled. Your pawns on c2, c3 and h2 are isolated, with no pawn on the files beside them. Your pawn on h2 is passed. Your opponent's pawn on a7 is passed. I cannot judge how much that matters here.")
  })
  const quiet = async () => ({ cp: 0, best: null })
  const after = (sans: string, question: string) => { const g = new Chess(); return judgment({ startFen: start, moves: sans.split(' ').map((m) => g.move(m).lan), ...me, question, earlier: [] }, quiet) }
  const italian = 'e4 e5 Nf3 Nc6 Bc4 Bc5 O-O Nf6 d3 O-O h3 d6 g4'
  it('does not describe an old move as if it had just been played', async () => {
    const said = await after('e4 e5 Nf3 Nc6 Bc4 Nf6 O-O Bc5 d3 d6 Nc3 Bg4 Nd5 Nd4 g3 Nxf3+ Kg2 Nxe4 Qxf3 Bxf3+ Kxf3 Nd2+', 'did Kg2 weaken my king')
    expect(said).toMatch(/^Kg2 (made|changed) .*\. This is how it stands now: Your king on f3 looks exposed\./)
    expect(said).not.toContain('on g2')
  })
  it.each([
    ['does ...h5 weaken their king', /^h5 makes your opponent's king less safe\./],
    ['would h4 weaken my king', /^The move h4 is not possible right now, so this is about the position as it is\. Your king on g1/],
    ['is my king safer than theirs', /^Neither king is clearly safer\. Your king on g1 .* Your opponent's king on g8 /],
    ["is white's king safer than black's", /^Neither king is clearly safer\./],
    ['is my bishop better than my knight', /^(?!.*opponent's (bishop|knight)).*Your bishop on c4 .*Your knight on f3 /],
    ['is your bishop better than my knight', /^Your opponent's bishop on c8 .*Your knight on f3 /],
    ["did my opponent's last move weaken their king", /^d6 changed little about the safety of your opponent's king\./],
    ['did my last move weaken my king', /^g4 /],
    ['is my knight on f5 well placed', /^You have no knight on f5\. Your knight on f3 /],
    ['is my queen badly placed', /^I cannot judge how well a queen stands\./],
    ['is my king active', /^I cannot judge how well a king stands\./],
    ['is my pawn on g4 weak', 'Your pawn on g4 is not doubled, isolated or passed. I cannot judge the pawn beyond that.']
  ])('in a game | %s', async (q, want) => (typeof want === 'string' ? expect(await after(italian, q)).toBe(want) : expect(await after(italian, q)).toMatch(want)))
  it('knows whose weak squares are meant', () => {
    for (const q of ['what are my weak squares', 'can their knight reach a weak square', 'can my opponent use my weak squares']) expect(openSubject(q, indian, me), q).toMatch(/^e3 and d4 are weak for you/)
    for (const q of ['does my opponent have holes', 'what weak squares can I use', 'which weak squares can my knight use', 'is there an outpost for my knight']) expect(openSubject(q, sveshnikov, me), q).toMatch(/^[^.]*weak for your opponent/)
  })
  it.each([
    ['is a4 weak', '4k2r/5ppp/1pb1p3/3pP3/rb6/8/4NPPP/R1BK3R w k - 0 18', "Yes. a4 is weak for you, because no pawn of yours can protect it anymore. Your opponent's rook already stands on a4."],
    ['is d4 weak', '4k3/8/8/8/7p/4p3/P7/4K3 w - - 0 1', "Not at the moment. No pawn can protect d4 for you anymore, but none of your opponent's pawns, knights and bishops attacks it."],
    ['is d4 weak', '4k3/8/8/2p5/2P5/2P5/8/4K3 w - - 0 1', 'No. Your pawns can still protect d4.'],
    ['is e4 weak', '4k3/8/8/8/3p4/3P4/8/4K3 w - - 0 1', 'No. Your pawns can still protect e4.'],
    ['is e4 weak', '4k3/8/8/8/8/3p4/3P4/4K3 w - - 0 1', 'It can become weak. No pawn can protect e4 for you just by moving forward, because other pawns are in the way.'],
    ['is my bishop well placed', '4k3/8/8/8/8/4r3/4B3/4K3 w - - 0 1', /It cannot move right now, because it is pinned\.$/],
    ['am I behind in development', '4k3/8/8/8/8/4r3/4B3/4K3 w - - 0 1', 'You have your one knight or bishop off its starting square. Your opponent has no knights or bishops left.']
  ])('%s | %s', (q, fen, want) => (typeof want === 'string' ? expect(openSubject(q, fen, me)).toBe(want) : expect(openSubject(q, fen, me)).toMatch(want)))
  it('names the piece that really reaches the fewest squares, and only free files', () => {
    expect(openSubject('what is my worst piece', '2n2bk1/5p1p/p1n1NBp1/1p2P3/8/P5PP/BP3PK1/8 b - - 0 38', { color: 'b', playing: false })).toBe('None of your knights and bishops is badly placed. The knight on c8 has the least to do: it reaches 3 squares that no enemy pawn guards.')
    expect(openSubject('is my king safe', '3r2k1/1R4R1/q3pbp1/1p6/pPr5/P1P2Q2/5PP1/B5K1 b - - 0 34', { color: 'b', playing: false })).not.toContain('looks down')
  })
  it('tells a question about the game from one for the lessons', async () => {
    const here = (question: string) => asksHere({ startFen: start, moves: [], ...me, question, earlier: [] })
    for (const q of ['how safe is my king', 'is their king safe', 'who has a space advantage', 'do you have any weak squares', 'is my dark squared bishop bad']) expect(await here(q), q).toBe(true)
    for (const q of ['how do I keep my king safe', 'what is a weak square', 'what is an outpost', 'when should I worry about my king', 'why is a weak king bad', 'who has the initiative', 'what should I play', 'where should I put my king to be safe', 'how important is it that my king is safe', 'can I win if I am behind in development', 'why do we need outposts', 'can you explain weak squares to me', 'is it safe to move my king']) expect(await here(q), q).toBe(false)
  })
  it('looks at the bishop that is asked about', () => expect(openSubject('is my dark squared bishop bad', start, me)).toMatch(/^Your bishop on c1 is not in the game yet: [^.]*\.$/))
  it('puts it before what is known, instead of "I am not sure what you mean"', async () => {
    const tools: Tools = { look: async () => ({ cp: 20, best: 'e2e4' }), among: async (_, m) => m[0], known: () => false }
    const said = await answerNow({ startFen: start, moves: [], ...me, question: 'is my king weak', earlier: [] }, tools)
    expect(said).toMatch(/^Your king on e1 looks fairly safe\. .*The best move for you is e4/)
    expect(said).not.toContain('not sure what you mean')
  })
})

it('has a piece take from where it stands', () => {
  // The rook on a8 can take the knight on a5.
  const fen = 'r5k1/5ppp/8/8/8/1N6/5PPP/6K1 w - - 0 1', g = new Chess(fen), view = { startFen: fen, moves: [g.move('Na5').lan], color: 'w' as const, playing: false }
  const m = momentOf(view, { cp: -200, best: 'b3d4' }, { cp: -500, best: 'a8a5' })
  for (const [ok, text] of [[true, 'That lets your opponent take your knight on a5 with their rook.'], [false, 'That lets your opponent take your knight on a5 with their rook on a5.'], [false, "Your opponent's rook on a5 can take your knight."]] as const) expect(staysOnFacts(text, m, view), text).toBe(ok)
})

/** Whether each sentence about a move may be shown. */
const judge = (startFen: string, line: string, color: Color | null, evals: [Evaluation, Evaluation], cases: Array<[boolean, string]>) => {
  const g = new Chess(startFen), view = { startFen, moves: line.split(' ').map((m) => g.move(m).lan), color, playing: false }, m = momentOf(view, ...evals)
  for (const [ok, text] of cases) expect(staysOnFacts(text, m, view), text).toBe(ok)
  return factsOf(m, view).join(' ')
}
const START = new Chess().fen()
it('never says "you" in a game between two other people', () => {
  judge(START, 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4', null, [{ cp: 30, best: 'b5a4' }, { cp: 30, best: 'g8f6' }], [[true, 'White moved the bishop out of danger.'], [false, 'White moved your bishop out of danger.'], [false, 'You moved the bishop out of danger.']])
})
it('does not call it protecting when the attacker was taken', () => {
  const facts = judge('4k3/8/5p2/6N1/8/8/8/4KR2 w - - 0 1', 'Rxf6', 'w', [{ cp: 500, best: 'f1f6' }, { cp: 500, best: 'e8e7' }], [[true, 'You removed the attacker of your knight on g5.'], [false, 'Your rook protects your knight on g5.'], [true, 'Your knight on g5 is safe now.'],
    [true, "You took your opponent's pawn and got rid of the piece that was attacking your knight on g5."], [false, "You removed the piece attacking your rook."], [false, "You removed the attacker of your opponent's king."]])
  expect(facts).toContain('removes the attacker of your knight on g5')
})
it('says "an attacker" when others are left', () => {
  const fen = 'r1b2rk1/pp1nq2p/2p1p3/3p1p2/2PPn1p1/3BPP2/PPQN2PP/R3NRK1 b - - 0 13'
  expect(judge(fen, 'gxf3', 'b', [{ cp: 0, best: 'g4f3' }, { cp: 0, best: 'd2f3' }], [
    [true, 'You removed an attacker of your knight on e4.'], [true, 'You removed a piece attacking your knight on e4.'],
    [false, 'You removed the attacker of your knight on e4.'], [false, 'You got rid of the piece that was attacking your knight on e4.'], [false, 'Your knight on e4 is safe now.']
  ])).toContain('removes an attacker of your knight on e4')
})
it('knows whose pawn became a queen', () => {
  judge('8/2P3k1/8/8/8/8/8/4K3 w - - 0 1', 'c8=Q', 'w', [{ cp: 900, best: 'c7c8q' }, { cp: 900, best: 'g7f6' }], [[true, 'You made a new queen.'], [true, 'Your pawn became a queen on c8.'], [true, 'The pawn moved from c7 to c8 and turned into a queen.'], [false, 'Your opponent makes a new queen.'], [false, "Your opponent's pawn became a queen."], [false, 'Your pawn became a rook.']])
})
it('takes other words for the same thing', () => {
  judge(START, 'e4', 'w', [{ cp: 26, best: 'e2e4' }, { cp: 25, best: 'e7e5' }], [[true, 'You took space in the center.'], [true, 'You gained space in the middle of the board.'], [false, 'You gained a pawn in the center.']])
  judge(START, 'e4 e5 Qh5 Nc6 Bc4 Nf6', 'b', [{ cp: 0, best: 'g7g6' }, { cp: 0, mate: 1, best: 'h5f7' } as Evaluation], [[true, 'That lets your opponent play Qxf7#, which is checkmate. You should have played g6 instead to prevent that checkmate.']])
  judge(START, 'e4 e5 Qh5 Nc6 Bc4 Nf6 Nf3', 'w', [{ cp: 0, mate: 1, best: 'h5f7' } as Evaluation, { cp: 0, best: 'f6h5' }], [[false, 'You should have played Qxf7# instead to prevent that checkmate.']])
  judge(START, 'e4 d5 Nf3 dxe4', 'b', [{ cp: 0, best: 'd5e4' }, { cp: 0, best: 'f3g5' }], [[true, "You took your opponent's pawn on e4 for nothing."], [true, "You took your opponent's pawn on e4 for no cost."]])
})
