// Long sessions with the real Stockfish, with everything the app asks of it going on at once.
import { resolve } from 'node:path'
import { Chess } from 'chess.js'
import { afterEach, describe, expect, it } from 'vitest'
import type { Bot } from '@shared/bots'
import { QUALITIES, type Analysis } from '@shared/review'
import { BotManager } from '../src/main/bot-manager'
import { RANK, type Rank, type UciEngine } from '../src/main/uci'

const START = new Chess().fen()
const play = (line: string) => { const g = new Chess(); return line.split(' ').map((m) => g.move(m).lan) }
const OPERA = play('e4 e5 Nf3 d6 d4 Bg4 dxe5 Bxf3 Qxf3 dxe5 Bc4 Nf6 Qb3 Qe7 Nc3 c6 Bg5 b5 Nxb5 cxb5 Bxb5+ Nbd7 O-O-O Rd8 Rxd7 Rxd7 Rd1 Qe6 Bxd7+ Nxd7 Qb8+ Nxb8 Rd8#')
let bots: BotManager
const open = () => (bots = new BotManager({ stockfish: { command: process.execPath, args: [resolve('node_modules/stockfish/bin/stockfish-19-lite-single.js')] }, maia: { maia3: '', maia2: '' }, houseWorker: '' }))
afterEach(() => bots.close())
// The same depth gives the same answer. Only the time limit, which is there for slow computers, can cut a search short when many tests run at once.
Object.assign(QUALITIES.fast, { ms: 60000 })
/** What an engine still has going on. Nothing should be left when all answers are in. */
const inside = (name: 'stockfish' | 'analyst' | 'explorer') => (bots as unknown as Record<string, UciEngine>)[name] as unknown as { proc: { kill(): void } | null; listeners: Set<unknown>; jobs: unknown[]; doing: unknown }
const fens = (moves: string[]) => { const g = new Chess(); return [g.fen(), ...moves.map((m) => { g.move(m); return g.fen() })] }
const fish = { id: 'x', name: 'X', kind: 'stockfish', full: true } as unknown as Bot

it('does not start the engine again for a review when ChessLab closes', async () => {
  open()
  const review = bots.review(START, OPERA, (n) => { if (n === 2) bots.close() }, 'normal')
  await expect(review).rejects.toThrow()
  expect(inside('analyst').proc).toBeNull()
})
it('does not start the engine again for an interrupted analysis when ChessLab closes', async () => {
  open()
  let depth = 0
  const deep = bots.explore(START, (a) => { depth = a.depth })
  await expect.poll(() => depth, { timeout: 20000 }).toBeGreaterThan(3)
  const asked = bots.several(START)
  bots.close()
  await Promise.allSettled([deep, asked])
  expect(inside('explorer').proc).toBeNull()
})
it('starts no engine again for a bot that was removed, nor a first one once ChessLab closes', async () => {
  open()
  const bot = { id: 'custom-1', name: 'Slow', kind: 'uci', command: process.execPath, args: [resolve('tests/fixtures/slow-engine.mjs')], moveTimeMs: 3000, options: {} } as unknown as Bot
  const engines = (bots as unknown as { engines: Map<string, UciEngine> }).engines
  const two = [bots.move(bot, undefined, START, []), bots.move(bot, undefined, START, [])]
  const engine = engines.get('custom-1') as unknown as { proc: unknown; jobs: unknown[]; doing: unknown }
  expect(engine.jobs).toHaveLength(1)
  bots.forget('custom-1')
  for (const r of await Promise.allSettled(two)) expect(r.status).toBe('rejected')
  expect([engine.proc, engine.doing]).toEqual([null, null])
  // A changed bot gets a new engine, which works.
  expect((await bots.move({ ...bot, moveTimeMs: 5 } as Bot, undefined, START, [])).uci).toBe('e2e4')
  bots.close()
  await expect(bots.move({ ...bot, id: 'custom-2' } as Bot, undefined, START, [])).rejects.toThrow('ChessLab is closing')
  expect(engines.has('custom-2')).toBe(false)
})
describe('Stockfish with many things to do', { timeout: 120000 }, () => {
  it('gives a review the same scores while a game, hints, questions and the analysis board go on', async () => {
    open()
    const moves = OPERA.slice(0, 14), quiet = await bots.review(START, moves, () => {}, 'fast')
    let rank: Rank = RANK.background, done = false, seen: Analysis | null = null, steps = 0
    const busy = bots.review(START, moves, () => { steps++; if (steps === 6) rank = RANK.watched }, 'fast', () => rank).finally(() => { done = true })
    const at = fens(moves)
    let asked = 0
    while (!done) {
      const fen = at[asked % (at.length - 1)]
      void bots.explore(fen, (a) => { seen = a })
      const [hint, look, best, reply] = await Promise.all([
        bots.hint(fen), bots.look(fen, 'fast'), bots.among(fen, new Chess(fen).moves({ verbose: true }).slice(0, 4).map((m) => m.lan)),
        asked % 4 ? null : bots.move(fish, undefined, fen, [])
      ])
      const legal = new Chess(fen).moves({ verbose: true }).map((m) => m.lan)
      for (const uci of [hint.best, look.best, best, ...(reply ? [reply.uci] : [])]) expect(legal).toContain(uci)
      // The coach's look at a position agrees with the review of the same one.
      expect(look).toEqual(quiet[asked % (at.length - 1)])
      asked++
      // The review steps aside for each of these and starts its position over, so it is given time for the next one.
      const before = steps
      await expect.poll(() => done || steps > before, { timeout: 20000, interval: 10 }).toBe(true)
    }
    expect(asked).toBeGreaterThan(3)
    expect(await busy).toEqual(quiet)
    expect(steps).toBe(moves.length + 1)
    expect(seen).not.toBeNull()
    await bots.explore(null, () => {})
    await expect.poll(() => (['stockfish', 'analyst', 'explorer'] as const).map((n) => { const e = inside(n); return [e.listeners.size, e.jobs.length, !!e.doing] })).toEqual([[0, 0, false], [0, 0, false], [0, 0, false]])
  })
  it('answers the coach at once while the analysis board looks deep, and then goes on with that', async () => {
    open()
    const fen = fens(OPERA)[9], depths: number[] = []
    let over = false
    const deep = bots.explore(fen, (a) => depths.push(a.depth)).then(() => { over = true })
    await expect.poll(() => depths.at(-1) ?? 0, { timeout: 20000 }).toBeGreaterThan(5)
    const lines = await bots.several(fens(OPERA)[11])
    expect(lines).toHaveLength(4)
    // The analysis would have taken up to 25 seconds, and nobody waited for its end.
    expect(over).toBe(false)
    const before = depths.length
    await expect.poll(() => over || depths.length > before, { timeout: 30000 }).toBe(true)
    // What it shows never gets less deep than it was.
    expect(depths).toEqual([...depths].sort((a, b) => a - b))
    await bots.explore(null, () => {})
    await deep
  })
  it('answers about the last of 40 positions that are clicked through quickly', async () => {
    open()
    const at = fens(OPERA).slice(0, -1), last = at[39 % at.length]
    const told: string[] = []
    const all = Array.from({ length: 40 }, (_, i) => bots.explore(at[i % at.length], (a) => { if (a.lines[0]) told.push(`${i}`) }))
    await expect.poll(() => told.at(-1), { timeout: 20000 }).toBe('39')
    const legal = new Chess(last).moves({ verbose: true }).map((m) => m.lan)
    let line = ''
    await bots.explore(null, () => {})
    await Promise.all(all)
    const look = bots.explore(last, (a) => { line = a.lines[0]?.moves[0] ?? line })
    await expect.poll(() => line, { timeout: 20000 }).not.toBe('')
    expect(legal).toContain(line)
    await bots.explore(null, () => {})
    await look
  })
  it('keeps giving the same answers through a long session, and after the engine dies in the middle', async () => {
    open()
    const at = fens(OPERA).slice(0, 12)
    const first = await Promise.all(at.map((f) => bots.review(f, [], () => {}, 'fast')))
    // 240 more searches, in another order each time.
    for (let round = 0; round < 20; round++) {
      const order = at.map((_, i) => (i * 5 + round) % at.length)
      const again = await Promise.all(order.map((i) => bots.review(at[i], [], () => {}, 'fast', () => (i % 3) as Rank)))
      expect(again).toEqual(order.map((i) => first[i]))
      if (round === 10) {
        const kill = () => inside('analyst').proc?.kill(), moves = OPERA.slice(0, 8), whole = await bots.review(START, moves, () => {}, 'fast')
        // A review survives a few crashes, and goes on from where it was with the same scores.
        const steps: number[] = []
        expect(await bots.review(START, moves, (n) => { steps.push(n); if (n === 2 || n === 5) kill() }, 'fast')).toEqual(whole)
        expect(steps).toEqual(whole.map((_, i) => i + 1))
        // An engine that keeps crashing ends it.
        const looping = setInterval(kill, 1)
        await expect(bots.review(START, moves, () => {}, 'fast')).rejects.toThrow(/stopped unexpectedly/)
        clearInterval(looping)
      }
    }
    expect(inside('analyst').listeners.size).toBe(0)
  })
})
