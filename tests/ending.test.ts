import { expect, it } from 'vitest'
import { endingWord } from '@shared/ending'
import { fromPgn } from '@shared/pgn'

const read = (termination: string, result: string, site = 'Chess.com', moves = '1. e4 e5 2. Nf3 Nc6') =>
  endingWord(fromPgn(`[Site "${site}"]\n[White "Ann"]\n[Black "Bo"]\n[Result "${result}"]\n${termination && `[Termination "${termination}"]\n`}\n${moves} ${result}`, { id: 'g', stamp: '2026-12-27T10:00:00Z' }))

it('says in a word how imported games ended', () => {
  expect(['Ann won by resignation', 'Ann won on time', 'Ann won - game abandoned'].map((t) => read(t, '1-0'))).toEqual(['Resignation', 'Time', 'Abandoned'])
  expect(['Game drawn by agreement', 'Game drawn by repetition', 'Game drawn by stalemate', 'Game drawn by insufficient material', 'Game drawn by 50-move rule', 'Game drawn by timeout vs insufficient material'].map((t) => read(t, '1/2-1/2')))
    .toEqual(['Agreement', 'Repetition', 'Stalemate', 'Insufficient material', '50-move rule', 'Time'])
  expect(read('', '1-0', '?', '1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7#')).toBe('Checkmate')
  expect(read('', '*')).toBe('Unfinished')
  const lichess = 'https://lichess.org/abcdefgh'
  expect([read('Normal', '1-0', lichess), read('Normal', '1/2-1/2', lichess), read('Time forfeit', '0-1', lichess), read('Abandoned', '0-1', lichess)]).toEqual(['Resignation', 'Agreement', 'Time', 'Abandoned'])
})
it('does not guess when the file does not say', () => {
  expect([read('', '1-0'), read('', '1/2-1/2'), read('Normal', '1-0', '?')]).toEqual([null, null, null])
})
it('knows the endings of games played here', () => {
  const g = (ending: string, result: '*' | '1-0' | '1/2-1/2' = '1-0') => endingWord({ ending, result, botId: 'pip' })
  expect([g('You resigned'), g('Out of time'), g('Out of time, but a lone king cannot win', '1/2-1/2'), g('Pip accepted your draw offer', '1/2-1/2'), g('Not enough pieces to mate', '1/2-1/2'), g('', '*')]).toEqual(['Resignation', 'Time', 'Time', 'Agreement', 'Insufficient material', null])
})
