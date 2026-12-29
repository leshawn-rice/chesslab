import { describe, expect, it } from 'vitest'
import { fromPgn, splitPgn, toPgn } from '@shared/pgn'
import { readTree } from '@shared/tree'
import { openingName } from '@shared/openings'

const ids = { id: 'x', stamp: '2026-01-01T00:00:00Z' }
const two = '[White "Ann"]\r\n[Black "Bo"]\r\n[Result "1-0"]\r\n\r\n1. e4 e5 {[%clk 0:01:00] a note}\r\n2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0\r\n\r\n[White "Cy"]\r\n[Black "Di"]\r\n\r\n1. d4 d5 *\r\n'

describe('PGN import', () => {
  it('reads every game in a file', () => {
    const games = splitPgn(two).map((p) => fromPgn(p, ids))
    expect(games.map((g) => [g.botName, g.moves.length, g.result])).toEqual([['Ann vs. Bo', 7, '1-0'], ['Cy vs. Di', 2, '*']])
  })
  it('reads moves without headers', () => expect(splitPgn('1. e4 e5\n').map((p) => fromPgn(p, ids).moves)).toEqual([['e2e4', 'e7e5']]))
  it('keeps names with quotes and backslashes when a game is saved and read again', () => {
    const g = { ...fromPgn(splitPgn(two)[0], ids), botName: 'Ann "The Fork" Lee vs. B\\o' }
    expect(fromPgn(toPgn(g), ids)).toMatchObject({ botName: g.botName, moves: g.moves })
  })
  it('reads malformed files quickly, whatever their length', () => {
    const n = 200_000, odd = ['\n'.repeat(n) + '1. e4 *', '\r'.repeat(n) + '1. e4 *', `[White "a"]\n${'\n'.repeat(n)}1. e4 *`, `[White "a${' '.repeat(n)}b"]\n\n1. e4 *`, `[White "a"${' '.repeat(n)}x\n1. e4 *`]
    const start = performance.now()
    for (const pgn of odd) try { fromPgn(pgn, ids) } catch { /* Refusing is fine, as long as it is quick. */ }
    readTree(`1. e4 {${'[%'.repeat(n)}} e5 *`)
    expect(performance.now() - start).toBeLessThan(2000)
  })
  it('explains an illegal game in plain words', () => expect(() => fromPgn('[White "Ann"]\n\n1. e4 e4 *', ids)).toThrow(/Ann vs\./))
})

describe('opening names', () => {
  const name = (...m: string[]) => openingName(m)
  it('waits until only one opening fits', () => {
    expect(name('e2e4', 'e7e5', 'g1f3', 'b8c6')).toBeNull()
    expect(name('e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4')).toBe('Italian Game')
    expect(name('e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5')).toMatch(/^Italian Game/)
    expect(name('e2e4', 'c7c5')).toMatch(/^Sicilian/)
  })
})
