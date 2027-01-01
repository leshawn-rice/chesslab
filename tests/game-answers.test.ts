// Questions about a whole game, answered with the real Stockfish.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { resolve } from 'node:path'
import { Chess } from 'chess.js'
import { answerNow } from '@shared/ask'
import { answerGame, gameTopic, plainQuestion, type WholeGame } from '@shared/game-answers'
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
    ['what was the turning point', 'turning'], ['How did I play?', 'story'], ['what was my best move', 'best'], ['What should I learn from this game?', 'learn'], ['what happened on move 12?', 'move'],
    ['was i ever winning?', 'ahead'], ['how did I lose my queen', 'lostPiece'], ['was this game close?', 'close'], ['did i deserve to win', 'deserved'], ['was my opponent good', 'compare'], ['should i have traded queens earlier?', 'tradedQueens'], ['Was I ever ahead?', 'ahead'], ['did I ever have a winning position?', 'ahead'], ['when was i ahead the most', 'ahead'], ['was my opponent ever winning', 'ahead'], ['was I ever losing', 'losing'], ['how did i lose this', 'why'],
    ['what move lost me the game', 'losing'], ['at what point was the game over', 'losing'], ['did i throw away a win?', 'missed'], ['was there a checkmate i missed', 'missed'], ['what was the best move i played', 'best'],
    ['why did I lose my queen?', 'lostPiece'], ['did i lose my queen for nothing', 'lostPiece'], ['how did greta lose the queen', null], ['how did white lose the queen', 'lostPiece'], ['did the other guy play well', 'compare'], ['did i win because my opponent was bad', 'compare'],
    ['was that a fair win', 'deserved'], ['was i unlucky', 'deserved'], ['how did it end in a draw', 'why'], ['should i have kept the queens on', 'tradedQueens'], ['was it a tight game', 'close'],
    ['which of my moves were bad', 'mistakes'], ['could i have drawn this', 'draw'], ['who played better', 'compare'], ['was resigning the right call', 'resign'], ['any tips from this game?', 'learn'], ['did i lose because of the endgame or the opening', 'phase']
  ])('%s', (q, topic) => expect(gameTopic(q)).toBe(topic))
  it.each(['was that a mistake?', 'did I make a mistake there?', 'what is my best move', 'what should I have played instead of Nf3', 'what went wrong here?', 'why am I losing',
    'how do I stop making mistakes', 'what is the best opening', 'could I have won the queen', 'what was my opponent threatening?', 'what opening is this', 'am I winning', 'what are common mistakes in the Italian', 'was I ahead here?'
  ])('not %s', (q) => expect(gameTopic(q)).toBeNull())
  it('takes "did I blunder?" during a game as the move just played', () => {
    expect([gameTopic('did I blunder', false), gameTopic('did I make any mistakes', false)]).toEqual([null, 'mistakes'])
  })
})

describe('answers about the whole game', { timeout: 120_000 }, () => {
  const bots = new BotManager({ stockfish: { command: process.execPath, args: [resolve('node_modules/stockfish/bin/stockfish-19-lite-single.js')] }, maia: { maia3: '', maia2: '' }, houseWorker: '' })
  afterAll(() => bots.close())
  const lost: WholeGame = { moves: LOST, result: '0-1', ending: 'Resignation', from: 0 }, opera: WholeGame = { moves: OPERA, result: '1-0', ending: 'Checkmate', from: 0 }
  let e: Evaluation[], o: Evaluation[]
  beforeAll(async () => { e = await bots.review(START, LOST, () => {}); o = await bots.review(START, OPERA, () => {}) }, 240_000)
  const ask = (question: string, game = lost, evals = e, color: 'w' | 'b' | null = 'w') => answerGame({ startFen: START, question, color, playing: false }, game, evals)

  it('finds where it went wrong', () => {
    expect(ask('Where did I start losing?')).toMatch(/^It started on move \d+, with your move \S+\. It was (an inaccuracy|a mistake|a blunder)\..* was better.*You were clearly worse from move \d+ on/)
    expect(ask('Why did I lose?')).toMatch(/^Your opponent won when you resigned\. It started on move/)
    expect(ask('Did I make any mistakes?')).toMatch(/^Yes, you made /)
    expect(ask('Why did I lose?', opera, o, 'b')).toMatch(/^Your opponent won by checkmate\. There was no single big mistake\. .*What cost the most on the way/)
  })
  it('knows whose move is meant, by name or without an apostrophe', () => {
    const theirs = ask("What was my opponent's worst move?", lost, e, 'b')
    expect(theirs).toMatch(/^Your opponent's biggest mistake/)
    expect(ask('what was my opponents worst move', lost, e, 'b')).toBe(theirs)
    expect(ask("What was Greta's biggest mistake?", { ...lost, names: ['Greta', ''] }, e, 'b')).toBe(theirs)
    expect(plainQuestion('did Greta play well', ['', 'Greta'])).toBe('did Black play well')
    expect(plainQuestion("was that Black's idea", ['Al', 'You'])).toBe("was that Black's idea")
  })
  it('says when a side was ahead, and whether checkmate was missed', () => {
    expect(ask('Was I ever winning?', opera, o)).toMatch(/^Yes\. You were clearly better for the first time on move \d+, and stood best after .* You won by checkmate\.$/)
    expect(ask('Was I ever ahead?', opera, o, 'b')).toMatch(/^No, you were never clearly better/)
    expect(ask('was there a checkmate i missed')).toBe('No, you did not miss a forced checkmate.')
    expect(ask('could i have drawn this')).toMatch(/^With good moves, yes\. You were still holding the balance on move/)
    expect(ask('who played better', opera, o)).toMatch(/^You played more accurately\./)
  })
  it('answers what people ask about the game as a whole', () => {
    expect(ask('was this game close?')).toMatch(/^(Yes, it was close|It went back and forth|Not really\.) ?/)
    expect(ask('did i deserve to win', opera, o)).toMatch(/^You played more accurately, with \d+% against \d+%, and you were clearly better for more of the game\. You won by checkmate\.$/)
    expect(ask('how did I lose my queen', opera, o)).toMatch(/^Your opponent took your queen with Nxb8 on move 16\./)
    expect(ask('how did I lose my rook')).toMatch(/rook/)
    expect(ask('should i have traded queens earlier?', opera, o)).toBe('No. It was possible on moves 15 and 16, but it was not the best move there.')
  })
  it('does not call a piece lost that was won back on another square', () => {
    // 6.Bxd8 takes the queen, and 6...Bb4+ wins one back on another square.
    const moves = play('d4 d5 c4 e6 Nc3 Nf6 Bg5 Nbd7 cxd5 exd5 Nxd5 Nxd5 Bxd8 Bb4+ Qd2 Bxd2+ Kxd2 Kxd8'), evals = [0, ...moves.map((_, i) => (i < 11 ? 20 : -300))].map((cp) => ({ cp, best: null as string | null }))
    expect(ask('did i lose my queen for nothing', { moves, result: '*', ending: null, from: 0 }, evals, 'b')).toBe('No. Your queen was traded, not lost: you got about as much for it.')
  })
  it('sees a win that repeated moves gave away', () => {
    // Black is winning, and lets the same position come up three times.
    const moves = play('e4 e5 Nf3 Nc6 Ng1 Nb8 Nf3 Nc6 Ng1 Nb8'), evals = [0, ...moves.map(() => -500)].map((cp) => ({ cp, best: null as string | null }))
    evals[moves.length] = { cp: 0, best: null }
    const game: WholeGame = { moves, result: '1/2-1/2', ending: 'Repetition', from: 0 }
    expect(ask('what was my worst move', game, evals, 'b')).toMatch(/^Your biggest mistake came on move 5, when you played Nb8\. .*The same position came up for the third time, so the game is a draw\./)
    // When the losing side repeats, it was the move before that allowed it.
    const flipped = evals.map((x, i) => (i ? { ...x, cp: i === moves.length ? 0 : 500 } : x))
    expect(ask('what was my worst move', game, flipped, 'w')).toMatch(/when you played Ng1\. .*That lets your opponent play Nb8\. The same position then comes up for the third time/)
  })
  it('counts a win given away by repeating moves, also when the move was the first choice of the engine', () => {
    const moves = play('e4 e5 Nf3 Nc6 Ng1 Nb8 Nf3 Nc6 Ng1 Nb8'), evals = [0, ...moves.map(() => -300)].map((cp, i) => ({ cp, best: moves[i] ?? null }))
    evals[moves.length] = { cp: 0, best: null! }
    const game: WholeGame = { moves, result: '1/2-1/2', ending: 'Repetition', from: 0 }
    for (const q of ['Did I miss any wins?', 'did i throw away a win?', 'could i have won']) expect(ask(q, game, evals, 'b')).toMatch(/^Yes\. .*before Nb8\. .*third time/)
    expect(ask('what was the key mistake', game, evals, 'b')).toMatch(/on move 5, when you played Nb8/)
  })
  it('does not call a lead of one position a clear lead, and names who had one', () => {
    const at = (cps: number[]) => cps.map((cp) => ({ cp, best: null })), game: WholeGame = { moves: LOST, result: '0-1', ending: 'Resignation', from: 0 }
    const blips = LOST.map((_, i) => (i % 5 === 0 ? 400 : 0))
    expect(ask('was it close', game, at([...blips, 0]))).toMatch(/^Yes, it was close: neither side was clearly better for 100%/)
    expect(ask('was it close', game, at([0, ...LOST.map(() => -400)]))).toMatch(/^Not really\. Your opponent was clearly better for 97% of the game/)
    expect(ask('was it close', { ...game, moves: LOST.slice(0, 4) }, at([0, 0, 0, 0, 0]))).toMatch(/too short to say/)
  })
  it('names the move that did the damage, not the small slip before it', () => {
    // White slips a little on move 7 and gives the game away on move 11.
    const cps = [...LOST, ''].map((_, i) => (i < 13 ? 0 : i < 21 ? -190 : -700))
    expect(ask('what move lost me the game', lost, cps.map((cp) => ({ cp, best: null })))).toMatch(/^The biggest step came on move 11, .*Before that, \S+ on move 7 had already made things worse/)
  })
  it('ignores a short chance and finds where the game was lost', () => {
    // White is lost from the third move on, apart from one position that Black gives back.
    const cp = LOST.map((_, i) => (i < 4 ? 0 : i === 20 ? 0 : -600)), evals = [{ cp: 0, best: '' }, ...cp.map((c) => ({ cp: c, best: '' }))]
    expect(ask('Where did I start losing?', lost, evals)).toMatch(/^It started on move 3, .* You were clearly worse from move 3 on, and did not use a short chance on move 11\.$/)
    // One bad position is not a long time in trouble.
    const blip = [0, ...LOST.map((_, i) => (i === 20 ? -600 : 0))].map((c) => ({ cp: c, best: '' }))
    expect(ask('Where did I start losing?', { ...lost, result: '1/2-1/2', ending: 'Agreement' }, blip)).toMatch(/^You were clearly worse only for a moment, after /)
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

it('never says a move was better than itself, even when two searches disagree', () => {
  // Every move was Stockfish's choice before it was played, and looks bad afterward, as on a very busy computer.
  const g = new Chess(), swings = [[0, -300], [250, -250], [600, 40], [-700, 700]]
  const evals: Evaluation[] = [...LOST, null].map((best, i) => { const [a, b] = swings[(i >> 1) % swings.length], cp = i % 2 ? b : a; if (best) g.move(best); return { cp, best: best ?? undefined, line: best ? [best] : [] } as Evaluation })
  const questions = ['Did I make any mistakes?', 'What was my biggest mistake?', 'Where did I start losing?', 'When was I worse?', 'Was I ever losing?', 'Did I miss any wins?', 'Which phase was weakest?', 'How was my opening?', 'What was the turning point?', 'Summarize the game', 'What should I learn from this game?', 'Why did I lose?', 'Could I have drawn this?', 'Was this game close?', 'Who played better?']
  for (const color of ['w', 'b', null] as const) for (const result of ['0-1', '1-0', '1/2-1/2'] as const) for (const question of questions) {
    const said = answerGame({ startFen: START, question, color, playing: false }, { moves: LOST, result, ending: 'Resignation', from: 0 }, evals) ?? ''
    expect(said, question).not.toMatch(/was better\)|undefined|null|NaN/)
  }
})
