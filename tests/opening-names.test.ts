import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { openingAt } from '@shared/opening-names'

const at = (line: string) => {
  const g = new Chess()
  return openingAt(line.split(' ').map((m) => g.move(m).lan))
}

describe('openingAt', () => {
  it('names the variation, its family and its code', () =>
    expect(at('e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6')).toEqual({ eco: 'B90', name: 'Sicilian Defense: Najdorf Variation', family: 'Sicilian Defense', variation: 'Najdorf Variation', ply: 10 }))
  it('gets more specific as the game goes on', () => {
    expect(at('e4 c5')?.name).toBe('Sicilian Defense')
    expect(at('e4 c5 c4 d6 Nf3')?.name).toBe('Sicilian Defense: Staunton-Cochrane Variation')
  })
  it('recognizes another order of moves', () => expect(at('c4 e6 Nc3 d5 d4')?.name).toBe(at('d4 d5 c4 e6 Nc3')?.name))
  it('keeps the last name after the known lines end', () => expect(at('e4 c6 d4 d5 e5 a6 a3 a5 h3 h6 Ra2 Ra6')?.family).toBe('Caro-Kann Defense'))
  it('handles castling, en passant and promotion', () => {
    const g = new Chess()
    const line = 'e4 e5 Nf3 Nc6 Bc4 Bc5 O-O Nf6 d4 exd4 e5 d5 exf6 dxc4 fxg7 Rg8'.split(' ').map((m) => g.move(m).lan)
    expect(openingAt(line)?.family).toBe('Italian Game')
    expect(openingAt(['e2e4', 'a7a6', 'e4e5', 'd7d5', 'e5d6', 'c7c5', 'd6d7', 'e8e7', 'd7d8q'])).not.toBeNull()
  })
  it('has no name for no moves, or for a game from another position', () => {
    expect(openingAt([])).toBeNull()
    expect(openingAt(['e4e5'])).toBeNull()
  })
  it('names 1000 openings quickly', () => {
    const line = 'e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3 a7a6 c1g5 e7e6 f2f4 f8e7 d1f3 d8c7'.split(' ')
    openingAt(line)
    const start = performance.now()
    for (let i = 0; i < 1000; i++) openingAt(line)
    expect(performance.now() - start).toBeLessThan(500)
  })
})
