import { Chess } from 'chess.js'
import { expect, it } from 'vitest'
import { standing, type Evaluation } from '@shared/review'
import { whyBetter } from '@shared/why-better'

/** The scores are White's. A line starts with the better move, or with the answer to the one that was played. */
const why = (fen: string, played: string, was: [number, ...string[]], now: [number, ...string[]], mates: { was?: number; now?: number } = {}) => {
  const after = new Chess(fen)
  const uci = after.move(played).lan
  const look = (from: string, [cp, ...sans]: [number, ...string[]], mate?: number): Evaluation => { const g = new Chess(from), line = sans.map((s) => g.move(s).lan); return { cp, ...(mate === undefined ? {} : { mate }), best: line[0] ?? null, line } }
  const a = look(fen, was, mates.was)
  return whyBetter({ fen, uci, bestUci: a.best!, came: null, was: a, now: look(after.fen(), now, mates.now) })
}
const KNIGHT = 'rnbqkb1r/p2p2pp/1p1PpP2/2p5/2P2n2/5N2/PP3PPP/RNBQKB1R b KQkq - 0 9'

it('says what only the strongest move does for the piece that was lost, and then what the other move did', () => {
  const w = why(KNIGHT, 'gxf6', [-100, 'Qxf6', 'Nc3', 'Bb7'], [250, 'Bxf4', 'Bb7', 'Nc3'])
  expect(w.best).toBe('It protects your knight on f4.')
  expect(w.yours).toBe('You played gxf6, which left your knight on f4 under attack. Your opponent can take it with Bxf4.')
})
it('compares the two moves when the board shows no reason', () => {
  const w = why('8/8/4k3/8/4K3/4P3/8/8 w - - 0 1', 'Kf4', [300, 'Kd4', 'Kd6', 'e4'], [0, 'Kf6', 'e4', 'Ke6'])
  expect(w).toEqual({ best: '', yours: 'After Kd4, you are clearly better. After your move, Kf4, the position is about equal.' })
})
it('uses winning chances when both moves leave the same side ahead', () => {
  expect(why('8/8/4k3/8/4K3/4P3/8/8 w - - 0 1', 'Kf4', [440, 'Kd4', 'Kd6', 'e4'], [190, 'Kf6', 'e4', 'Ke6']).yours).toBe('Stockfish puts your winning chances at 83% after Kd4, and at 67% after your move, Kf4.')
})
it('names a checkmate that was there', () => {
  const fen = '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1'
  expect(why(fen, 'h3', [0, 'Rd8#'], [500, 'h6', 'Rd8+', 'Kh7'], { was: 1 })).toEqual({ best: 'It is checkmate.', yours: 'You played h3, and then there was no forced checkmate.' })
})
it('names a checkmate that the move allowed', () => {
  const w = why('3r2k1/5ppp/8/8/8/8/3R1PPP/6K1 w - - 0 1', 'Rb2', [500, 'Rxd8#'], [0, 'Rd1#'], { was: 1, now: -1 })
  expect(w.best).toBe('It is checkmate.')
  expect(w.yours).toBe('You played Rb2. That lets your opponent play Rd1#, which is checkmate.')
})
it('does not call a piece free when Stockfish expects it to be won back', () => {
  // Taking on e5 loses the knight again to the check on a5.
  const fen = 'rnbqkbnr/pp2pppp/2p5/4p3/4P3/5N2/PPP2PPP/RNBQKB1R w KQkq - 0 5'
  expect(why(fen, 'a3', [30, 'Nxe5', 'Qa5+', 'Nc3', 'Qxe5'], [0, 'Qxd1+', 'Kxd1', 'f6']).best).not.toContain('for free')
})
it('calls an even trade a trade', () => {
  const w = why('3r1b2/1bp1qppk/p4n1p/2p5/P1B1PB2/2N2P2/2Q3PP/3R3K b - - 0 25', 'a5', [0, 'Rxd1+', 'Nxd1', 'Nh5'], [150, 'Rxd8', 'Qxd8', 'e5'])
  expect(w.best).toContain('It trades rooks on d1')
})
it('does not praise the strongest move for what the other one did as well', () => {
  const w = why('b7/P3k3/2n5/5rpp/2N5/6N1/1P5P/R3K3 b Q - 4 27', 'Rf7', [0, 'Rb5', 'Kd2', 'Rb4'], [200, 'Nxh5', 'Rh7', 'Ng3'])
  expect(w.best).not.toContain('out of danger')
})
it('does not blame a move for a capture that follows the strongest move, too', () => {
  const w = why('8/4r3/5k1p/p4PpP/4K3/6p1/P1R5/4R3 w - - 0 47', 'Kd3', [0, 'Kf3', 'Rxe1', 'Kxg3'], [-300, 'Rxe1', 'Kd2', 'Rg1'])
  expect(w.yours).not.toContain('lets')
  expect(w.yours).toContain('After your move, Kd3,')
})
it('does not say the same thing twice', () => {
  const w = why('r1bq1rk1/pp3ppp/2nbp3/8/3N2P1/2PB4/P1P2PP1/R1BQK2R b KQ - 3 11', 'Qc7', [100, 'g6', 'Bh6', 'Re8'], [400, 'Bxh7+', 'Kh8', 'Be4+'])
  expect(w.best.match(/h7/g)?.length ?? 0).toBeLessThan(2)
})
it('says what the strongest move prevents when it does nothing else that shows', () => {
  const mate = why('2r2r1k/Q5p1/1p5p/5q2/3B4/P5Pb/1P3P2/R3R1K1 b - - 2 30', 'Qf3', [0, 'Rf7', 'Qxb6', 'Kh7'], [0, 'Qxg7#'], { now: 1 })
  expect(mate.best).toMatch(/^It stops Qxg7#\./)
  const pawn = why('r5k1/3n2p1/2ppq1np/4p3/1PP1P3/3QPN1P/6P1/3R2K1 b - - 4 24', 'd5', [0, 'Nf6', 'b5', 'cxb5', 'cxb5'], [200, 'exd5', 'cxd5', 'Qxd5', 'Qxd5', 'Rxd5', 'Nf6'])
  expect(pawn).toEqual({ best: 'It avoids losing your pawn.', yours: 'You played d5. That lets your opponent play exd5, taking your pawn on d5 for free.' })
})
it('says when a move gives more than it takes at first', () => {
  const w = why('rn1q1rk1/p4p2/3p2pP/1ppPn3/7P/2P1RB2/PPQN1P2/4R1K1 w - - 0 22', 'Be4', [200, 'Rxe5', 'dxe5', 'd6'], [0, 'Qxh4', 'Bg2', 'Nbd7'])
  expect(w.best).toMatch(/^It gives your rook for your opponent's knight on e5/)
})
it('names the piece that was a shield', () => {
  // The knight on e4 stood between the two rooks.
  const open = why('4r1k1/5ppp/8/8/4N3/7P/5PP1/4R1K1 w - - 0 1', 'Nc5', [300, 'f3', 'f5', 'Nc3'], [-500, 'Rxe1+', 'Kh2', 'Re2'])
  expect(open.yours).toBe("You played Nc5. Your knight was shielding your rook on e1 from your opponent's rook on e8. That lets your opponent play Rxe1+, taking your rook on e1 for free.")
})
it('does not claim that nothing is lost when the line stops before the last capture', () => {
  // The queen that takes on f4 is taken back by the pawn.
  const fen = '1k1r3r/pp3p1p/1qn1bbpQ/1P6/8/P3PN2/3B1PPP/2R1KB1R b K - 0 16'
  const w = why(fen, 'Na5', [-4, 'Ne5', 'Qf4', 'Qd6', 'Bb4', 'Nd3+', 'Bxd3', 'Qxf4'], [414, 'Qf4+', 'Ka8', 'Qxf6', 'Nb3', 'Qb2', 'g5', 'Be2'])
  expect(w.best).not.toContain('avoids losing')
})
it('does not name an attack by a piece that is traded off', () => {
  const w = why('r1bq1rk1/ppp2pp1/3p1n1p/6B1/3pP3/P2P3P/1PP1BKP1/RN1Q1R2 w - - 0 11', 'Bh4', [0, 'Bxf6', 'Qxf6+', 'Kg1'], [-200, 'Nxe4+', 'dxe4', 'Qxh4+'])
  expect(w.best).toBe("It trades your bishop for your opponent's knight on f6.")
})

it('sees a position from the side of the one who holds it', () => {
  expect(standing({ cp: 500, best: null }, 'w')).toBe('winning')
  expect(standing({ cp: 500, best: null }, 'b')).toBe('lost')
  expect(standing({ cp: 0, mate: -3, best: null }, 'b')).toBe('winning')
  expect(standing({ cp: 0, mate: -3, best: null }, 'w')).toBe('lost')
  expect(standing({ cp: -150, best: null }, 'w')).toBe('level')
})
