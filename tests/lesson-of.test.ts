import { Chess } from 'chess.js'
import { expect, it } from 'vitest'
import { momentOf, type CoachView } from '@shared/coach'
import { lessonOf, settle } from '@shared/lesson-of'

/** A move with what Stockfish says before and after it: the better move, the best answer, and the scores for White. */
const learn = (fen: string, move: string, best: string, reply: string, was: { cp: number; mate?: number }, now: { cp: number; mate?: number }, color: 'w' | 'b' | null = new Chess(fen).turn()) => {
  const uci = new Chess(fen).move(move).lan, after = new Chess(fen)
  after.move(uci)
  const view: CoachView = { startFen: fen, moves: [uci], color, playing: false }
  return lessonOf(momentOf(view, { ...was, best: new Chess(fen).move(best).lan }, { ...now, best: new Chess(after.fen()).move(reply).lan }), view)
}
it.each([
  ['a guard that leaves', 'r1b1k2r/ppp1bpp1/1n3n2/3p3p/6P1/5P1B/PPPN1N1P/R1B1K2R w KQkq - 0 12', 'Bg2', 'g5', 'hxg4', -200, -600, /bishop on h3 was protecting your pawn on g4/, /ask what it is doing/],
  ['a guard that is blocked', 'r1bqk1nr/ppp1p2p/7b/5ppQ/3n4/2N1B1N1/PPPK1PPP/R4B1R b kq - 1 9', 'Kd7', 'Kf8', 'Bxd4', 100, 600, /king now stands between your queen and your knight on d4/, /stepping in the way/],
  ['a threat that is ignored', 'r6r/pppbbpp1/1n1k1n2/3p4/6P1/8/PPPN1NBP/1RB1R1K1 w - - 7 17', 'Rf1', 'Nc4+', 'Bxg4', 100, -300, /already a threat to your pawn on g4/, /what it attacks now/],
  ['a piece put where it is taken', '2kr1bnr/p4ppp/1pp5/3pnq2/8/P1N2P1P/1PPBP2P/R2QKBR1 w - - 4 12', 'Rg4', 'f4', 'Nxg4', 0, -300, /knight was already watching g4, and it is worth less than your rook/, /who can take there/],
  ['an opened line', 'r2qk2r/ppp1bp2/2n1b2p/1Q1N4/3Pp3/7P/PPP2PP1/R3KBNR w KQkq - 4 12', 'Nf4', 'Nxe7', 'Qxd4', 300, 0, /in the way of your opponent's queen/, /along the lines behind it/],
  ['a missed capture', '4kb1r/2p1pppp/3p4/7R/8/2q5/2PPP3/2BQK1N1 w k - 0 13', 'Rb5', 'dxc3', 'Qg3+', 900, 300, /queen on c3 was not protected/, /every capture you have/],
  ['a pawn taken in passing', 'r1bqk2r/ppp2ppp/1n3n2/3p4/1b1p2P1/5P1B/PPPNPN1P/R1BQK2R w KQkq - 2 8', 'e4', 'O-O', 'dxe3', -100, -500, /taken in passing/, /two squares/],
  ['a delayed castling', 'r1b4r/pppkbpp1/1n3n2/3p4/6P1/8/PPPN1NBP/R1B1K2R w KQ - 1 14', 'Rb1', 'O-O', 'Rh4', 150, -200, /king was still in the center/, /castle/]
] as const)('%s', (_n, fen, move, best, reply, was, now, idea, next) => {
  const l = learn(fen, move, best, reply, { cp: was }, { cp: now })!
  expect(l.idea).toMatch(idea)
  expect(l.next).toMatch(next)
})
it('does not take an even trade for a lost piece', () => {
  // Black takes a bishop on d2 with the knight, and White takes back.
  for (const [move, reply] of [['Nxd2', 'Qxd2'], ['Nxd2', 'Kxd2']] as const) {
    expect(learn('r3r1k1/ppp2ppp/2np1q2/8/2P1n1b1/P3PN2/1PQBBPPP/R3K2R b KQ - 0 14', move, 'Bf5', reply, { cp: -200 }, { cp: 0 })?.idea ?? '').not.toMatch(/already watching/)
  }
})
it('gives the material a line wins as the reason, not a threat', () => {
  // 2...f6 lets White take on e5, because taking back costs Black a rook.
  const fen = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2', after = new Chess(fen)
  after.move('f6')
  const lines = (sans: string[], from: string) => { const g = new Chess(from); return sans.map((s) => g.move(s).lan) }
  const view: CoachView = { startFen: fen, moves: ['f7f6'], color: 'b', playing: false }, now = lines(['Nxe5', 'fxe5', 'Qh5+', 'g6', 'Qxe5+', 'Qe7', 'Qxh8', 'Nf6'], after.fen())
  const l = lessonOf(momentOf(view, { cp: 30, best: 'b8c6', line: lines(['Nc6', 'Bb5', 'a6'], fen) }, { cp: 250, best: now[0], line: now }), view)!
  expect(l.idea).toBe('The answer Nxe5 wins a lot of material for your opponent a few moves later.')
})
it('claims a win of material only when the score agrees', () => {
  const fen = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2', after = ['Nxe5', 'fxe5', 'Qh5+', 'g6', 'Qxe5+', 'Qe7', 'Qxh8', 'Nf6']
  expect(withLines(fen, 'f6', ['Nc6', 'Bb5', 'a6'], after, 30, 10)?.idea ?? '').not.toMatch(/wins|would have won/)
})
it('names the material a big mistake loses, however much the score drops', () => {
  const l = withLines('r1bk3r/pp2b1pp/5n2/2p3B1/8/6P1/P3P1BP/R3K1NR b KQ - 0 14', 'Ne4', ['h6', 'Bxf6', 'Bxf6'], ['Bxe7+', 'Kxe7', 'Bxe4', 'Rb8', 'Nf3'], 150, 700)!
  expect(l.idea).toBe('The answer Bxe7+, then Kxe7 and Bxe4, wins the value of a knight or bishop for your opponent.')
})
it('says when a line only wins back what was lost', () => {
  const l = withLines('rnbqkb1r/pppp1ppp/5n2/4N3/4P3/8/PPPP1PPP/RNBQKB1R b KQkq - 0 3', 'Bd6', ['d6', 'Nf3', 'Nxe4', 'd4', 'd5'], ['d4', 'O-O', 'Bd3'], 0, 160)!
  expect(l.idea).toBe('The line d6, then Nf3 and Nxe4, would have won back a pawn.')
})
it('calls a trade even only when both sides take the same', () => {
  // Rxg7 takes a pawn and keeps it, but the score is too level to call it a win.
  const l = withLines('5kr1/1rq2pp1/2b1p2p/pp2P2N/2pP2R1/2P3P1/3Q1P2/R3K3 w Q - 14 28', 'Nf4', ['Rxg7', 'Rxg7', 'Nxg7', 'Kxg7', 'O-O-O'], ['Ke7', 'Kf1', 'Kd8'], 40, -90)!
  expect(l.idea).not.toMatch(/^An exchange/)
})
it('says that the king is under attack when that is worth far more than the pawn', () => {
  const l = withLines('2Q5/7p/5ppk/p1pB4/2Pp4/3P2P1/P2b1PKP/4q3 b - - 5 32', 'Qe2', ['Qe7'], ['Qf8+', 'Kg5', 'h4+', 'Kh5', 'Qxf6', 'g5', 'Bf3+'], 70, 831)!
  expect(l.idea).toBe('After Qf8+, your king comes under attack, with one check after another.')
})
it('says when the right square was taken with the wrong piece, or a piece in danger went to the wrong square', () => {
  expect(learn('4k3/8/8/3p4/4P3/2N5/8/3RK3 w - - 0 1', 'Rxd5', 'Nxd5', 'Ke7', { cp: 900 }, { cp: 500 })!.idea).toBe('Taking on d5 was right, but the knight was the one to do it.')
  expect(learn('4k3/7p/8/8/3p4/2N5/7P/4K3 w - - 0 1', 'Na2', 'Ne4', 'Ke7', { cp: 200 }, { cp: 0 })!.idea).toBe('Your knight on c3 was in danger, so it had to move, but there was a better square for it.')
})
it('puts checkmate first, and names a back rank mate only when it is one', () => {
  const back = learn('3r2k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', 'Ra1', 'Rxd8#', 'Rd1+', { cp: 0, mate: 1 }, { cp: 0, mate: -2 })!
  expect(back.idea).toBe('You had a forced checkmate here.')
  const lost = learn('3r2k1/5ppp/8/8/8/8/R4PPP/6K1 w - - 0 1', 'Ra7', 'h3', 'Rd1#', { cp: 0 }, { cp: 0, mate: -1 })!
  expect(lost.idea).toMatch(/back rank checkmate/)
  const plain = learn('rnbqkbnr/ppppp3/5p1p/6N1/3PP3/8/PPP2PPP/RNBQKB1R b KQkq - 0 4', 'fxg5', 'hxg5', 'Qh5#', { cp: -100 }, { cp: 0, mate: 1 })!
  expect(plain.idea).toBe('')
  expect(plain.next).toMatch(/each check/)
})
/** Like `learn`, with the lines the engine expects before and after the move. */
const withLines = (fen: string, move: string, before: string[], after: string[], was: number, now: number) => {
  const read = (from: string, sans: string[]) => { const g = new Chess(from); return sans.map((s) => g.move(s).lan) }
  const g = new Chess(fen), uci = g.move(move).lan, a = read(fen, before), b = read(g.fen(), after)
  const view: CoachView = { startFen: fen, moves: [uci], color: new Chess(fen).turn(), playing: false }
  return lessonOf(momentOf(view, { cp: was, best: a[0], line: a }, { cp: now, best: b[0], line: b }), view)!
}
it('names a tactic only when the line of the engine shows it at once', () => {
  const FORK = 'r5r1/pk3pp1/1pp5/5b2/1P1RN2b/3R4/P1P5/7K b - - 2 35'
  const allowed = withLines(FORK, 'Be1', ['Rad8', 'Rxd8', 'Rxd8'], ['Nd6+', 'Kc7', 'Nxf5', 'Bxb4'], -500, -150)
  expect(allowed.idea).toBe('Now your opponent has a fork: Nd6+, then Kc7 and Nxf5. A fork is one piece attacking two at once.')
  expect(allowed.next).toMatch(/one enemy piece could attack two of yours/)
  // Without a line there is no proof.
  expect(learn(FORK, 'Be1', 'Rad8', 'Nd6+', { cp: -500 }, { cp: -150 })!.idea).not.toMatch(/fork/)
  const missed = withLines('rnbr2k1/pppp1pp1/3b1q2/3p1P1p/1P1P4/5N2/P1PBP1PP/R2QKB1R w KQ - 1 10', 'e3', ['Bg5', 'Qxf5', 'Bxd8', 'Nc6'], ['Nc6', 'c3', 'Ne7'], 500, 60)
  expect(missed.idea).toMatch(/^You had a skewer here: Bg5, then Qxf5 and Bxd8\./)
  expect(missed.next).toMatch(/When two enemy pieces stand/)
})
it('says "threatens to win" when one more look finds a defense', () => {
  // Black's queen on h6 stays safe after Be5, though the first look expects it to be lost.
  const l = withLines('r1bqr1k1/pp3p1p/3b2p1/3N3Q/1P6/P2BB2P/5PP1/R4RK1 w - - 0 25', 'Qh6', ['Qf3', 'Bd7', 'Nf6+', 'Qxf6', 'Qxf6', 'Be7', 'Qf3'], ['Bf8', 'Qf4', 'Bg7'], 650, 200)
  expect(l.idea).toMatch(/would have won/)
  const look = (sans: string[], cp: number) => { const g = new Chess(l.claim!.fen); return { cp, best: null, line: sans.map((s) => g.move(s).lan) } }
  expect(settle(l, look(['Be5', 'Nf6+', 'Kg7', 'Ne4'], 600)).idea).toBe('Qf3 would have threatened to win a lot of material, though a good defense could have avoided that.')
  expect(settle(l, look(['Bd7', 'Nf6+', 'Qxf6', 'Qxf6', 'Be7', 'Qf3'], 900)).idea).toBe(l.idea)
  expect(settle(l, null)).toEqual({ idea: l.idea, next: l.next })
})
it('says nothing about good moves, and names the sides when nobody is "you"', () => {
  expect(learn(new Chess().fen(), 'e4', 'e4', 'e5', { cp: 30 }, { cp: 30 })).toBeNull()
  expect(learn('2kr1bnr/p4ppp/1pp5/3pnq2/8/P1N2P1P/1PPBP2P/R2QKBR1 w - - 4 12', 'Rg4', 'f4', 'Nxg4', { cp: 0 }, { cp: -300 }, null)!.idea).toMatch(/^Black's knight .* less than White's rook/)
})
