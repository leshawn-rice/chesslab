import { describe, expect, it } from 'vitest'
import { Chess } from 'chess.js'
import { answerGame, gameTopic, type WholeGame } from '@shared/game-answers'
import { reviewGame, type Evaluation } from '@shared/review'
import { stretchesOf, tellStretch } from '@shared/strategy'

const START = new Chess().fen()
const play = (line: string, fen = START) => { const g = new Chess(fen); return line.split(' ').map((m) => g.move(m).lan) }
/** Scores that go in a straight line from one to the other. */
const slope = (n: number, from: number, to: number): Evaluation[] => Array.from({ length: n + 1 }, (_, i) => ({ cp: Math.round(from + ((to - from) * i) / n), best: null }) as unknown as Evaluation)
/** White gets the only rook on the open d-file and a knight to d5, while Black moves back and forth. */
const FEN = 'r4rk1/pp3ppp/2p2n2/4p3/4P3/2N2P2/PPP3PP/R4RK1 w - - 0 15'
const LINE = 'Rad1 a6 Rd2 b6 Rfd1 h6 Kf2 Kh7 Ke3 Kg8 h3 Kh7'
const tell = (line: string, evals: Evaluation[], fen = FEN, color: 'w' | 'b' | null = null) => {
  const rv = reviewGame(fen, play(line, fen), evals)
  return stretchesOf(rv, evals).map((s) => tellStretch(s, rv, evals, { color, playing: false }))
}

describe('slow changes', () => {
  it('names what changed on the board, for the side it helped', () => {
    const [said, ...more] = tell(LINE, slope(12, 0, 300))
    expect(more).toEqual([])
    expect(said).toMatch(/^From move 15 to move 20, the game turned toward White\. At first the position was about equal, and at the end White was clearly better\./)
    expect(said).toContain("White's rook held the open d-file from move 15 on.")
    expect(said).toMatch(/No single move decided it\.$/)
    expect(tell(LINE, slope(12, 0, 300), FEN, 'b')[0]).toContain("toward your opponent. At first the position was about equal")
    expect(tell(LINE, slope(12, 0, 300), FEN, 'w')[0]).toContain('turned your way')
  })
  it('says nothing when the score stands still, or when one move did it', () => {
    expect(tell(LINE, slope(12, 0, 30))).toEqual([])
    expect(tell(LINE, slope(12, 0, 300).map((e, i) => ({ ...e, cp: i < 6 ? 0 : 300 })))).toEqual([])
  })
  it('says nothing when the score rises and nothing on the board explains it', () => {
    expect(tell('Kh1 Kh8 Kg1 Kg8 Kh1 Kh8 Kg1 Kg8 Kh1 Kh8 Kg1 Kg8', slope(12, 0, 300))).toEqual([])
  })
  it('leaves out what came only after the score had changed', () => {
    // The rook gets to the open file on the last move, when nearly all of the gain is there already.
    expect(tell('Kh1 a6 Kg1 b6 Kh1 h6 Kg1 Kh7 Kh1 Kg8 Rad1 Kh7 Rd2 Kg8 Rfd1 Kh7 Kg1 Kg8', slope(18, 0, 300).map((e, i) => ({ ...e, cp: i < 10 ? i * 29 : 300 })))).toEqual([])
  })
  it('names what was really traded, and says "won back" to a side that was behind', () => {
    // The bishop goes for two pawns, and the rook then has the open file.
    const fen = '3r2k1/pp3ppp/8/8/8/3B4/PPP2PPP/3R2K1 w - - 0 20'
    const line = 'Bxh7+ Kxh7 Rxd8 b5 Kf1 a5 Ke2 Kg6 Kd3 Kf6 Kd4 Ke6'
    expect(tell(line, slope(12, 0, 300), fen).join()).toContain('White got a rook and a pawn for a bishop.')
    const gambit = play('d4 d5 c4 dxc4 e3 e6 Bxc4 Nf6 Nf3 Be7 O-O h6 Nc3 a6 Re1 a5 e4 a4 e5 Nh7'), evals = slope(gambit.length, 0, 0).map((e, i) => ({ ...e, cp: i < 4 ? 0 : (i - 4) * 20 }))
    expect(stretchesOf(reviewGame(START, gambit, evals), evals).map((s) => tellStretch(s, reviewGame(START, gambit, evals), evals, { color: null, playing: false })).join()).not.toContain('won a pawn')
  })
  it('counts the queen that a fork wins one move after the stretch', () => {
    const fen = 'r3k3/pp3ppp/3q4/8/8/5N2/PP3PPP/R3R1K1 b - - 0 20'
    const line = 'Kf8 Rad1 Qc7 Rc1 Qd6 Rc3 a6 h3 b5 Ne5 b4 Nxf7 Kg8 Nxd6 bxc3'
    expect(tell(line, [...slope(11, 0, 300), ...slope(5, 300, 300)].slice(0, 16), fen).join()).toMatch(/White (won|got) a queen/)
  })
  it('does not count a piece that is taken back at once', () => {
    // The knight takes a knight after a quiet move, and the pawn takes back.
    const fen = 'r3k3/pp3ppp/2n1p3/8/8/5N2/PP3PPP/R3R1K1 b - - 0 20'
    const line = 'Kf8 Rad1 Kg8 Rc1 Kf8 Rc3 a6 h3 h6 a3 Kg8 Ne5 a5 Nxc6 bxc6'
    const said = tell(line, [...slope(12, 0, 300), 300, 300, 300].map((e) => (typeof e === 'number' ? { cp: e, best: null } as unknown as Evaluation : e)), fen).join()
    expect(said).toMatch(/White/)
    expect(said).not.toMatch(/won|got a (knight|piece)/)
  })
  it('does not call a knight still at home that came back there', () => {
    const line = 'e4 Na6 Nf3 Nb8 Bc4 Na6 Nc3 Nb8 d4 h6 Be3 h5 Qd2 Nf6 O-O Ng8 Rfe1 a6'
    expect(tell(line, slope(18, 0, 300), START).join()).toContain("while 2 of Black's were still at home")
  })
  it('is not told about a side that was winning already', () => { expect(tell(LINE, slope(12, 400, 900))).toEqual([]) })
})

describe('questions about it', () => {
  it.each([['what was the strategy in this game', 'strategy'], ['explain the strategy of the game', 'strategy'], ['how did I slowly lose', 'strategy'], ['how did my position get worse little by little', 'strategy'], ['how was I outplayed', 'strategy'],
    ['what happened between move 10 and 20', 'range'], ['what happened from move 10 to move 20?', 'range'], ['explain moves 12-18', 'range'], ['what happened on move 12?', 'move']])('%s', (q, topic) => expect(gameTopic(q)).toBe(topic))
  it.each(['what is my strategy here', 'what is a good strategy against the Sicilian', 'how can I slowly improve my position', 'what should my plan be'])('not %s', (q) => expect(gameTopic(q)).not.toBe('strategy'))
  const game: WholeGame = { moves: play(LINE, FEN), result: '1-0', ending: 'Resignation', from: 0 }
  const ask = (question: string, evals: Evaluation[]) => answerGame({ startFen: FEN, question, color: 'w', playing: false }, game, evals)
  it('are answered', () => {
    expect(ask('what was the strategy in this game', slope(12, 0, 300))).toContain('Your rook held the open d-file')
    expect(ask('what was the strategy in this game', slope(12, 0, 30))).toMatch(/^I see no slow change with a clear reason in this game/)
    expect(ask('what happened between move 16 and 18', slope(12, 0, 300))).toMatch(/^Before move 16, .* After move 18, .*Neither side made a mistake in those moves\.$/)
    expect(ask('what happened between moves 40 and 50', slope(12, 0, 300))).toBe('This game did not get to move 40.')
  })
  it('do not call a piece lost that was won back when a run of trades ended', () => {
    const moves = play('e4 e5 Bc4 Nf6 d3 Bc5 Nh3 h6 Ng1 Nc6 Nf3 d6 h3 Na5 Bb3 Nxb3 axb3 a6 O-O b5 c4 b4 Be3 Bxe3 fxe3 O-O Qe1 c5 Qg3 Bb7 Nh4 Nh7 Nf5 Qg5 Qxg5 Nxg5 Nxd6 Bc6 Nd2 Rfd8 Nf5 Rxd3 Rad1 Rad8 Ne7+ Kh7 Nxc6 R8d6 Nxe5 Rxd2 Rxd2 Rxd2')
    expect(answerGame({ startFen: START, question: 'how did i end up losing a piece', color: 'b', playing: false }, { moves, result: '1-0', ending: 'Resignation', from: 0 }, slope(moves.length, 0, 0))).toBe('You did not lose a piece for nothing in this game.')
  })
})
