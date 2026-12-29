// What makes the characters different: their openings, what they like and what they overlook.
import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { BUILT_IN_BOTS, coachOpponent, parseMove } from '@shared/bots'
import { Board, chooseMove, liking, moveToUci, positionKey, type HouseLevel, type Style } from '@shared/engine'
import { BOT_OPENINGS, bookMove, openingName, OPENINGS } from '@shared/openings'
import { BotManager } from '../src/main/bot-manager'

const START = new Chess().fen()
const seeded = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
const house = BUILT_IN_BOTS.flatMap((b) => (b.kind === 'house' ? [b] : []))
const like = (fen: string, uci: string, style: Style) => { const b = new Board(fen); return liking(b, b.legal().find((m) => moveToUci(m) === uci)!, style) }

describe('blind spots', () => {
  const calm: HouseLevel = { depth: 2, quiesce: true, noise: 0, blunder: 0, timeMs: 20000 }
  // The queen can take a pawn, but then the knight forks the king and the rook.
  const FORK = '6k1/8/8/4p2p/3n4/8/2P2PPP/R2QK3 w - - 0 1'
  it.each([false, true])('walks into a knight fork only when it overlooks knights (strong: %s)', (strong) => {
    const pick = (misses: HouseLevel['misses']) => chooseMove(FORK, { ...calm, strong, misses }, () => 0.5)
    expect(pick(undefined)).not.toBe('d1h5')
    expect(pick({ pawns: 1, lines: 1, back: 1 })).not.toBe('d1h5')
    expect(pick({ knights: 1 })).toBe('d1h5')
    expect(pick({ knights: 0.4 })).not.toBe('d1h5')
  })
  it.each([false, true])('always sees that a piece can be taken back (strong: %s)', (strong) => {
    // Pawns protect the pawn on d5.
    const fen = '4k3/8/2p5/3p4/8/8/8/3QK3 w - - 0 1'
    expect(chooseMove(fen, { ...calm, strong, misses: { pawns: 1 } }, () => 0.5)).not.toBe('d1d5')
    expect(chooseMove(fen, { ...calm, strong, misses: { reply: 1 } }, () => 0.5)).toBe('d1d5')
  })
  it.each([false, true])('still finds a mate, and does not take a check for one (strong: %s)', (strong) => {
    const level = { ...calm, strong, misses: { reply: 1, knights: 1, lines: 1, back: 1, pawns: 1, checks: 1 } }
    expect(chooseMove('6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', level, () => 0.5)).toBe('d1d8')
    // The knight on f6 can step between. A bot that overlooks it must not think that Rd8+ is mate, so it takes the queen.
    expect(chooseMove('6k1/5ppp/5n2/8/8/8/q2R1PPP/6K1 w - - 0 1', level, () => 0.5)).toBe('d2a2')
  })
})

describe('thinking', () => {
  it('stops after a number of positions, so that a slow computer does not make a bot weaker', () => {
    for (const { name, level } of house) if (level.depth > 1) expect(level.nodes, name).toBeGreaterThan(0)
    const fen = 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', now = Date.now
    for (const strong of [false, true]) {
      const level: HouseLevel = { depth: 40, quiesce: true, noise: 0, blunder: 0, nodes: 20000, timeMs: 1e6, strong }
      const pick = (slower: number) => { const t = now(); Date.now = () => t + (now() - t) * slower; try { return chooseMove(fen, level, () => 0.5) } finally { Date.now = now } }
      expect(pick(100)).toBe(pick(1))
    }
  })
})

describe('a lone king', () => {
  it.each(['tilda', 'milo', 'hugo', 'nadia', 'iris'])('%s mates it with a queen', (id) => {
    const { level } = house.find((b) => b.id === id)!, random = seeded(4), g = new Chess('8/8/3k4/8/8/8/3Q4/K7 w - - 0 1')
    for (let i = 0; i < 100 && !g.isGameOver(); i++) {
      const moves = g.moves()
      g.move(g.turn() === 'w' ? chooseMove(g.fen(), level, random)! : moves[Math.floor(random() * moves.length)])
    }
    expect(g.isCheckmate()).toBe(true)
  })
  // This king heads for the center and takes what it can.
  it.each(house.filter((b) => b.level.depth >= 3).map((b) => [b.name, b.level] as const))('%s mates it with a queen or a rook, however it defends', (_name, level) => {
    const middle = (s: string) => Math.max(Math.abs(s.charCodeAt(0) - 100.5), Math.abs(Number(s[1]) - 4.5))
    for (const [k, fen] of ['8/8/3k4/8/8/8/3R4/K7 w - - 0 1', 'K7/8/8/4k3/8/8/8/7R w - - 0 1', '8/8/8/3k4/8/1K6/8/6R1 w - - 0 1', '8/8/3k4/8/8/8/3Q4/K7 w - - 0 1'].entries()) {
      const g = new Chess(fen), random = seeded(k + 4), seen: string[] = []
      while (!g.isGameOver()) {
        seen.push(positionKey(g.fen()))
        g.move(g.turn() === 'w' ? chooseMove(g.fen(), level, random, seen)! : g.moves({ verbose: true }).sort((x, y) => Number(!!y.captured) - Number(!!x.captured) || middle(x.to) - middle(y.to))[0])
      }
      expect(g.isCheckmate(), fen).toBe(true)
    }
  })
})

describe('what the characters like', () => {
  it('knows gambits, closed positions and open files', () => {
    const open = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 1'
    expect([like(open, 'b1c3', 'develop'), like(open, 'e1g1', 'develop'), like(open, 'f3g5', 'develop')]).toEqual([1, 1, 0])
    const pawns = '4k3/8/3p4/8/3PP3/8/8/4K3 w - - 0 1'
    expect([like(pawns, 'd4d5', 'closed'), like(pawns, 'e4e5', 'closed')]).toEqual([1, 0])
    const files = '4k3/p7/8/8/8/8/PP6/R3K3 w - - 0 1'
    expect(like(files, 'a1c1', 'files')).toBe(1)
    expect(like(files, 'a1b1', 'files')).toBe(0)
  })
  it('does not mind winning something with a favorite piece', () => {
    expect(like('4k3/8/8/3r4/8/2N5/8/4K3 w - - 0 1', 'c3d5', 'knights')).toBe(0)
    expect(like('4k3/8/2p5/3b4/8/2N5/8/4K3 w - - 0 1', 'c3d5', 'knights')).toBeLessThan(0)
  })
})

describe('openings of the characters', () => {
  it('has only legal lines', () => {
    for (const o of BOT_OPENINGS) { const g = new Chess(); for (const san of o.line.split(' ')) expect(() => g.move(san), `${o.name}: ${san}`).not.toThrow() }
  })
  it('knows a line for every opening a bot likes', () => {
    for (const b of house) for (const name of b.openings ?? []) expect([...OPENINGS, ...BOT_OPENINGS].some((o) => o.name.startsWith(name)), `${b.name}: ${name}`).toBe(true)
  })
  it('keeps the special lines to the bots that like them', () => {
    const after = ['e2e4', 'e7e5'], all = new Set(Array.from({ length: 500 }, () => bookMove([...after, 'g1f3', 'f7f5'])))
    expect([...all]).toEqual([null])
    expect(bookMove([...after, 'g1f3'], ['Latvian Gambit'])).toBe('f7f5')
    expect(openingName(['e2e4', 'e7e5', 'd1h5', 'b8c6'])).toBeNull()
  })
})

it('gives the coach the blind spots of both neighbors', () => {
  const [milo, rosa] = ['milo', 'rosa'].map((id) => house.find((b) => b.id === id)!), { bot } = coachOpponent((milo.rating! + rosa.rating!) / 2)
  expect(bot.kind === 'house' && bot.level.misses).toMatchObject({ checks: milo.level.misses!.checks! / 2, lines: rosa.level.misses!.lines! / 2 })
})

it('reads moves that a language model writes in other ways', () => {
  const g = new Chess('3n3k/4P3/8/8/8/8/4P3/R3K2R w KQ - 0 1'), legal = g.moves({ verbose: true }).map((m) => ({ san: m.san, uci: m.lan }))
  expect(['exd8Q', 'exd8=Q+', 'e2-e4', '12. 0-0', '12.0-0-0', 'Ra1-b1'].map((t) => parseMove(t, legal))).toEqual(['e7d8q', 'e7d8q', 'e2e4', 'e1g1', 'e1c1', 'a1b1'])
})

it('thinks no longer than its clock allows', async () => {
  // An engine that opens with e4 when it has a second to think, and with d4 when it has less.
  const code = `require('readline').createInterface({ input: process.stdin }).on('line', (l) => { if (l === 'uci') console.log('uciok'); if (l === 'isready') console.log('readyok'); if (l.startsWith('go')) console.log('bestmove ' + (/movetime 1000$/.test(l) ? 'e2e4' : 'd2d4')) })`
  const manager = new BotManager({ stockfish: { command: '', args: [] }, maia: { maia3: '', maia2: '' }, houseWorker: '' })
  const bot = { id: 'fake', kind: 'uci' as const, name: 'Fake', badge: 'F', blurb: '', command: process.execPath, args: ['-e', code], moveTimeMs: 1000, options: {} }
  try {
    expect((await manager.move(bot, undefined, START, [])).uci).toBe('e2e4')
    expect((await manager.move(bot, undefined, START, [], undefined, 60000)).uci).toBe('e2e4')
    expect((await manager.move(bot, undefined, START, [], undefined, 8000)).uci).toBe('d2d4')
  } finally { manager.close() }
})
