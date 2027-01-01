// Plain-English questions to the coach, answered with the real Stockfish.
import { afterAll, describe, expect, it } from 'vitest'
import { resolve } from 'node:path'
import { Chess } from 'chess.js'
import { answerNow } from '@shared/ask'
import { QUALITIES } from '@shared/review'
import { BotManager } from '../src/main/bot-manager'

// A busy computer would reach the time limit before the depth, and the same position would then get another answer.
;(QUALITIES.normal as { ms: number }).ms = 60_000
const bots = new BotManager({ stockfish: { command: process.execPath, args: [resolve('node_modules/stockfish/bin/stockfish-19-lite-single.js')] }, maia: { maia3: '', maia2: '' }, houseWorker: '' })
afterAll(() => bots.close())
const play = (line: string) => { const g = new Chess(); return line.split(' ').filter(Boolean).map((m) => g.move(m).lan) }
const ask = (line: string, question: string, color: 'w' | 'b' | null = 'w', playing = true) =>
  answerNow({ startFen: new Chess().fen(), moves: play(line), color, playing, question, earlier: [] }, { look: (f) => bots.look(f), among: (f, m) => bots.among(f, m) })

const PIN = 'e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6', FORK = 'e4 e5 Nf3 Nc6 Bc4 Nd4 Nxe5 Qg5', QUIET = 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O', CHECK = 'e4 d5 exd5 Qxd5 Nc3 Qe5+', NAJDORF = 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6'

describe('questions answered without a model', { timeout: 120_000 }, () => {
  it.each([
    [PIN, 'Can I take the pawn on e5 with my knight, or do I lose my queen?', /^Nxe5 is the best move here.*could take your queen with Bxd1, but it would not pay off/],
    [PIN, 'can you take my queen after Nxe5?', /^After Nxe5, I could take your queen with Bxd1, but it would not pay off/],
    [PIN, 'will I lose my queen if I take on e5?', /Nxe5 is the best move here.*would not pay off/],
    [PIN, 'can my knight take anything?', /Nxe5/],
    [PIN, 'Should I take the pawn?', /^Yes\. .*Nxe5/],
    [PIN, 'is my knight pinned', /Your knight on f3 is pinned to your queen by my bishop on g4\./],
    [FORK, 'What are you threatening?', /^I am threatening Q(xg2|xe5), taking your/],
    [FORK, 'should I play Nxf7?', /^No\. Nxf7 would be a (mistake|blunder)\./],
    [FORK, 'why not c3 instead of Nxe5', /^c3 was better than Nxe5 here\./],
    [FORK, 'if I play Bxf7+ can you take my knight', /^After Bxf7\+, I cannot take your knight right now\. Bxf7\+ is/],
    [FORK, 'Can I win the pawn back?', /^(Yes|No|You can)/],
    [FORK, 'how much am I down', /^You are ahead by 1 point of material/],
    [QUIET, 'should i move my queen out', /^\S+.*The best way to move your queen is Q/],
    [QUIET, 'what about knight b to d2 then', /^Nbd2 is/],
    [QUIET, 'Should I trade bishops?', /^You cannot trade bishops right now\. The best move for you is/],
    [QUIET, 'can I still win', /^Right now, the position is about equal\. Either side can still win\./],
    [QUIET, 'is it over for me?', /^Right now, the position is about equal\./],
    [QUIET, 'do i win this', /^Right now, the position is about equal\./],
    [QUIET, 'who is better', /^Right now, the position is about equal\./],
    [QUIET, "I don't get it", /^I am not sure what you mean, so here is where the game stands\..*The best move for you is/],
    [CHECK, 'should I block with my bishop or my queen', /^Be2 is better than Qe2 here\./],
    ['e4 e5 Bc4 Nc6 Qh5 Nf6', 'is there a mate', /^You can force checkmate in 1 move\. The best move for you is Qxf7#/],
    [QUIET, 'is there a checkmate', /^No, I do not see a forced checkmate right now\./],
    [QUIET, 'is this losing for me', /^Right now, the position is about equal\./],
    [QUIET, 'what is your next move', /^That depends on what you play\. The best move for you is/],
    [QUIET, 'what are you up to', /^I am (not )?threatening/],
    [QUIET, 'is my knight on f3 trapped', /^Your knight on f3 has \d+ safe moves: /],
    ['e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Bc5', 'is my knight in danger', /^I can play Bxd4, taking your knight on d4( for free)?\. It is your move first\.$/],
    ['e4 e5 Nf3 Nc6 Bc4 Bc5', 'can i castle queenside', /^You cannot castle queenside right now, but can castle kingside\./],
    ['e4 e5 Nf3 Nc6 Bc4 Bc5', 'can i castle kingside', /^(Yes|O-O)/],
    ['e4 e5 Nf3 Nc6 Bc4 Bc5 O-O Nf6', 'can i castle queenside', /already moved/],
    ['e4 e5 Nf3 Nc6 Bc4 Bc5 c3', 'can i castle queenside', /because it is my move/],
    [CHECK, 'can I castle', /^You cannot castle right now, because your king is in check\./],
    [NAJDORF, 'what if you play e5 after Be3?', /^After Be3 it is my move\. e5 is.*attacks your knight on d4/],
    [NAJDORF, 'knight d to b3?', /^Nb3 is/],
    ['', 'what does d4 do', /^d4 is a good move here\./],
    ['', 'is e6 a draw?', /^e6 is a move for me, and it is your move now\. The best move for you is/],
    ['d4 d5 c4 dxc4 e3 b5 a4 c6 axb5 cxb5 Qf3', 'should i castle', /^You cannot castle right now, because it is my move\.$/]
  ])('%s | %s', async (line, question, want) => expect(await ask(line, question)).toMatch(want))

  it('finds a way to win a pawn back that takes more than one move', async () => {
    const spanish = 'e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 Nxe5'
    expect(await ask(spanish, 'Can I win the pawn back?', 'b')).toMatch(/^Yes\. Qd4 is the way to do it\. .*Qxe4\+ takes my pawn\.$/)
    expect(await ask(spanish, 'how do i get my pawn back', 'b')).toMatch(/^Qd4 is the way to do it\./)
    expect(await ask('e4 e5 Nf3 Qf6 Nc3 Qg6 d4 Qxe4+ Nxe4', 'can I win my queen back?', 'b')).toMatch(/^No\. I do not see a way to win the queen back by force right now\./)
  })
  it('knows about trades, pieces to save, and pieces that are gone', async () => {
    expect(await ask('e4 e5 d4 d6 dxe5 dxe5', 'Is trading queens good for me here?')).toMatch(/^Yes\. .*Qxd8\+.* Material is about even/)
    expect(await ask(QUIET, 'would trading queens help me?')).toMatch(/^You cannot trade queens right now\./)
    expect(await ask('e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6', 'can i save my bishop on c4?')).toMatch(/^Your bishop on c4 is not in danger right now\./)
    expect(await ask(FORK, 'how do i save my knight and g2')).toMatch(/keeps/)
    expect(await ask('e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 Nxe5', 'did I lose a pawn for nothing?', 'b')).toBe('No. I took your pawn with Nxe5 on move 5. You can win it back, starting with Qd4.')
    expect(await ask('e4 e5 Nf3 Qf6 Nc3 Qg6 d4 Qxe4+ Nxe4', 'how did i lose my queen', 'b')).toMatch(/^I took your queen with Nxe4 on move 5\. .*Qxe4\+, was a blunder\./)
  })
  it('does not save a piece by losing a bigger one', async () => {
    expect(await ask('e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 h6 Nxf7', 'can i save my rook', 'b', false)).toMatch(/^No, there is no move that keeps the rook on h8 safe without losing as much/)
    const bishop = await ask('e4 e5 Nf3 Nc6 Bb5 a6 Ba4 d6 d4 b5 Bb3 Nxd4 Nxd4 exd4 Qxd4 c5 Qd5 Be6 Qc6+ Bd7 Qd5 c4', 'how do i save my bishop', 'w', false)
    expect(bishop).toMatch(/^There is no move that keeps the bishop on b3 safe/)
    expect(bishop).not.toMatch(/Qxc4/)
    expect(await ask('e4 e5 Nf3 Nf6 Nxe5 Nxe4 Qe2 Nf6 Nc6+', 'how do i save my queen', 'b', false)).toMatch(/^There is no move that keeps the queen on d8 safe/)
  })
  it('turns yes and no around when a question asks whether something is bad', async () => {
    const line = 'd4 d5 c4 dxc4 e3 e5 dxe5'
    expect(await ask(line, 'would swapping queens hurt me', 'b', false)).toMatch(/^No\. Qxd1\+ is the best move/)
    expect(await ask(line, 'is trading queens good', 'b', false)).toMatch(/^Yes\. Qxd1\+ is the best move/)
    expect(await ask(line, 'is trading queens good or bad', 'b', false)).toMatch(/^Qxd1\+ is the best move/)
    expect(await ask('e4 e5 Nf3 Nc6 Bc4 Bc5 O-O', 'was castling a mistake', 'w', false)).toMatch(/^No\. Castling on move 4/)
  })
  it('says when a question is not understood', async () => {
    expect(await ask('e4 e5 Nf3 Nc6 Bc4 Bc5 O-O', 'should i have castled earlier')).toMatch(/^I am not sure what you mean/)
  })
  it('looks back at the right move', async () => {
    expect(await ask('e4 e5 f4 exf4 Nf3 g5 h4 g4 Ne5', 'should I have played Ng5 instead', 'w', false)).toMatch(/Ne5 was better than Ng5/)
    expect(await ask('d4 Nf6 c4 e6 Nc3 Bb4 e3', 'Should I give up my bishop for the knight', 'b', false)).toMatch(/Bxc3\+/)
  })
  it('talks about trades when there is one', async () => {
    expect(await ask('e4 e5 Nf3 d6 d4 dxe5 Nxe5'.replace('d6 d4 dxe5 Nxe5', 'd6 d4 exd4 Qxd4 Nc6 Bb5 Bd7'), 'Should I trade bishops?')).toMatch(/^(Yes|No|You can)/)
  })
  it('leaves questions about a move that was played, and general ones, to the model', async () => {
    expect([await ask(FORK, 'was Nxe5 a mistake'), await ask(QUIET, 'how do I get better at endgames'), await ask(QUIET, 'what is a fork')]).toEqual([null, null, null])
  })
  it('never returns an empty answer about a game', async () => {
    for (const line of ['', 'e4', PIN, 'f3 e5 g4 Qh4#']) for (const question of ['?', 'hm', 'what', 'my king', 'is d5', 'can i', 'e9', 'Nd9 or c3', 'or', 'take', 'trade', 'why', 'castle']) {
      const said = await ask(line, question)
      if (said !== null) expect(said.trim(), `${line} | ${question}`).not.toBe('')
    }
  })
  it('gives the same answer every time', async () => {
    const other = new BotManager({ stockfish: { command: process.execPath, args: [resolve('node_modules/stockfish/bin/stockfish-19-lite-single.js')] }, maia: { maia3: '', maia2: '' }, houseWorker: '' })
    const fens = [PIN, FORK, QUIET, NAJDORF].map((l) => { const g = new Chess(); play(l).forEach((m) => g.move(m)); return g.fen() })
    const first = [], second = []
    for (const f of fens) first.push(await bots.look(f))
    for (const f of [...fens].reverse()) second.unshift(await other.look(f))
    other.close()
    expect(second).toEqual(first)
  })
})
