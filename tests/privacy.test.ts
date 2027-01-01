// What leaves the computer when an online model is used. The person reads about it in src/renderer/src/components/Privacy.tsx (SENT).
// When a test here fails because something more is sent, that list has to say so too.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Chess } from 'chess.js'
import { expect, it } from 'vitest'
import { movePrompt } from '@shared/bots'
import type { CoachQuestionAsked } from '@shared/coach'
import { planPrompt, type OpeningChoice } from '@shared/plan'
import type { PracticeContent } from '@shared/practice'
import { meantPrompt, unclear } from '@shared/talk'

const START = new Chess().fen()
const textOf = (prompt: { content: string }[]) => prompt.map((m) => m.content).join('\n')
const lan = (line: string) => { const g = new Chess(); return line.split(' ').map((m) => g.move(m).lan) }

it('a model is asked only with the texts that are checked here and in coach.test.ts', () => {
  const files = ['src/main', 'src/shared'].flatMap((d) => readdirSync(d).filter((f) => f.endsWith('.ts')).map((f) => readFileSync(join(d, f), 'utf8')))
  const made = files.flatMap((s) => [...s.matchAll(/export function (\w+Prompt)\(/g)].map((m) => m[1]))
  // coachPrompt only gets a fixed example, when the person tries out a model.
  expect(made.sort()).toEqual(['answerPrompt', 'coachPrompt', 'commentPrompt', 'meantPrompt', 'movePrompt', 'planPrompt'])
  // Every call counts, so that a text written right where a model is asked fails here too.
  const calls = files.flatMap((s) => [...s.matchAll(/(?<!function )\bchat\(.*/g)].map((m) => m[0]))
  const given = calls.map((c) => /^chat\([^,]+, [^,]+, (?:(\w+Prompt)\(|(m),)/.exec(c)?.slice(1).find(Boolean) ?? c)
  // `m` is what meaning() in talk.ts asks, which is meantPrompt.
  expect([...new Set(given)].sort()).toEqual(['answerPrompt', 'coachPrompt', 'commentPrompt', 'm', 'movePrompt', 'planPrompt'])
  const example = readFileSync('src/renderer/src/components/CoachSetup.tsx', 'utf8')
  expect(example).toContain("api('coach:explain', { fen: 'r1bqkbnr/")
})

it('an unclear question brings the conversation, the last 12 moves and the legal moves, and nothing else about the game', () => {
  const line = 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O h3 h6'
  const q: CoachQuestionAsked = {
    startFen: START, moves: lan(line), color: 'w', playing: false, question: "why isn't it better to move my knight forward?",
    earlier: [{ question: 'FIRST', answer: 'ONE' }, { question: 'ELSE', answer: 'WHERE', elsewhere: true }],
    opening: 'OPENING', game: { moves: lan(line), result: '1-0', ending: null, from: 0, evals: null, names: ['NAMEONE', 'NAMETWO'] }
  } as CoachQuestionAsked
  expect(unclear(q)).toBe(true)
  const text = textOf(meantPrompt(q))
  for (const sent of ['FIRST', 'ONE', q.question, "It is White's turn", '3: White Nf3', '14: Black h6', 'knight on b1']) expect(text).toContain(sent)
  // Not the first moves, the position, the result, the players or what was said about another position.
  expect(text).not.toMatch(/\b[12]: (White|Black)|ELSE|WHERE|1-0|NAMEONE|NAMETWO|OPENING|[1-8pnbrqkPNBRQK]+\/[1-8pnbrqkPNBRQK]+\//)
})

it('a request for a practice game goes out with the names on offer only', () => {
  const choices = [{ name: 'Italian Game', start: ['e4', 'e5'], eco: 'SECRET' }] as unknown as OpeningChoice[]
  const practice = { positions: [{ id: 'lucena', title: 'Lucena', kind: 'endgame', side: 'white', fen: '8/8/8/8/8/8/8/8 w - - 0 1', note: 'SECRET' }] } as unknown as PracticeContent
  const [, asked] = planPrompt('teach me rook endings', choices, practice)
  expect(asked.content).toBe('Openings: Italian Game\n\nPositions: lucena (Lucena, endgame, player is white)\n\nRequest: teach me rook endings')
  expect(textOf(planPrompt('', choices, practice))).not.toContain('SECRET')
})

it('a bot gets the moves, the position and the legal moves', () => {
  const g = new Chess()
  g.move('e4')
  const [, turn] = movePrompt(g.fen(), g.history(), g.moves({ verbose: true }))
  expect(turn.content.split('\n').map((l) => l.split(':')[0])).toEqual(['You are Black.', 'Moves so far', 'Position (FEN)', 'Legal moves', 'Your move'])
})
