// Findings are saved and made in small steps, so that many reviewed games don't hold up the app.
import { createHash } from 'node:crypto'
import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import type { GameRecord } from '@shared/api'
import { STUDY, studyGame, studyStamp } from '@shared/insights'
import { lineWins } from '@shared/weakness'
import { Trainer } from '../src/main/practice'
import { Store } from '../src/main/store'

const START = new Chess().fen()
const moves = 'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 f3g5 d7d5 e4d5 f6d5 g5f7 e8f7 d1f3 f7e6 b1c3 c6b4 e1g1 c7c6 d2d4 d8f6'.split(' ')
const game = (id: string, over: Partial<GameRecord> = {}): GameRecord => ({
  id, createdAt: `2026-12-27T10:00:00.${id.padStart(3, '0')}Z`, updatedAt: '', botId: 'pip', botName: 'Pip', botRating: 250, playerColor: 'b', startFen: START, moves, result: '1-0', ending: 'Resignation', clock: null, timeLeft: null, assisted: false,
  evals: [...moves, null].map((m, i) => ({ cp: i > 10 ? 250 + i * 10 : i > 9 ? -60 : 20, best: i === 9 ? 'c6a5' : m, line: i === 9 ? ['c6a5', 'c4b5', 'c7c6'] : moves.slice(i, i + 7) })), ...over
})

describe('what a line wins', () => {
  it.each([
    ['castling, then a capture', 'r3k2r/8/8/8/8/8/6p1/R3K2R w KQkq - 0 1', ['e1g1', 'e8c8', 'g1g2', 'c8b8'], 1],
    ['a pawn taken in passing', '4k3/8/8/8/4p3/8/3P4/4K3 w - - 0 1', ['d2d4', 'e4d3'], -1],
    ['a new queen', '4k3/P7/8/8/8/8/8/4K3 w - - 0 1', ['a7a8q', 'e8d7'], 8],
    ['checkmate', '6k1/5ppp/8/8/8/8/8/R3K3 w Q - 0 1', ['a1a8'], 100],
    ['checkmate by the other side', '4k3/8/8/8/8/8/r7/1r4K1 w - - 0 1', ['g1h1'], 0],
    ['a line that cannot be read', START, ['zz', 'e7e5'], 0]
  ])('%s', (_, fen, line, points) => expect(lineWins(fen, line)).toBe(points))
})

describe('studying games', () => {
  it('finds the same as when STUDY was last raised', () => {
    const found = JSON.stringify(studyGame(game('1'), 'b'))
    // If this fails on purpose, raise STUDY in insights.ts, so that saved findings are made again, and put the new value here.
    expect([STUDY, createHash('sha256').update(found).digest('hex').slice(0, 12)]).toEqual([4, '8f380ed3757f'])
  })
  it('finds a defender that has too much to do', () => {
    // White could trade queens and take the knight, because one pawn protects both.
    const g = game('1', { playerColor: 'w', startFen: 'r1b1k2r/pppp2pp/2n2q1n/8/1b2P3/2P2Q2/PP3PPP/RNB1KBNR w KQkq - 0 7', moves: ['a2a3', 'f6f3'], evals: [{ cp: 700, best: 'f3f6', line: ['f3f6', 'g7f6', 'c1h6', 'b4e7'] }, { cp: -100, best: 'f6f3' }, { cp: -100, best: null }] })
    expect(studyGame(g, 'w').slips.flatMap((s) => s.details)).toEqual(['missed:deflection'])
  })
  it('notices another review, another side and added lines', () => {
    const g = game('1'), stamp = studyStamp(g, 'b')
    expect(studyStamp(game('2'), 'b')).toBe(stamp)
    expect(studyStamp(g, 'w')).not.toBe(stamp)
    expect(studyStamp({ ...g, evals: g.evals!.map((e, i) => (i === 3 ? { ...e, cp: e.cp + 1 } : e)) }, 'b')).not.toBe(stamp)
    expect(studyStamp({ ...g, evals: g.evals!.map(({ line: _, ...e }) => e) }, 'b')).not.toBe(stamp)
  })
  it('saves its findings, uses them the next time, and lets other work through', async () => {
    const store = new Store(':memory:')
    for (let i = 0; i < 60; i++) store.saveGame(game(String(i)))
    let turns = 0
    const count = setInterval(() => turns++, 1)
    const trainer = new Trainer(store, () => [])
    await Promise.all([trainer.ready(), trainer.ready()])
    clearInterval(count)
    expect(turns).toBeGreaterThan(2)
    expect(store.findings().size).toBe(60)
    const fresh = new Trainer(new Store(':memory:'), () => [])
    expect(trainer.stats(null).reviewed).toBe(60)
    expect(fresh.stats(null).reviewed).toBe(0)
    // A game that is reviewed again is studied again.
    const before = store.findings().get('5')!.stamp
    store.saveGame(game('5', { evals: game('5').evals!.map((e) => ({ ...e, cp: 0 })) }))
    await trainer.ready()
    expect(store.findings().get('5')!.stamp).not.toBe(before)
    store.deleteGame('5')
    expect(store.findings().has('5')).toBe(false)
    store.load(store.dump())
    expect(store.findings().size).toBe(0)
  })
})
