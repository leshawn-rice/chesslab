import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { choicesIn, compareChoices } from '@shared/choices'
import { momentOf, type CoachQuestionAsked } from '@shared/coach'
import { topicsOf } from '@shared/answers'
import type { Evaluation } from '@shared/review'

const START = new Chess().fen()
// The person is White against the coach. Knights on b1 and f3 can both go to d2.
const GAME = ['d2d4', 'd7d5', 'g1f3', 'g8f6', 'c1f4', 'c7c5', 'd4c5', 'e7e6']
const ask = (question: string, moves = GAME, more: Partial<CoachQuestionAsked> = {}): CoachQuestionAsked => ({ startFen: START, moves, color: 'w', playing: true, question, earlier: [], ...more })
const sans = (q: CoachQuestionAsked) => choicesIn(q)?.moves.map((m) => m.san) ?? null

describe('moves in a question', () => {
  it.each([
    ['is Nd2 better or c3', ['Nbd2', 'Nfd2', 'c3']], ['no, I mean for my position, Should I play Ndd2 or c3', ['Nbd2', 'Nfd2', 'c3']], ['Should I play nbd2 or c3?', ['Nbd2', 'c3']],
    ['c3 or e3', ['c3', 'e3']], ['What about c3?', ['c3']], ['knight to c3 or pawn to c3?', ['Nc3', 'c3']], ['b1c3?', ['Nc3']], ['what if I play Bxb8', ['Bxb8']], ['bxb8 or e3', ['Bxb8', 'e3']],
    ['Is c3 bad?', ['c3']], ['Now that you took, should I play b4?', ['b4']], ['Is my pawn on c5 safe?', null], ['Is my bishop on f4 safe?', null], ['Can you take on c5?', null], ['What attacks d5?', null], ['Is d5 weak?', null],
    ['What is castling?', null], ['Why Nf3?', null], ['Why was dxc5 bad?', null], ['What should I play next?', null], ['Who is winning?', null]
  ])('%s', (question, want) => expect(sans(ask(question))).toEqual(want))

  it('says when a move is unclear or not legal', () => {
    const notes = (question: string, moves = GAME) => choicesIn(ask(question, moves))!.notes.join(' ')
    expect(notes('is Nd2 better or c3')).toBe('Nd2 could mean Nbd2 or Nfd2, so I looked at both.')
    expect(notes('Should I play Ndd2 or c3')).toBe('Ndd2 is not a legal move here, but Nbd2 and Nfd2 are.')
    expect(notes('Should I play Bf4?')).toBe('Bf4 is not a legal move here, because your own bishop is on f4.')
    expect(notes('Can I castle?')).toBe('You cannot castle right now, because there are pieces between your king and rooks.')
    expect(notes('What about Bxc5?')).toBe('Bxc5 is a move for me, and it is your move now.')
    expect(notes('Should I play a3?', ['e2e4', 'd7d5', 'g1f3', 'd5e4', 'f3g1', 'd8d2'])).toContain('because your king is in check')
  })

  it('follows on from the question before', () => {
    expect(sans(ask('no, I mean for my next move', GAME, { earlier: [{ question: 'e3 or c3', answer: '' }] }))).toEqual(['e3', 'c3'])
  })

  it('looks back when the question does', () => {
    const c = choicesIn(ask('Was e3 better than dxc5?'))!
    expect([c.played?.san, c.moves.map((m) => m.san), c.before.length]).toEqual(['dxc5', ['dxc5', 'e3'], 6])
    // In a review the board shows the position after the move.
    expect(choicesIn(ask('What about e3?', GAME.slice(0, 7), { playing: false }))!.played?.san).toBe('dxc5')
  })

  it('takes a question about what to do as one about the next move', () => {
    expect([topicsOf('Should I trade queens?'), topicsOf('What do you suggest?'), topicsOf('Was that a good move?')]).toEqual([['next'], ['next'], ['move']])
  })
})

describe('comparing moves', () => {
  const say = (question: string, was: Evaluation, evals: Record<string, Evaluation>) => {
    const q = ask(question), c = choicesIn(q)!
    return compareChoices(c, c.moves.map((m) => momentOf({ ...q, moves: [...c.before, m.lan] }, was, evals[m.san])), q)
  }
  const was = { cp: 40, best: 'e2e3' }
  it('names the better move, and the best one when it is neither', () => {
    const text = say('Nbd2 or c3?', { cp: 130, best: 'e2e3' }, { Nbd2: { cp: 60, best: 'f8c5' }, c3: { cp: 0, best: 'f8c5' } })
    expect(text).toMatch(/^Nbd2 is better than c3 here\. Nbd2 brings your knight into the game\./)
    expect(text).toContain('The best move is e3')
    expect(text).toMatch(/After Nbd2, you are a little better\.$/)
  })
  it('does not pick between moves that are as good', () => {
    expect(say('e3 or c3?', was, { e3: { cp: 40, best: 'f8c5' }, c3: { cp: 35, best: 'f8c5' } })).toMatch(/^e3 and c3 are about equally good here\./)
  })
  it('says what is wrong with a bad move', () => {
    const text = say('Should I play Qxd5?', was, { Qxd5: { cp: -700, best: 'f6d5' } })
    expect(text).toMatch(/^Qxd5 would be a blunder\. It lets me play Nxd5, taking your queen on d5/)
    expect(text).toContain('The best move is e3')
    expect(text).toMatch(/After Qxd5, I am winning\.$/)
  })
  it('looks back in the past tense', () => {
    expect(say('Was e3 better than dxc5?', was, { dxc5: { cp: -60, best: 'e7e6' }, e3: { cp: 40, best: 'b8c6' } })).toMatch(/^e3 was better than dxc5 here\./)
  })
})
