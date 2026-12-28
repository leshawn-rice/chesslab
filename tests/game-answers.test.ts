// Questions about a whole game, answered with the real Stockfish.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { resolve } from 'node:path'
import { Chess } from 'chess.js'
import { answerNow } from '@shared/ask'
import { answerGame, gameTopic, type WholeGame } from '@shared/game-answers'
import type { Evaluation } from '@shared/review'
import { BotManager } from '../src/main/bot-manager'

const START = new Chess().fen()
const play = (line: string) => { const g = new Chess(); return line.split(' ').map((m) => g.move(m).lan) }
/** White wins a piece, then allows a back rank mate in a won position. */
const LOST = play('e4 e5 Nf3 d6 Bc4 Nc6 O-O Nf6 d3 Be7 Nc3 O-O h3 Nd4 Nxd4 exd4 Nd5 Nxd5 Bxd5 c6 Bb3 d5 exd5 cxd5 Bf4 Be6 Re1 Rc8 Bxd5 Qxd5 Rxe6 fxe6')
const OPERA = play('e4 e5 Nf3 d6 d4 Bg4 dxe5 Bxf3 Qxf3 dxe5 Bc4 Nf6 Qb3 Qe7 Nc3 c6 Bg5 b5 Nxb5 cxb5 Bxb5+ Nbd7 O-O-O Rd8 Rxd7 Rxd7 Rd1 Qe6 Bxd7+ Nxd7 Qb8+ Nxb8 Rd8#')

describe('which questions are about the whole game', () => {
  it.each([
    ['Where did I start losing?', 'losing'], ['what went wrong', 'losing'], ['why did I lose', 'why'], ['Did I make any mistakes?', 'mistakes'], ['did I make a mistake', 'mistakes'],
    ["what's my worst move", 'biggest'], ['Did I miss any winning opportunities?', 'missed'], ['could I have won', 'missed'], ['Which phase was weakest?', 'phase'],
    ['What should I have done differently in the endgame?', 'inPhase'], ['how was my opening?', 'inPhase'], ['Why did I lose despite having more material?', 'material'],
    ['what was the turning point', 'turning'], ['How did I play?', 'story'], ['what was my best move', 'best'], ['What should I learn from this game?', 'learn'], ['what happened on move 12?', 'move']
  ])('%s', (q, topic) => expect(gameTopic(q)).toBe(topic))
  it.each(['was that a mistake?', 'did I make a mistake there?', 'why did I lose my queen?', 'what is my best move', 'what should I have played instead of Nf3', 'what went wrong here?', 'why am I losing',
    'how do I stop making mistakes', 'what is the best opening', 'could I have won the queen', 'what was my opponent threatening?', 'what opening is this', 'am I winning', 'what are common mistakes in the Italian'
  ])('not %s', (q) => expect(gameTopic(q)).toBeNull())
  it('takes "did I blunder?" during a game as the move just played', () => {
    expect([gameTopic('did I blunder', false), gameTopic('did I make any mistakes', false)]).toEqual([null, 'mistakes'])
  })
})

describe('answers about the whole game', { timeout: 60000 }, () => {
  const bots = new BotManager({ stockfish: { command: process.execPath, args: [resolve('node_modules/stockfish/bin/stockfish-19-lite-single.js')] }, maiaModel: '', houseWorker: '' })
  afterAll(() => bots.close())
  const lost: WholeGame = { moves: LOST, result: '0-1', ending: 'Resignation', from: 0 }, opera: WholeGame = { moves: OPERA, result: '1-0', ending: 'Checkmate', from: 0 }
  let e: Evaluation[], o: Evaluation[]
  beforeAll(async () => { e = await bots.review(START, LOST, () => {}); o = await bots.review(START, OPERA, () => {}) }, 60000)
  const ask = (question: string, game = lost, evals = e, color: 'w' | 'b' | null = 'w') => answerGame({ startFen: START, question, color, playing: false }, game, evals)

  it('finds where it went wrong', () => {
    expect(ask('Where did I start losing?')).toMatch(/^It started on move \d+, with your move \S+\. It was (an inaccuracy|a mistake|a blunder)\..* was better.*You were clearly worse from move \d+ on/)
    expect(ask('Why did I lose?')).toMatch(/^Your opponent won when you resigned\. It started on move/)
    expect(ask('Did I make any mistakes?')).toMatch(/^Yes, you made /)
    expect(ask('Why did I lose?', opera, o, 'b')).toMatch(/^Your opponent won by checkmate\. There was no single big mistake\. .*What cost the most on the way/)
  })
  it('does not take a lead in material for a win', () => {
    expect(ask('Why did I lose despite having more material?', opera, o, 'b')).toMatch(/^You were still ahead by 10 points of material at the end, .* Your opponent won by checkmate\./)
    expect(ask('Where did I start losing?', opera, o)).toBe('You were never clearly worse in this game.')
  })
  it('speaks for the right side', () => {
    expect(ask('Did my opponent make mistakes?', opera, o)).toMatch(/^Yes, your opponent made 1 inaccuracy\. On move 9, your opponent played b5\./)
    expect(ask('What was my biggest mistake?', opera, o)).toBe('You made no real mistakes.')
    expect(ask('Why did I lose?', opera, o, null)).toMatch(/^Choose which side was yours/)
    expect(ask('Did I make any mistakes?', opera, o, null)).toMatch(/^White made no real mistakes\. Black made 1 inaccuracy/)
    expect(ask('What happened on move 9?', opera, o)).toBe('On move 9, you played Bg5, which was the best move.')
    expect(ask('What happened on move 40?', opera, o)).toBe('This game ended before move 40.')
  })
  it('never calls the best move a mistake, and never says a move was better than itself', () => {
    for (const q of ['Did I make any mistakes?', 'What was my biggest mistake?', 'Where did I start losing?', 'Did I miss any wins?', 'Which phase was weakest?', 'How was my opening?', 'What was the turning point?', 'Summarize the game', 'What was my best move?', 'What should I learn from this game?', 'Why did I lose despite having more material?'])
      for (const [g, v] of [[lost, e], [opera, o]] as const) for (const c of ['w', 'b'] as const) {
        const said = ask(q, g, v, c)!
        expect(said).not.toMatch(/undefined|null|NaN|(\S+) on move \d+ \(\1 was better\)|\bwas a (best|good)\b|  /)
        expect(said).toMatch(/[.!]$/)
      }
  })
  it('looks at the moves so far when a game is still being played', async () => {
    const q = { startFen: START, moves: LOST.slice(0, 10), color: 'w' as const, playing: true, earlier: [], question: 'Did I make any mistakes?', game: { moves: LOST.slice(0, 10), result: '*' as const, ending: null, from: 0, evals: null } }
    expect(await answerNow(q, { look: (f) => bots.look(f), among: (f, m) => bots.among(f, m) })).toMatch(/so far/)
  })
})
