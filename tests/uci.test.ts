// The talk with chess engines: who goes first, what happens to work that is broken off, and engines that crash.
import { fork } from 'node:child_process'
import { resolve } from 'node:path'
import { Chess } from 'chess.js'
import { afterEach, describe, expect, it } from 'vitest'
import { reviewGame, type Evaluation } from '@shared/review'
import { RANK, UciEngine, type OpenEngine, type Rank } from '../src/main/uci'

const START = new Chess().fen()
let engine: UciEngine
const open = () => (engine = new UciEngine({ command: process.execPath, args: ['tests/fixtures/slow-engine.mjs'], cwd: process.cwd() }, true))
afterEach(() => engine.stop())
const ask = (order: string[], name: string, ms: number, rank: Rank | (() => Rank)) =>
  engine.search(START, [], `go movetime ${ms}`, {}, 60000, true, typeof rank === 'function' ? rank : () => rank).then((e) => { order.push(name); return e })

describe('an engine with several things to do', () => {
  it('answers the most urgent first, and the rest in turn', async () => {
    open()
    const order: string[] = []
    await Promise.all([ask(order, 'first', 50, RANK.now), ask(order, 'old 1', 10, RANK.background), ask(order, 'old 2', 10, RANK.background), ask(order, 'review', 10, RANK.watched), ask(order, 'coach', 10, RANK.now)])
    expect(order).toEqual(['first', 'coach', 'review', 'old 1', 'old 2'])
  })
  it('breaks off long work in the background, and does it over from the start', async () => {
    open()
    const order: string[] = []
    // Starting the engine can take seconds on a busy computer, so that comes first.
    await ask([], 'start', 10, RANK.now)
    const long = ask(order, 'background', 1500, RANK.background)
    await new Promise((r) => setTimeout(r, 100))
    await ask(order, 'coach', 10, RANK.now)
    // The answer is that of the full search, not of the one that was broken off.
    expect((await long).cp).toBe(1500)
    expect(order).toEqual(['coach', 'background'])
  })
  it('hurries work that someone starts to wait for', async () => {
    open()
    const order: string[] = []
    let opened: Rank = RANK.background
    const all = [ask(order, 'first', 200, RANK.now), ask(order, 'other', 10, RANK.background), ask(order, 'opened', 10, () => opened)]
    opened = RANK.watched
    await Promise.all(all)
    expect(order).toEqual(['first', 'opened', 'other'])
  })
  it('gets every answer right in a long session', async () => {
    open()
    const all = await Promise.all(Array.from({ length: 300 }, (_, i) => engine.search(START, [], `go movetime ${i % 7}`, {}, 60000, true, () => (i % 3) as Rank).then((e) => e.cp === i % 7)))
    expect(all.every(Boolean)).toBe(true)
  })
  it('says so when the engine crashes, and starts it again for the next question', async () => {
    open()
    const dead = engine.search(START, [], 'go die')
    const next = engine.search(START, [], 'go movetime 5')
    await expect(dead).rejects.toThrow(/stopped unexpectedly/)
    expect((await next).best).toBe('e2e4')
  })
  it('rejects when an engine does not answer', async () => {
    open()
    await expect(engine.search(START, [], 'go movetime 5000', {}, 200)).rejects.toThrow(/did not answer in time/)
    expect((await engine.search(START, [], 'go movetime 5')).best).toBe('e2e4')
  })
  it('goes on with an analysis when the engine crashes while it is interrupted, but not when it was stopped', async () => {
    open()
    const stop = new AbortController()
    let over = '', starts = 0
    const long = engine.analyze(START, 1, 'go movetime 7777', () => {}, stop.signal, 90000, RANK.watched).then(() => { over = 'done' }, () => { over = 'failed' })
    const inside = engine as unknown as { send(line: string): void; proc: unknown; doing: unknown }
    const send = inside.send.bind(engine)
    inside.send = (line) => { if (line.includes('7777')) starts++; send(line) }
    await expect.poll(() => starts, { timeout: 20000 }).toBe(1)
    expect((await engine.search(START, [], 'go movetime 5')).best).toBe('e2e4')
    await expect.poll(() => starts, { timeout: 20000 }).toBe(2)
    expect(over).toBe('')
    engine.stop()
    await long
    expect([over, starts, inside.proc]).toEqual(['failed', 2, null])
  })
  it('stops an analysis when asked, without holding up the next one', async () => {
    open()
    // Starting the engine is not part of what is timed here.
    await ask([], 'start', 10, RANK.now)
    const stop = new AbortController()
    const first = engine.analyze(START, 1, 'go movetime 5000', () => {}, stop.signal)
    await new Promise((r) => setTimeout(r, 300))
    const t = Date.now()
    stop.abort()
    await first
    await engine.search(START, [], 'go movetime 5')
    expect(Date.now() - t).toBeLessThan(1500)
  })
})
describe('Stockfish in a process of its own', () => {
  // The app's own script for it, with Node in place of Electron.
  const openWorker: OpenEngine = (onLine, onClose) => {
    const p = fork('src/main/stockfish-worker.ts', [resolve('node_modules/stockfish/bin/stockfish-19-lite-single.js')], { execArgv: ['--import', './tests/fixtures/parent-port.mjs'], stdio: 'ignore' })
    p.on('message', (line) => onLine(String(line)))
    p.on('close', () => onClose())
    return { pid: () => p.pid, send: (line) => { p.send(line) }, kill: () => { p.kill() } }
  }
  it('gives the same answers as the program, one search after another', async () => {
    engine = new UciEngine(openWorker, true)
    const program = new UciEngine({ command: process.execPath, args: ['node_modules/stockfish/bin/stockfish-19-lite-single.js'], cwd: process.cwd() })
    try {
      for (const moves of [[], ['e2e4'], ['e2e4', 'e7e5']]) expect(await engine.search(START, moves, 'go depth 8', {}, 60000, true)).toEqual(await program.search(START, moves, 'go depth 8', {}, 60000, true))
      expect(engine.name).toMatch(/Stockfish/)
      expect(engine.name).toBe(program.name)
    } finally { program.stop() }
  })
  it('stops a long search when asked', async () => {
    engine = new UciEngine(openWorker)
    const stop = new AbortController()
    let depth = 0
    const long = engine.analyze(START, 2, 'go infinite', (a) => { depth = a.depth; if (depth >= 5) stop.abort() }, stop.signal)
    await long
    expect(depth).toBeGreaterThanOrEqual(5)
    expect((await engine.search(START, [], 'go depth 4')).best).toMatch(/^[a-h][1-8][a-h][1-8]$/)
  })
  it('says so when a position makes it crash, and starts again', async () => {
    engine = new UciEngine(openWorker)
    await expect(engine.search('4k3/8/8/8/8/8/8/8 w - - 0 1', [], 'go depth 5')).rejects.toThrow(/stopped unexpectedly/)
    expect((await engine.search(START, [], 'go depth 4')).best).toMatch(/^[a-h][1-8][a-h][1-8]$/)
  })
})
describe('a score that has not settled', () => {
  const at = (cp: number, shaky?: number) => ({ cp, best: 'e2e4', ...(shaky ? { shaky } : {}) })
  const judge = (before: Evaluation, after: Evaluation) => reviewGame(START, ['a2a3'], [before, { ...after, best: null }])[0]
  it('makes a verdict a close call only when it could change', () => {
    expect(judge(at(0), at(-240))).toMatchObject({ verdict: 'mistake' })
    expect(judge(at(0), at(-240)).unsure).toBeUndefined()
    expect(judge(at(0), at(-240, 8)).unsure).toBe(true)
    expect(judge(at(0), at(-1000, 8)).unsure).toBeUndefined()
  })
  it('is noticed by Stockfish itself, and settled scores are not marked', async () => {
    const e = new UciEngine({ command: process.execPath, args: ['node_modules/stockfish/bin/stockfish-19-lite-single.js'], cwd: process.cwd() })
    try {
      expect((await e.search('4k3/8/8/8/8/8/4P3/4KQ2 w - - 0 1', [], 'go depth 12')).shaky).toBeUndefined()
    } finally { e.stop() }
  })
})
