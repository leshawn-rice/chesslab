import type { GameRecord } from './api'

export const ENDINGS = ['Checkmate', 'Time', 'Resignation', 'Abandoned', 'Stalemate', 'Agreement', 'Repetition', '50-move rule', 'Insufficient material', 'Unfinished'] as const
export type Ending = (typeof ENDINGS)[number]
const WORDS: Array<[RegExp, Ending]> = [
  [/^Checkmate$/, 'Checkmate'], [/^Out of time/, 'Time'], [/ resigned$/, 'Resignation'], [/ left the game$/, 'Abandoned'], [/^Stalemate$/, 'Stalemate'],
  [/^Draw agreed$| accepted your draw offer$/, 'Agreement'], [/^Threefold repetition$/, 'Repetition'], [/^Fifty moves/, '50-move rule'], [/^Not enough pieces/, 'Insufficient material']
]
/** How a game ended, in a word, or null when that is not known or it is still being played. */
export const endingWord = (g: Pick<GameRecord, 'result' | 'ending' | 'botId'>): Ending | null =>
  g.result === '*' ? (g.botId === 'imported' ? 'Unfinished' : null) : WORDS.find(([said]) => said.test(g.ending))?.[1] ?? null

/** What White and Black are called, for questions that use a name. */
export function sides(g: Pick<GameRecord, 'botId' | 'botName' | 'playerColor'>): [string, string] | undefined {
  const names = g.botId === 'imported' ? g.botName.split(' vs. ') : g.playerColor === 'w' ? ['', g.botName] : [g.botName, '']
  return names.length === 2 ? [names[0], names[1]] : undefined
}
