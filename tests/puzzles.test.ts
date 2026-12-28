import { describe, expect, it } from 'vitest'
import type { Puzzle } from '@shared/api'
import { asGood, COLLECTIONS, explain, fits, PUZZLE_OPENINGS, readPuzzles, savesPiece, writePuzzle } from '@shared/puzzles'
import { describeDetail } from '@shared/weakness'
import { cleared, readBackup, writeBackup } from '../src/main/backup'
import { loadPuzzles } from '../src/main/content'
import { Store } from '../src/main/store'

const all = loadPuzzles('content')
const p = (id: string, rating: number, more: Partial<Puzzle> = {}): Puzzle => ({ id, fen: 'f', moves: ['a1a2', 'a2a3'], rating, themes: ['fork'], ...more })

describe('the puzzle library', () => {
  it('has enough puzzles behind every ready-made collection and opening', () => {
    for (const c of COLLECTIONS) expect(all.filter((x) => fits(x, c.choice)).length, c.name).toBeGreaterThan(200)
    for (const o of Object.keys(PUZZLE_OPENINGS)) expect(all.filter((x) => x.opening === o).length, o).toBeGreaterThan(80)
    expect(new Set(all.map((x) => x.id)).size).toBe(all.length)
  })
  it('reads back what it wrote', () => {
    const two = [p('a', 900, { opening: 'french' }), p('b', 1000, { themes: [] })]
    expect(readPuzzles(two.map(writePuzzle).join('\r\n') + '\r\n')).toEqual(two)
  })
  it('explains every kind of puzzle without a gap', () => {
    for (const x of all.filter((_, i) => i % 97 === 0)) {
      const text = explain(x)
      expect(text.length, x.id).toBeGreaterThan(15)
      expect(text, x.id).not.toMatch(/undefined|null|NaN|\s\s|\.\./)
    }
  })
})

describe('protecting your own pieces', () => {
  // The knight on e5 is attacked by the pawn on d6 and nothing protects it.
  const fen = '4k3/pp3ppp/3p4/4N3/8/8/PP3PPP/4K3 w - - 0 1'
  it('knows a move that only saves a piece', () => {
    expect(savesPiece(fen, ['e5f3', 'e8e7'])).toBe(true)
    expect(savesPiece(fen, ['a2a3', 'd6e5'])).toBe(false)
  })
  it('is what hanging pieces lead to, while missed ones lead to taking', () => {
    expect(describeDetail('allowed:hanging').theme).toBe('keepSafe')
    expect(describeDetail('missed:hanging').theme).toBe('hangingPiece')
  })
})

describe('other solutions', () => {
  // White is to move after Black's first move.
  const quiet: Puzzle = { id: 'q', fen: '4k3/8/8/8/8/8/4P3/4K3 b - - 0 1', moves: ['e8e7', 'e2e4'], rating: 1000, themes: [] }
  const mate: Puzzle = { id: 'm', fen: '7k/5ppp/8/8/8/8/8/R3K3 b - - 0 1', moves: ['h8g8', 'a1a8'], rating: 600, themes: ['mateIn1'] }
  it('takes a move that is nearly as good, and no worse one', () => {
    expect(asGood(quiet, 1, { cp: 300, best: null }, { cp: 270, best: null })).toBe(true)
    expect(asGood(quiet, 1, { cp: 300, best: null }, { cp: 200, best: null })).toBe(false)
    // The solution wins, but only a much deeper look shows it. The other move draws.
    expect(asGood(quiet, 1, { cp: 27, best: null }, { cp: 0, best: null })).toBe(false)
  })
  it('wants checkmate just as soon when the solution mates', () => {
    expect(asGood(mate, 1, { cp: 0, mate: 0, best: null }, { cp: 900, best: null })).toBe(false)
    expect(asGood(mate, 1, { cp: 0, mate: 0, best: null }, { cp: 0, mate: 3, best: null })).toBe(false)
  })
})

describe('choosing', () => {
  const pool = [...Array.from({ length: 60 }, (_, i) => p(`x${i}`, 400 + i * 20)), p('o', 600, { opening: 'french' })]
  it('follows the level, the opening and the collection', () => {
    const s = new Store(':memory:'), mine = s.progress().puzzleRating
    expect(s.nextPuzzle(pool, { level: 'harder' }, () => 0)!.rating).toBeGreaterThan(mine + 150)
    expect(s.nextPuzzle(pool, { opening: 'french' })!.id).toBe('o')
    s.changeCollections({ do: 'create', id: 'c', name: ' Mine ', puzzle: 'x1' })
    s.changeCollections({ do: 'add', id: 'c', puzzle: 'x2' })
    expect(s.collections()).toEqual([{ id: 'c', name: 'Mine', puzzles: ['x1', 'x2'] }])
    s.recordPuzzle(pool[1], true)
    // The one not seen yet comes first, and then they go round.
    expect(s.nextPuzzle(pool, { collection: 'c' })!.id).toBe('x2')
    expect(s.nextPuzzle(pool, { collection: 'c', skip: 'x2' })!.id).toBe('x1')
    expect(() => s.changeCollections({ do: 'create', id: 'd', name: 'mine' })).toThrow(/already/)
    s.changeCollections({ do: 'remove', id: 'c', puzzle: 'x1' })
    expect(s.collections()[0].puzzles).toEqual(['x2'])
    s.close()
  })
  it('keeps collections in a backup, and clears them with the progress', () => {
    const s = new Store(':memory:'), now = new Date('2026-12-28T00:00:00Z')
    s.changeCollections({ do: 'create', id: 'c', name: 'Mine', puzzle: 'x1' })
    s.changeCollections({ do: 'create', id: 'd', name: 'Empty' })
    const kept = s.collections(), { data } = readBackup(writeBackup(s.dump(), now), () => true)
    s.load(cleared(s.dump(), 'progress', now))
    expect(s.collections()).toEqual([])
    s.load(data)
    expect(s.collections()).toEqual(kept)
    s.close()
  })
})
