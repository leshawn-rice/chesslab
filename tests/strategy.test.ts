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
    expect(said).toMatch(/^From move 15 to move 20, the game slowly turned toward White\. At first the position was about equal, and at the end White was clearly better\./)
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
