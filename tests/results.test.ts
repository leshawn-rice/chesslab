import { Chess } from 'chess.js'
import { expect, it } from 'vitest'
import type { GameRecord } from '@shared/api'
import type { GameFindings } from '@shared/insights'
import { openingResults } from '@shared/results'

const game = (result: string, moves: string[], startFen = new Chess().fen()) => ({ result, moves, startFen }) as GameRecord
it('counts results by opening and color, with how many games are behind the chances', () => {
  const sicilian = ['e2e4', 'c7c5'], french = ['e2e4', 'e7e6']
  const found = (afterOpening: number | null) => ({ afterOpening }) as GameFindings
  expect(openingResults([
    { game: game('0-1', sicilian), color: 'b', found: found(60) }, { game: game('1/2-1/2', sicilian), color: 'b', found: found(null) }, { game: game('1-0', sicilian), color: 'b' },
    { game: game('*', sicilian), color: 'b' }, { game: game('1-0', french), color: 'w' }, { game: game('1-0', [], '4k3/8/8/8/8/8/8/3QK3 w - - 0 1'), color: 'w' }
  ])).toEqual([
    { name: 'Sicilian Defense', color: 'b', games: 3, wins: 1, draws: 1, losses: 1, points: 1.5, chance: 60, reviewed: 1 },
    { name: 'French Defense', color: 'w', games: 1, wins: 1, draws: 0, losses: 0, points: 1, chance: null, reviewed: 0 }
  ])
})
