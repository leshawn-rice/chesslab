import { describe, expect, it } from 'vitest'
import { Chess } from 'chess.js'
import { Store } from '../src/main/store'
import { ratingHistory } from '@shared/rating'
import { toPgn } from '@shared/pgn'
import { openingName } from '@shared/openings'
import type { GameRecord, Puzzle } from '@shared/api'

const puzzle = (id: string, rating = 600, themes = ['fork']): Puzzle => ({ id, fen: '', moves: [], rating, themes })
const game: GameRecord = { id: 'g', createdAt: '2026-12-27T10:00:00Z', updatedAt: '', botId: 'pip', botName: 'Pip', botRating: 600, playerColor: 'b', startFen: new Chess().fen(), moves: ['f2f3', 'e7e5', 'g2g4', 'd8h4'], result: '0-1', ending: 'Checkmate', clock: null, timeLeft: null, assisted: false, evals: null }

describe('store', () => {
  it('saves, updates and deletes games', () => {
    const s = new Store(':memory:')
    s.saveGame(game)
    s.saveGame({ ...game, ending: 'Changed' })
    expect(s.games()).toHaveLength(1)
    expect(s.game('g')!.ending).toBe('Changed')
    s.deleteGame('g')
    expect(s.games()).toEqual([])
  })
  it('brings a missed puzzle back tomorrow, then less and less often', () => {
    let now = new Date('2026-12-27T10:00:00Z')
    const s = new Store(':memory:', () => now)
    const all = [puzzle('a'), puzzle('b', 1500)]
    s.recordPuzzle(all[0], false)
    expect(s.progress()).toMatchObject({ puzzlesDue: 0, puzzleRating: 584 })
    now = new Date('2026-12-28T10:00:01Z')
    expect(s.nextPuzzle(all, { review: true })!.id).toBe('a')
    s.recordPuzzle(all[0], true)
    expect(s.progress()).toMatchObject({ puzzlesDue: 0, puzzleRating: 584, puzzlesSolved: 1 })
    now = new Date('2026-12-31T10:00:02Z')
    expect(s.progress().puzzlesDue).toBe(1)
    expect(s.nextPuzzle(all, {})!.id).toBe('b')
    expect(s.nextPuzzle(all, { theme: 'pin' })).toBeNull()
  })
  it('keeps a finished lesson finished when it is reopened', () => {
    const s = new Store(':memory:')
    s.saveLesson({ id: 'l', step: 3, done: true })
    s.saveLesson({ id: 'l', step: 0, done: false })
    expect(s.progress().lessons.l).toEqual({ step: 0, done: true })
  })
})

describe('games', () => {
  it('count toward the rating only when played without help', () => {
    expect(ratingHistory([game])).toEqual([600, 620])
    expect(ratingHistory([{ ...game, assisted: true }, { ...game, result: '*' }, { ...game, botRating: null }])).toEqual([600])
  })
  it('export as PGN that reads back', () => {
    const g = new Chess()
    g.loadPgn(toPgn(game))
    expect(g.history()).toEqual(['f3', 'e5', 'g4', 'Qh4#'])
    expect(g.getHeaders()).toMatchObject({ White: 'Pip', Black: 'You', Result: '0-1' })
  })
})

describe('opening names', () => {
  it.each([[['e2e4', 'e7e6', 'd2d4'], 'French Defense'], [['e2e4', 'e7e5'], null], [['a2a3', 'a7a6'], null], [['e2e4', 'c7c5'], 'Sicilian Defense']])('%j', (moves, name) => expect(openingName(moves)).toBe(name))
})
