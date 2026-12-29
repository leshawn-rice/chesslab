// Which questions are about chess in general, and what the coach says to those.
import { describe, expect, it } from 'vitest'
import { resolve } from 'node:path'
import { Chess } from 'chess.js'
import { answerFor, plainAnswer } from '@shared/answers'
import { answerNow } from '@shared/ask'
import { aboutChess, fitsLesson, fromLessons } from '@shared/general'
import { loadCourses, loadKnowledge } from '../src/main/content'

const dir = resolve('content'), { entries } = loadKnowledge(dir, loadCourses(dir).courses)

describe('questions about chess in general', () => {
  it.each(['When should I castle?', 'What should I do against the London?', 'Is a bishop better than a knight?', 'How do I attack a castled king?', 'Where should my king go in the endgame?', 'Should I move my queen early?', 'What do I do when I’m ahead?',
    'What is the Lucena position?', 'How do I meet the Queen’s Gambit?', 'What opening should I play as Black?', 'What is the best opening for me?', 'explain castling for me', 'describe the sicilian for me', 'what is the best time control for me', 'why is it called a rook', 'why is it called the Sicilian', 'Can I castle through check?', 'how do i stop hanging my pieces', 'How do I checkmate with bishop and knight?'])('%s', (q) => expect(aboutChess(q)).toBe(true))
  it.each(['Should I castle?', 'should I trade queens?', 'who is better', 'is trading queens good', 'what is the plan', 'what is my weakness', 'where should my knight go?', 'how do I attack the king', 'how can I win a piece', 'what opening is this', 'why is that a fork',
    'what is the best move', 'what are the best moves', 'how do I save my knight', 'what does Bb4 do', 'is a draw possible', 'what is under attack', 'how should I play this endgame', 'what is wrong with my position', 'what should I do'])('not %s', (q) => expect(aboutChess(q)).toBe(false))
  it('are answered from a lesson, and both halves of a comparison are explained', () => {
    expect(fromLessons('What is the Lucena position?', entries)).toMatchObject({ lesson: expect.any(String), text: expect.stringMatching(/rook/i) })
    const both = fromLessons('What is the difference between a pin and a skewer?', entries)!.text
    for (const word of [/\bpin\b/i, /\bskewer\b/i]) expect(both).toMatch(word)
    expect(fromLessons('Who invented chess?', entries)).toBeNull()
  })
  it.each([['how does black play the kings indian', 'kings-indian'], ['is the caro kann good for me', 'caro-kann'], ['can you explain what a fork is for me', 'fork'], ['how should white play against the sicilian', 'against-sicilian'], ['is it good to take the pawn in the queens gambit', 'queens-gambit'], ['how do i play the kings indian', 'kings-indian'],
    ['is it ok to castle once my rook has already moved?', 'castle-rook'], ['what do i do when i have no plan', 'make-a-plan'], ['how do you attack when both sides castled on opposite sides', 'opposite-castling'], ['should i move the pawns in front of my castled king', 'king-pawns'],
    ['what does having more space do for you', 'space'], ['can you win with just a king and one pawn', 'king-pawn-ending'], ['what is a double check', 'double-check'], ['how do i draw a rook endgame a pawn down', 'philidor'], ['can you checkmate with only a knight', 'too-few-pieces'], ['can you castle when you are in check', 'castle-rook'], ['is the scotch better than the italian', 'scotch'], ['is the scotch better than the italian', 'italian'], ['why did my rating drop', 'rating-drop'], ['why did my rating go down', 'rating-drop'], ['can i take back a move', 'touch-move'], ['should i do puzzles every day', 'how-many-puzzles'],
    ['should i use a computer to review my games', 'go-over-games'], ['how do i stop running out of time', 'manage-time'], ['what happens when i run out of time', 'out-of-time'], ['how can i get better at endgames', 'improve'], ['how do i improve my chess', 'improve'], ['how should i practice', 'improve'], ['how do i get better at calculating', 'calculate'], ['do i have to move a piece if i touch it', 'touch-move'], ['how can i improve my king and pawn endgames', 'king-pawn-ending'], ['how do i checkmate with bishop and knight', 'bishop-knight-mate'], ['how do i keep the initiative', 'take-initiative'], ['what is the grünfeld', 'grunfeld']])('%s: %s', (q, id) => {
    expect(aboutChess(q) || fitsLesson(q, entries)).toBe(true)
    expect(fromLessons(q, entries)!.text).toContain(entries.find((e) => e.id === id)!.says)
  })
  it.each(['how can i improve my bishop', 'how do i improve my worst piece', 'how do i make my position better', 'how do i make my king safer', 'do i have the initiative here', 'does black have the initiative', 'how do i keep the initiative now', 'what is my rating in this game', 'do i have to take', 'is a queen trade good for me', 'why is this called a mistake', 'why is that called an inaccuracy', 'why is Nf3 called a blunder', 'would a queen trade be good for me', 'is the f7 pawn weak', 'is the pin on my knight dangerous', 'is the knight pinned', 'should i attack on the kingside', 'how do I get out of check', 'should I trade queens?', 'is my king safe', 'where should my knight go?', 'is this the italian', 'how did it end in a draw', 'how does black defend here'])('%s: about the game', (q) => expect(aboutChess(q) || fitsLesson(q, entries)).toBe(false))
  it.each(['what is the benko gambit', 'who invented the ruy lopez', 'who came up with the sicilian', 'what is the nimzo larsen attack'])('%s: nothing checked', (q) => { expect(aboutChess(q)).toBe(true); expect(fromLessons(q, entries)).toBeNull() })
  it('do not get the meaning of a word that was not asked for', () => {
    const say = (question: string) => plainAnswer(answerFor({ startFen: new Chess().fen(), moves: [], color: 'w', playing: false, question, earlier: [] }, { cp: 0, best: null }, null))
    for (const q of ['how do chess clocks work', 'is there a fork', 'how long should i study each day', 'what is the benko gambit', 'why is it called a rook', 'why', 'why was that bad', 'what happened']) expect(say(q), q).toMatch(/no checked answer/)
    expect(say('what is checkmate')).toMatch(/^Checkmate is/)
  })
  it('do not get the best move of the game as an answer, also when no lesson knows', async () => {
    const g = new Chess(), moves = 'e4 e5 Nf3 Nc6'.split(' ').map((m) => g.move(m).lan)
    const tools = { look: async () => ({ cp: 0, best: 'f1c4' }) as never, among: async (_: string, m: string[]) => m[0], known: (q: string) => !!fromLessons(q, entries) }
    const ask = (question: string) => answerNow({ startFen: new Chess().fen(), moves, color: 'w', playing: false, question, earlier: [] }, tools)
    for (const q of ['When should I trade queens?', 'How long does a game take?', 'How do I checkmate with bishop and knight?']) expect(await ask(q), q).toBeNull()
    expect(await ask('What should I do?')).toMatch(/Bc4/)
  })
})
