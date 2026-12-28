import { describe, expect, it } from 'vitest'
import { Board, chooseMove, liking, moveToUci, type Style } from '@shared/engine'
import { BUILT_IN_BOTS } from '@shared/bots'

const like = (fen: string, uci: string, style: Style) => {
  const b = new Board(fen)
  return liking(b, b.legal().find((m) => moveToUci(m) === uci)!, style)
}

describe('house bot styles', () => {
  it('gives every house bot a style of its own', () => {
    const styles = BUILT_IN_BOTS.flatMap((b) => (b.kind === 'house' ? [b.level.style] : []))
    expect(new Set(styles).size).toBe(styles.length)
    expect(styles).not.toContain(undefined)
  })

  it('likes the right moves', () => {
    const open = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 1'
    expect(like(open, 'd2d4', 'pawns')).toBe(1)
    expect(like(open, 'f3e5', 'grab')).toBeGreaterThan(like(open, 'b1c3', 'grab'))
    expect(like(open, 'c4f7', 'attack')).toBe(1)
    expect(like(open, 'e1g1', 'defend')).toBe(1)
    expect(like(open, 'e1e2', 'defend')).toBeLessThan(0)
    const trade = '3qk3/8/8/8/8/8/8/3QK3 w - - 0 1'
    expect(like(trade, 'd1d8', 'trade')).toBe(1)
    expect(like(trade, 'd1d2', 'trade')).toBe(0.5)
    // A check is not a threat to take something.
    expect(like('4k3/8/8/8/8/8/8/R3K3 w - - 0 1', 'a1a8', 'grab')).toBe(0)
  })

  it('does not play a bad move for the sake of style', () => {
    // Taking the protected pawn gives check but loses the queen.
    const fen = 'rnbqkbnr/pppp1ppp/8/4p2Q/4P3/8/PPPP1PPP/RNB1KBNR w KQkq - 0 1'
    expect(chooseMove(fen, { depth: 3, quiesce: true, noise: 0, blunder: 0, timeMs: 5000, style: 'attack', taste: 70 })).not.toBe('h5f7')
  })
})
