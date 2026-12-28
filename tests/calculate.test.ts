import { afterAll, describe, expect, it } from 'vitest'
import { resolve } from 'node:path'
import { Chess } from 'chess.js'
import { BotManager } from '../src/main/bot-manager'
import { Trainer } from '../src/main/practice'
import { Store } from '../src/main/store'
import type { GameRecord, Puzzle } from '@shared/api'
import { back, LEVELS, nextLevel, NOTHING, solved, standsLike, stepOf, weigh, worthThinking, type Thought } from '@shared/calculate'

const bots = new BotManager({ stockfish: { command: process.execPath, args: [resolve('node_modules/stockfish/bin/stockfish-19-lite-single.js')] }, maia: { maia3: '', maia2: '' }, houseWorker: '' })
afterAll(() => bots.close())
const engine = { look: (f: string) => bots.look(f), several: (f: string) => bots.several(f) }
const START = new Chess().fen()
const t = (lines: string[][], stands: Thought['stands'] = lines.map(() => null), choice: number | null = null): Thought => ({ lines, stands, choice })

describe('the steps of thinking a position through', () => {
  it('asks for candidates, then an answer to each, then a choice', () => {
    const [one] = LEVELS
    expect(stepOf(START, NOTHING, one)).toEqual({ kind: 'candidate', left: 2 })
    expect(stepOf(START, t([['e2e4']]), one)).toEqual({ kind: 'candidate', left: 1 })
    expect(stepOf(START, t([['e2e4'], ['d2d4']]), one)).toEqual({ kind: 'answer', line: 0 })
    expect(stepOf(START, t([['e2e4', 'e7e5'], ['d2d4']]), one)).toEqual({ kind: 'answer', line: 1 })
    expect(stepOf(START, t([['e2e4', 'e7e5'], ['d2d4', 'd7d5']]), one)).toEqual({ kind: 'choose' })
    expect(stepOf(START, t([['e2e4', 'e7e5'], ['d2d4', 'd7d5']], [null, null], 1), one)).toEqual({ kind: 'done' })
  })
  it('asks more at higher levels', () => {
    expect(stepOf(START, t([['e2e4', 'e7e5'], ['d2d4']]), LEVELS[1])).toEqual({ kind: 'stand', line: 0 })
    expect(stepOf(START, t([['e2e4', 'e7e5'], ['d2d4'], ['c2c4']]), LEVELS[3])).toEqual({ kind: 'next', line: 0 })
  })
  it('asks nothing more about a move that ends the game, or for more moves than there are', () => {
    const mate = '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1'
    expect(stepOf(mate, t([['d1d8'], ['g1f1']]), LEVELS[1])).toEqual({ kind: 'answer', line: 1 })
    const only = '7k/8/8/8/8/8/1r6/K6r w - - 0 1'
    expect(new Chess(only).moves()).toHaveLength(1)
    expect(stepOf(only, t([['a1b2']]), LEVELS[2]).kind).toBe('answer')
  })
  it('takes back one thing at a time, all the way to the start', () => {
    let now = t([['e2e4', 'e7e5'], ['d2d4', 'd7d5']], ['equal', 'better'])
    const seen = []
    while (now.lines.length) { now = back(now); seen.push(now.lines.flat().length + now.stands.filter(Boolean).length) }
    expect(seen).toEqual([5, 4, 3, 2, 1, 0])
  })
  it('goes up after two good answers in a row and down after two bad ones', () => {
    expect(nextLevel(1, 0, true)).toEqual({ level: 1, run: 1 })
    expect(nextLevel(1, 1, true)).toEqual({ level: 2, run: 0 })
    expect(nextLevel(2, 1, false)).toEqual({ level: 2, run: -1 })
    expect(nextLevel(2, -1, false)).toEqual({ level: 1, run: 0 })
    expect(nextLevel(1, -1, false).level).toBe(1)
    expect(nextLevel(4, 1, true).level).toBe(4)
  })
  it('accepts both words near the edge', () => {
    const e = (cp: number) => ({ cp, best: null })
    expect([standsLike(e(60), 'w', 'better'), standsLike(e(60), 'w', 'equal'), standsLike(e(60), 'w', 'worse')]).toEqual([true, true, false])
    expect([standsLike(e(-400), 'b', 'better'), standsLike(e(-400), 'b', 'equal')]).toEqual([true, false])
    expect(standsLike({ cp: 0, mate: -2, best: null }, 'w', 'worse')).toBe(true)
  })
})

describe('what each candidate allows', () => {
  // After 1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4, taking on e5 runs into Qg5.
  const g = new Chess()
  for (const m of ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4']) g.move(m)
  const before = { fen: g.fen(), uci: 'c6d4' }
  g.move('Nd4')
  const problem = { fen: g.fen(), before }

  it('says what a bad move lets the opponent do, and names the better one', async () => {
    const w = await weigh(problem, t([['f3e5', 'd4e6'], ['f3d4', 'e5d4']], ['better', 'better']), engine)
    const [bad, good] = w.lines
    expect(good).toMatchObject({ san: 'Nxd4', ok: true, answer: { san: 'exd4', ok: true }, stand: { ok: true } })
    expect(good.says).toContain('takes your opponent\'s knight on d4')
    expect(bad.ok).toBe(false)
    expect(bad.answer).toMatchObject({ san: 'Ne6', ok: false, best: 'Qg5' })
    expect(bad.says).toContain('Qg5')
    expect(bad.reply).toBe('d8g5')
    // The better move is told once, not in every line.
    expect(bad.says).not.toContain('was better')
    expect([solved(w, 0), solved(w, 1)]).toEqual([false, true])
    expect(w.also).not.toContain('Nxd4')
  }, 60000)
  it('takes a move that is about as good as the best one', async () => {
    const w = await weigh({ fen: START, before: null }, t([['e2e4', 'e7e5'], ['d2d4', 'g8f6']]), engine)
    expect(w.lines.map((l) => l.ok)).toEqual([true, true])
    expect(w.lines.every((l) => l.answer!.ok)).toBe(true)
    expect(w.also).not.toContain('e4')
  }, 60000)
  it('knows checkmate, and that nothing answers it', async () => {
    const w = await weigh({ fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', before: null }, t([['d1d8'], ['g1f1', 'g8f8']]), engine)
    expect(w.lines[0]).toMatchObject({ ok: true, says: 'It is checkmate.', reply: null, answer: null })
    expect(solved(w, 0)).toBe(true)
    expect(w.lines[1].ok).toBe(false)
    expect(w.best.says).toBe('It is checkmate.')
  }, 60000)
})

describe('positions to think about', () => {
  const fork = { cp: 30, best: 'e2e4' }
  const game: GameRecord = {
    id: 'g', createdAt: '2026-12-27T10:00:00Z', updatedAt: '', botId: 'pip', botName: 'Pip', botRating: 100, playerColor: 'b', startFen: START,
    moves: ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'f1c4', 'g8f6', 'h5f7'], result: '1-0', ending: 'Checkmate', clock: null, timeLeft: null, assisted: false,
    evals: [fork, { cp: 30, best: 'e7e5' }, { cp: 30, best: 'g1f3' }, { cp: -30, best: 'b8c6' }, { cp: -30, best: 'f1c4' }, { cp: -20, best: 'g7g6' }, { cp: 0, mate: 1, best: 'h5f7' }, { cp: 10000, best: null }]
  }
  const puzzle = (id: string, themes = ['fork']): Puzzle => ({ id, fen: START, moves: ['e2e4', 'e7e5'], rating: 600, themes })

  it('come from the person\'s games and from puzzles, and stay away for a month', () => {
    let now = new Date('2026-12-28T12:00:00Z')
    const store = new Store(':memory:', () => now)
    store.saveGame(game)
    const trainer = new Trainer(store, () => [puzzle('a'), puzzle('m', ['mateIn1'])], () => now, () => 0.5)
    const all = trainer.problems()
    expect(all.map((p) => p.ref)).toEqual(['calc:g:5', 'calc:p:a'])
    expect(all[0]).toMatchObject({ before: { uci: 'f1c4' }, game: { opponent: 'Pip', played: 'Nf6' } })
    for (const p of all) expect(new Chess(p.before!.fen).move(p.before!.uci).after).toBe(p.fen)
    trainer.record({ kind: 'rush', ref: 'calc:g:5', themes: [], ok: false })
    expect(trainer.problems().map((p) => p.ref)).toEqual(['calc:p:a'])
    now = new Date('2027-02-01T12:00:00Z')
    expect(trainer.problems()).toHaveLength(2)
  })
  it('leave out decided games and forced moves', () => {
    expect(worthThinking(START, { cp: 20, best: null })).toBe(true)
    expect(worthThinking(START, { cp: 900, best: null })).toBe(false)
    expect(worthThinking(START, { cp: 0, mate: 3, best: null })).toBe(false)
    expect(worthThinking('7k/8/8/8/8/8/1r6/K6r w - - 0 1')).toBe(false)
  })
})
