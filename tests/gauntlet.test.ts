// The opponents in the gauntlet: their openings, how they choose a move, and how someone gets past them.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import type { GameRecord } from '@shared/api'
import { BUILT_IN_BOTS, PORTRAITS, SHARED_BOTS } from '@shared/bots'
import { colorFor, FACES, GAUNTLET, gauntletReport, inCenter, isTypical, runOf } from '@shared/gauntlet'
import type { Slip } from '@shared/insights'
import { huntMove, ownMove, pickHuman, weigh, type HumanLevel } from '@shared/human'
import { humanMove } from '../src/main/maia'

const START = new Chess().fen()
const seeded = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
const even = (fen: string) => { const all = new Chess(fen).moves({ verbose: true }); return all.map((m) => ({ uci: m.lan, p: 1 / all.length })) }
/** Every one of these as likely as the others. */
const some = (...ucis: string[]) => ucis.map((uci) => ({ uci, p: 1 / ucis.length }))
const plain: HumanLevel = { ask: 1500, care: 0.1, sees: 0, depth: 3, nodes: 100000, failing: 'ahead', much: 1 }

describe('the opponents', () => {
  it('get stronger one after the other, and each has a face, a weak spot and a lesson of its own', () => {
    const ratings = GAUNTLET.map((b) => b.rating)
    expect(ratings).toEqual([...ratings].sort((a, b) => a - b))
    for (const list of [GAUNTLET.map((b) => b.id), GAUNTLET.map((b) => b.level.failing), GAUNTLET.map((b) => b.lesson)]) expect(new Set(list).size).toBe(GAUNTLET.length)
    const faces = [...Object.values(PORTRAITS), ...GAUNTLET.map((b) => FACES[b.id])].map((f) => `${f.piece} ${f.hue}`)
    expect(new Set(faces).size).toBe(faces.length)
  })
  it('point to a lesson and puzzles that exist', () => {
    const lessons = readdirSync('content/courses').map((f) => readFileSync(`content/courses/${f}`, 'utf8')).join('\n'), puzzles = readFileSync('content/puzzles.csv', 'utf8')
    for (const b of GAUNTLET) { expect(lessons).toMatch(new RegExp(`- id: ${b.lesson}\\s`)); expect(puzzles).toMatch(new RegExp(`[, ]${b.theme}[, ]`)) }
  })
  it('are not in the list that the website and its server use', () => {
    for (const { id } of GAUNTLET) { expect(SHARED_BOTS).not.toContain(id); expect(BUILT_IN_BOTS.some((b) => b.id === id)).toBe(false) }
  })
  it.each(GAUNTLET.map((b) => [b.name, b] as const))('%s knows an answer to the usual first moves', (_, bot) => {
    for (const color of ['w', 'b'] as const) for (const { name, lines } of bot.own[color]) for (const line of lines) {
      const g = new Chess()
      for (const san of line.split(' ')) {
        const fen = g.fen(), mine = g.turn() === color
        expect(() => g.move(san), `${name}: ${line}`).not.toThrow()
        if (mine) expect(ownMove(bot.own, fen), `${name}: ${line}`).not.toBeNull()
      }
    }
    expect(ownMove(bot.own, START)).not.toBeNull()
    for (const first of ['e4', 'd4']) { const g = new Chess(); g.move(first); expect(ownMove(bot.own, g.fen()), first).not.toBeNull() }
    expect(ownMove(bot.own, '4k3/8/8/8/8/8/8/4K2R w - - 0 1')).toBeNull()
  })
})

describe('choosing a move', () => {
  it('avoids moves that lose something, the more careful it is', () => {
    // The queen can take a pawn that the other pawn protects.
    const fen = '4k3/2p5/3p4/8/8/8/3Q4/4K3 w - - 0 1', chance = (care: number) => { const t = weigh(some('d2d6', 'd2d3', 'e1e2', 'd2c3'), [fen], { ...plain, care }); return t.find((x) => x.uci === 'd2d6')!.weight / t.reduce((a, x) => a + x.weight, 0) }
    expect(chance(0)).toBeCloseTo(0.25, 5)
    expect(chance(0.2)).toBeLessThan(chance(0.05))
    expect(chance(0.2)).toBeLessThan(0.001)
  })
  it('walks into its own kind of tactic, and not into others', () => {
    // After Qxh5 the knight forks the king and the rook.
    const fen = '1q3rk1/5pp1/8/4p2p/3n4/8/2P2PPP/R2QKB2 w - - 0 1', into = (failing: HumanLevel['failing']) => weigh(some('d1h5', 'd1d2', 'd1d3', 'a1c1'), [fen], { ...plain, failing, much: 5 }).find((t) => t.uci === 'd1h5')!
    expect(into('fork').into).toContain('fork')
    expect(into('fork').weight).toBeCloseTo(5 * Math.sqrt(1 / 4), 5)
    expect(into('lines').weight).toBeLessThan(0.3 / 4)
  })
  it('loses its care in the situation it handles badly', () => {
    const won = '4k3/8/3p4/2p5/8/8/3Q1PPP/4K3 w - - 0 1', risky = (level: Partial<HumanLevel>) => weigh(even(won), [won], { ...plain, ...level }).find((t) => t.uci === 'd2d6')!
    const all = (level: Partial<HumanLevel>) => weigh(even(won), [won], { ...plain, ...level })
    expect(risky({}).chance).toBeGreaterThan(75)
    const spread = (list: ReturnType<typeof all>) => Math.min(...list.map((t) => t.weight)) / Math.max(...list.map((t) => t.weight))
    expect(spread(all({ failing: 'ahead', much: 0 }))).toBeCloseTo(1, 5)
    expect(spread(all({ failing: 'behind', much: 0 }))).toBeLessThan(0.1)
    expect(spread(all({ failing: 'endgame', much: 0 }))).toBeCloseTo(1, 5)
  })
  it('thinks of the best move even when Maia does not', () => {
    const fen = '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', others = even(fen).filter((m) => m.uci !== 'd1d8')
    expect(weigh(others, [fen], plain).some((t) => t.uci === 'd1d8')).toBe(false)
    expect(weigh(others, [fen], { ...plain, sees: 0.1 }).find((t) => t.uci === 'd1d8')).toMatchObject({ p: 0.1, chance: expect.closeTo(97.5, 0) })
  })
  it('rarely castles when it forgets its king', () => {
    const fen = 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4', w = (failing: HumanLevel['failing']) => weigh(some('e1g1', 'd2d3', 'c2c3'), [fen], { ...plain, care: 0, failing, much: 0.05 }).find((t) => t.uci === 'e1g1')!.weight
    expect(w('king')).toBeCloseTo(w('lines') * 0.05, 6)
  })
  it('mates a lone king, whatever its level', () => {
    const g = new Chess('8/8/3k4/8/8/8/3R4/K7 w - - 0 1'), random = seeded(3), fens = [g.fen()]
    while (!g.isGameOver()) { const all = g.moves(); g.move(g.turn() === 'w' ? huntMove(fens, random)! : all[Math.floor(random() * all.length)]); fens.push(g.fen()) }
    expect(g.isCheckmate()).toBe(true)
    expect(huntMove([START])).toBeNull()
  })
  it('still has a move when there is no time to look', () => {
    expect(weigh(some('e2e4', 'd2d4'), [START], plain, -1)).toMatchObject([{ uci: 'e2e4', weight: 0.5 }, { uci: 'd2d4', weight: 0.5 }])
  })
  it('picks by weight', () => {
    const t = [{ uci: 'a', weight: 1 }, { uci: 'b', weight: 3 }].map((x) => ({ p: 0, chance: 0, loss: 0, into: [], falls: false, ...x }))
    expect([0, 0.24, 0.26, 0.99].map((r) => pickHuman(t, () => r))).toEqual(['a', 'a', 'b', 'b'])
  })
  it.skipIf(!existsSync('models/maia3-5m.onnx'))('gives a legal move for every opponent, in time', async () => {
    const g = new Chess(), fens = [g.fen()]
    for (const m of ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'd3', 'Be7', 'O-O', 'O-O', 'Re1', 'd6']) { g.move(m); fens.push(g.fen()) }
    const legal = g.moves({ verbose: true }).map((m) => m.lan)
    for (const { level, name } of GAUNTLET) { const from = performance.now(); expect(legal, name).toContain(await humanMove({ maia3: 'models/maia3-5m.onnx', maia2: '' }, fens, legal, level)); expect(performance.now() - from, name).toBeLessThan(6000) }
  }, 60000)
})

let day = 0
const game = (botId: string, playerColor: 'w' | 'b', result: GameRecord['result'], more: Partial<GameRecord> = {}): GameRecord => ({
  id: `g${++day}`, createdAt: new Date(Date.UTC(2026, 0, 1, 0, day)).toISOString(), updatedAt: '', botId, botName: botId, botRating: GAUNTLET.find((b) => b.id === botId)?.rating ?? 1000, playerColor,
  startFen: START, moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6'], result, ending: '', clock: null, timeLeft: null, assisted: false, evals: null, ...more
})

describe('getting through', () => {
  it('starts at the opponent closest to the rating', () => {
    expect(runOf([])).toMatchObject({ first: 0, next: 0 })
    expect(runOf([], { at: '2026-01-01T00:00:00Z', rating: 1480, puzzleRating: 1480, known: [], missed: [] })).toMatchObject({ first: 5, next: 5 })
    expect(runOf([], { at: '2026-01-01T00:00:00Z', rating: 1480, puzzleRating: 1480, known: [], missed: [] }).standings.map((s) => s.open)).toEqual([true, true, true, true, true, true, false, false])
  })
  it('takes a win with each color to get past one', () => {
    const one = runOf([game('benny', 'w', '1-0')])
    expect(one).toMatchObject({ next: 0 })
    expect(one.standings[0]).toMatchObject({ w: true, b: false, past: false })
    expect(colorFor(one.standings[0])).toBe('b')
    expect(one.standings[1].open).toBe(false)
    const both = runOf([game('benny', 'w', '1-0'), game('benny', 'b', '0-1')])
    expect(both.next).toBe(1)
    expect(both.standings.map((s) => s.open)).toEqual([true, true, false, false, false, false, false, false])
  })
  it('does not count losses, draws, help or practice positions', () => {
    const drill = { id: 'x', title: '', goal: 'play' as const, area: 'opening' as const, brief: '', plan: [], from: 0 }
    const run = runOf([game('benny', 'w', '0-1'), game('benny', 'w', '1/2-1/2'), game('benny', 'w', '1-0', { assisted: true }), game('benny', 'b', '0-1', { drill }), game('benny', 'b', '*')])
    expect(run.standings[0]).toMatchObject({ w: false, b: false, games: 2 })
  })
  it('keeps the saved start, however the rating changes later', () => {
    const wins = Array.from({ length: 40 }, () => game('soren', 'w', '1-0', { botRating: 2150 }))
    expect(runOf(wins).first).toBeGreaterThan(4)
    expect(runOf(wins, null, 'cleo')).toMatchObject({ first: 1, next: 1 })
    expect(runOf([], null, 'someone')).toMatchObject({ first: 0, next: 0 })
  })
  it('ends once everyone from the start on is beaten', () => {
    expect(runOf(GAUNTLET.flatMap((b) => [game(b.id, 'w', '1-0'), game(b.id, 'b', '0-1')])).next).toBeNull()
  })
})

describe('the report on a game', () => {
  // Benny leaves his queen on g4, where the bishop takes it.
  const moves = ['e2e4', 'e7e5', 'd1g4', 'd7d5', 'g4g5', 'd8g5'], line = (cp: number, ...uci: string[]) => ({ cp, best: uci[0], line: uci })
  const left = (answer: string): GameRecord => game('benny', 'b', '0-1', {
    moves: [...moves.slice(0, 4), 'b1c3', answer],
    evals: [line(30, 'e2e4'), line(30, 'e7e5'), line(30, 'g1f3'), line(-20, 'd7d5'), line(-30, 'g4f3', 'd5e4'), line(-900, 'c8g4', 'c3d5', 'd8d5'), line(answer === 'c8g4' ? -900 : 0, 'c3d5')]
  })
  it('counts the typical mistake and whether it was punished', () => {
    const hit = gauntletReport(left('c8g4'))!, missed = gauntletReport(left('a7a6'))!
    expect(hit.typical).toMatchObject([{ ply: 4, number: '3.', san: 'Nc3', punished: true }])
    expect(hit).toMatchObject({ good: true, text: 'It happened once, and you punished it.' })
    expect(missed).toMatchObject({ good: false, text: 'It happened once, and you let it go.' })
  })
  it('does not say that a mistake which ended the game was let go', () => {
    const g = left('c8g4'), end = { ...g, moves: g.moves.slice(0, 5), evals: g.evals!.slice(0, 6) }
    expect(gauntletReport(end)).toMatchObject({ good: false, typical: [{ punished: null }], text: 'It happened once, and the game ended with it.' })
  })
  it('blames the king in the center only when the punishment goes for it', () => {
    const slip = (fen: string, uci: string, details: Slip['details'] = []) => ({ fen, uci, details, phase: 'opening', before: { cp: 0, best: null } }) as unknown as Slip
    // After ...f6 the queen's check on h5 is the point.
    const open = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2'
    expect(isTypical('king', slip(open, 'f7f6'), 'b', ['f3e5', 'f6e5', 'd1h5'])).toBe(true)
    expect(isTypical('king', slip(open, 'f7f6'), 'b', ['b1c3', 'b8c6'])).toBe(false)
    expect(isTypical('king', slip(open, 'f7f6', ['allowed:hanging']), 'b', ['f3e5', 'f6e5', 'd1h5'])).toBe(false)
    expect(inCenter('8/5p2/4k3/8/8/4K3/5P2/8 b - - 0 40', 'b')).toBe(false)
    expect(inCenter('r1bq1rk1/pppp1ppp/2n2n2/2b1p3/2B1P3/3P1N2/PPP2PPP/RNBQ1RK1 b - - 0 6', 'b')).toBe(false)
  })
  it('needs a finished and analyzed game against one of them', () => {
    expect(gauntletReport({ ...left('c8g4'), evals: null })).toBeNull()
    expect(gauntletReport({ ...left('c8g4'), botId: 'pip' })).toBeNull()
    expect(gauntletReport({ ...left('c8g4'), result: '*' })).toBeNull()
  })
})
