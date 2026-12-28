// Which questions are about chess in general, and what the coach says to those.
import { describe, expect, it } from 'vitest'
import { resolve } from 'node:path'
import { Chess } from 'chess.js'
import { answerNow } from '@shared/ask'
import { aboutChess, fromLessons } from '@shared/general'
import { loadCourses, loadKnowledge } from '../src/main/content'

const dir = resolve('content'), { entries } = loadKnowledge(dir, loadCourses(dir).courses)

describe('questions about chess in general', () => {
  it.each(['When should I castle?', 'What should I do against the London?', 'Is a bishop better than a knight?', 'How do I attack a castled king?', 'Where should my king go in the endgame?', 'Should I move my queen early?', 'What do I do when I’m ahead?',
    'What is the Lucena position?', 'How do I meet the Queen’s Gambit?', 'What opening should I play as Black?', 'Can I castle through check?', 'how do i stop hanging my pieces', 'How do I checkmate with bishop and knight?'])('%s', (q) => expect(aboutChess(q)).toBe(true))
  it.each(['Should I castle?', 'should I trade queens?', 'who is better', 'is trading queens good', 'what is the plan', 'what is my weakness', 'where should my knight go?', 'how do I attack the king', 'how can I win a piece', 'what opening is this', 'why is that a fork',
    'what is the best move', 'what are the best moves', 'how do I save my knight', 'what does Bb4 do', 'is a draw possible', 'what is under attack', 'how should I play this endgame', 'what is wrong with my position', 'what should I do'])('not %s', (q) => expect(aboutChess(q)).toBe(false))
  it('are answered from a lesson, and both halves of a comparison are explained', () => {
    expect(fromLessons('What is the Lucena position?', entries)).toMatchObject({ lesson: expect.any(String), text: expect.stringMatching(/rook/i) })
    const both = fromLessons('What is the difference between a pin and a skewer?', entries)!.text
    for (const word of [/\bpin\b/i, /\bskewer\b/i]) expect(both).toMatch(word)
    expect(fromLessons('Who invented chess?', entries)).toBeNull()
  })
  it('do not get the best move of the game as an answer, also when no lesson knows', async () => {
    const g = new Chess(), moves = 'e4 e5 Nf3 Nc6'.split(' ').map((m) => g.move(m).lan)
    const tools = { look: async () => ({ cp: 0, best: 'f1c4' }) as never, among: async (_: string, m: string[]) => m[0], known: (q: string) => !!fromLessons(q, entries) }
    const ask = (question: string) => answerNow({ startFen: new Chess().fen(), moves, color: 'w', playing: false, question, earlier: [] }, tools)
    for (const q of ['When should I trade queens?', 'How long does a game take?', 'How do I checkmate with bishop and knight?']) expect(await ask(q), q).toBeNull()
    expect(await ask('What should I do?')).toMatch(/Bc4/)
  })
})
