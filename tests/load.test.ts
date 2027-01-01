// The real Stockfish with much to do at once, and for a long time.
import { resolve } from 'node:path'
import { Chess } from 'chess.js'
import { afterEach, expect, it } from 'vitest'
import { QUALITIES, type Analysis } from '@shared/review'
import { BotManager } from '../src/main/bot-manager'

const stockfish = { command: process.execPath, args: [resolve('node_modules/stockfish/bin/stockfish-19-lite-single.js')] }
// A busy computer would reach the time limit before the depth, and the same position would then get another score.
;(QUALITIES.fast as { ms: number }).ms = 60_000
let manager: BotManager
const open = () => (manager = new BotManager({ stockfish, maia: { maia3: 'missing.onnx', maia2: 'missing.onnx' }, houseWorker: '' }))
afterEach(() => manager.close())
const START = new Chess().fen()
const LINE = 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d4 exd4 cxd4 Bb4+ Nc3 Nxe4 O-O Bxc3 bxc3 d5'.split(' ')
const fens = (() => { const g = new Chess(); return [g.fen(), ...LINE.map((m) => { g.move(m); return g.fen() })] })()
const legal = (fen: string, uci: string | null) => new Chess(fen).moves({ verbose: true }).some((m) => m.lan === uci)
/** What the parts of the app can hold on to: requests that wait, and listeners to an engine. */
const held = () => (['stockfish', 'analyst', 'explorer'] as const).map((k) => { const e = (manager as any)[k]; return [e.jobs.length, e.listeners.size, e.doing] })

it('answers a review, the coach, a hint, a bot and the analysis board at once, each for its own position', async () => {
  open()
  const g = new Chess(), moves = LINE.map((m) => g.move(m).lan), seen: Analysis[] = []
  const study = manager.explore(fens[5], (a) => seen.push(a))
  const [review, looks, hint, best, bot] = await Promise.all([
    manager.review(START, moves, () => {}, 'fast'),
    Promise.all(fens.slice(0, 8).map((f) => manager.look(f, 'fast'))),
    manager.hint(fens[9]),
    manager.among(fens[4], ['b1c3', 'f1b5']),
    manager.move({ id: 'stockfish', kind: 'stockfish', name: 'Stockfish', badge: '', blurb: '', full: true } as never, undefined, START, moves.slice(0, 7))
  ])
  expect(review).toHaveLength(fens.length)
  for (const [i, e] of review.entries()) expect(legal(fens[i], e.best), `review ${i}: ${e.best}`).toBe(true)
  for (const [i, e] of looks.entries()) expect(legal(fens[i], e.best), `look ${i}: ${e.best}`).toBe(true)
  expect(legal(fens[9], hint.best)).toBe(true)
  expect(['b1c3', 'f1b5']).toContain(best)
  expect(legal(fens[7], bot.uci)).toBe(true)
  await manager.explore(null, () => {})
  await study
  expect(seen.length).toBeGreaterThan(0)
  for (const a of seen) for (const l of a.lines) expect(legal(fens[5], l.moves[0])).toBe(true)
  // Being busy did not change what Stockfish thinks.
  manager.close()
  open()
  for (const [i, e] of looks.entries()) expect(await manager.look(fens[i], 'fast')).toEqual(e)
}, 240_000)

it('leaves no requests or listeners behind after hundreds of requests, many of them canceled', async () => {
  open()
  const game = () => { const g = new Chess(); for (let i = 0; i < 12; i++) { const all = g.moves(); g.move(all[(i * 7 + round * 13) % all.length]) } return g.fen() }
  let round = 0
  for (; round < 150; round++) {
    const fen = game()
    const old = manager.explore(fen, () => {})
    if (round % 3) await new Promise((r) => setTimeout(r, 5))
    // The person moves on before the engine has finished.
    const next = manager.explore(START, () => {})
    const picked = await manager.among(fen, new Chess(fen).moves({ verbose: true }).slice(0, 1).map((m) => m.lan))
    expect(legal(fen, picked)).toBe(true)
    if (round % 10 === 0) expect(legal(fen, (await manager.look(fen, 'fast')).best)).toBe(true)
    await manager.explore(null, () => {})
    await Promise.all([old, next])
  }
  expect(held()).toEqual([[0, 0, null], [0, 0, null], [0, 0, null]])
}, 120_000)
