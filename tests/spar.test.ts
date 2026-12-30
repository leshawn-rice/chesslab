import { resolve } from 'node:path'
import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import type { GameRecord } from '@shared/api'
import { BUILT_IN_BOTS, botNear } from '@shared/bots'
import { AREAS, studyGame } from '@shared/insights'
import { MOTIFS } from '@shared/motifs'
import { ownStarts, pickStart, readId, reportOf, sparRival, startPly, stepOf, subjectOf } from '@shared/spar'
import { loadPractice } from '../src/main/content'
import { Trainer } from '../src/main/practice'
import { Store } from '../src/main/store'

const START = new Chess().fen()
// Black takes back on d5 with the knight, and White takes on f7.
const moves = 'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 f3g5 d7d5 e4d5 f6d5 g5f7 e8f7 d1f3 f7e6 b1c3 c6b4 e1g1 c7c6 d2d4 d8f6'.split(' ')
const game = (id: string, over: Partial<GameRecord> = {}): GameRecord => ({
  id, createdAt: `2026-12-27T10:00:00.${id.padStart(3, '0')}Z`, updatedAt: '', botId: 'pip', botName: 'Pip', botRating: 100, playerColor: 'b', startFen: START, moves, result: '1-0', ending: 'Resignation', clock: null, timeLeft: null, assisted: false,
  evals: [...moves, null].map((m, i) => ({ cp: i > 10 ? 250 + i * 10 : i > 9 ? 200 : 20, best: i === 9 ? 'c6a5' : m, line: i === 9 ? ['c6a5', 'c4b5', 'c7c6'] : moves.slice(i, i + 7) })), ...over
})
const spar = (id: string, over: Partial<GameRecord> = {}, key = 'area:opening', from = 5) => game(id, { drill: { id: `spar|${key}|0:9`, title: 'Sparring', goal: 'play', area: 'opening', brief: '', plan: [], from }, ...over })
const studied = (g: GameRecord) => ({ game: g, color: g.playerColor, found: studyGame(g, g.playerColor) })
const positions = loadPractice(resolve('content')).positions

describe('where sparring starts', () => {
  const one = studied(game('0')), slip = one.found.slips[0], key = `area:${slip.area}`
  it('goes back a few moves, to a turn of the person', () => {
    expect(slip.ply).toBe(9)
    const [s] = ownStarts(key, [one])
    expect(s.moves).toEqual(moves.slice(0, 5))
    expect(s.fen.split(' ')[1]).toBe('b')
    expect(s.brief).toContain('Pip')
    expect(readId(s.id)).toEqual({ key, where: '0:9' })
  })
  it('does not start where the game was already lost, or before the first move', () => {
    const lost = game('0').evals!.map((e, i) => (i < 9 ? { ...e, cp: 900 } : e))
    expect(startPly(lost, slip, 'b', key)).toBeNull()
    expect(startPly(game('0').evals!, { ...slip, ply: 1 }, 'b', key)).toBeNull()
  })
  it('wants a lead when the subject is winning when ahead', () => {
    expect(startPly(game('0').evals!, slip, 'b', 'lead')).toBeNull()
    expect(startPly(game('0').evals!.map((e) => ({ ...e, cp: -400 })), slip, 'b', 'lead')).toBe(5)
  })
  it('leaves out other kinds of mistakes, and sparring games', () => {
    expect(ownStarts('detail:missed:smothered', [one])).toEqual([])
    expect(ownStarts(key, [studied(spar('1'))])).toEqual([])
    expect(ownStarts('area:nonsense', [one])).toEqual([])
  })
  it('takes a new position each time, for as long as there is one', () => {
    const all = ownStarts(key, ['1', '2', '3'].map((id) => studied(game(id)))), ids = all.map((s) => s.id)
    expect(all).toHaveLength(3)
    expect(pickStart(all, new Set(), [])!.id).toBe(ids[0])
    expect(pickStart(all, new Set([ids[0]]), [ids[1]])!.id).toBe(ids[2])
    expect(pickStart(all, new Set(ids), [ids[0]])!.id).toBe(ids[1])
    expect(pickStart(all, new Set(), ids)!.id).toBe(ids[0])
    expect(pickStart([], new Set(), [])).toBeNull()
  })
})

describe('the opponent', () => {
  const keys = ['lead', ...Object.keys(AREAS).map((a) => `area:${a}`), ...Object.keys(MOTIFS).flatMap((m) => [`detail:missed:${m}`, `detail:allowed:${m}`]), 'detail:habit:queen', 'detail:habit:retreat']
  it('is close in strength for every subject, and keeps its measured rating', () => {
    for (const key of keys) {
      expect(subjectOf(key), key).not.toBeNull()
      for (let rating = 100; rating <= 2900; rating += 50) {
        const { bot, rating: at, fits } = sparRival(BUILT_IN_BOTS, rating, key)
        if (fits) { expect(Math.abs(at! - rating), `${key} at ${rating}`).toBeLessThanOrEqual(250); expect(at).toBe(bot.rating) } else expect({ bot, rating: at }).toEqual(botNear(BUILT_IN_BOTS, rating))
      }
    }
  })
  it('is one that brings the problem up, where that was measured', () => {
    expect(sparRival(BUILT_IN_BOTS, 1300, 'detail:missed:pin')).toMatchObject({ bot: { id: 'hugo' }, fits: true })
    expect(sparRival(BUILT_IN_BOTS, 1000, 'detail:missed:pin')).toMatchObject({ bot: { id: 'hugo' }, fits: true })
    expect(sparRival(BUILT_IN_BOTS, 1300, 'area:safety').fits).toBe(false)
    expect(sparRival(BUILT_IN_BOTS, 750, 'detail:missed:fork').fits).toBe(false)
    expect(sparRival(BUILT_IN_BOTS, 1700, 'detail:missed:pin').fits).toBe(false)
    expect(sparRival(BUILT_IN_BOTS, 1300, 'lead')).toMatchObject({ bot: { id: 'maia' }, fits: false })
  })
  it('gets stronger after wins and weaker after losses, within limits', () => {
    const win = (n: number, over = {}) => spar(String(n), { result: '0-1', ...over })
    expect(stepOf([])).toBe(0)
    expect(stepOf([win(1), win(2)])).toBe(150)
    expect(stepOf([win(1), spar('2')])).toBe(0)
    expect(stepOf(Array.from({ length: 9 }, (_, i) => win(i)))).toBe(300)
    // Limits are met on the way, so the order counts: nine wins and then one loss.
    expect(stepOf([spar('99'), ...Array.from({ length: 9 }, (_, i) => win(i))])).toBe(225)
    expect(stepOf([win(1, { assisted: true }), win(2, { result: '*' }), game('3', { result: '0-1' })])).toBe(0)
    expect(stepOf([win(1, { result: '1/2-1/2' })])).toBe(0)
    expect(stepOf([spar('1', { result: '1/2-1/2' }, 'lead')])).toBe(-75)
  })
})

describe('the report', () => {
  const kind = `area:${studied(game('0')).found.slips[0].area}`
  it('says that the problem came back, and where', () => {
    const g = spar('1', {}, kind), r = reportOf(g, studyGame(g, 'b'))!
    expect(r.good).toBe(false)
    expect(r.again.map((m) => `${m.number} ${m.san}`)).toEqual(['5... Nxd5'])
    expect(r.moves).toBe(8)
    expect(r.text).toMatch(/^It happened once in 8 moves/)
  })
  it('names a mistake of another kind apart', () => {
    const g = spar('1', {}, 'area:endgame'), r = reportOf(g, studyGame(g, 'b'))!
    expect(r).toMatchObject({ good: true, again: [], text: 'It did not happen once in 8 moves.', other: { san: 'Nxd5' } })
  })
  it('does not praise a game without a chance, or a very short one', () => {
    const g = spar('1', {}, 'detail:missed:smothered')
    expect(reportOf(g, studyGame(g, 'b'))).toMatchObject({ good: false, chances: null, text: expect.stringContaining('No chance of this kind') })
    const short = spar('1', {}, kind, 15)
    expect(reportOf(short, studyGame(short, 'b'))).toMatchObject({ good: false, text: expect.stringContaining('too short') })
  })
  it('counts only a win when the person started ahead', () => {
    const g = spar('1', { result: '1/2-1/2' }, 'lead')
    expect(reportOf(g, studyGame(g, 'b'))!.good).toBe(false)
    const w = spar('1', { result: '0-1' }, 'lead')
    expect(reportOf(w, studyGame(w, 'b'))!.good).toBe(true)
  })
  it('is only for sparring games', () => expect(reportOf(game('1'), studyGame(game('1'), 'b'))).toBeNull())
})

describe('sparring from what is saved', () => {
  it('has something to offer before the first game', () => {
    const v = new Trainer(new Store(':memory:'), () => []).spar(positions)
    expect(v).toMatchObject({ key: 'area:middlegame', first: null, step: 0, played: 0, start: { from: null } })
    expect(v.subjects.length).toBeGreaterThan(3)
  })
  it.each(['lead', 'area:endgame', 'area:tactics', 'detail:missed:fork'])('has a set position for %s', (key) => {
    const v = new Trainer(new Store(':memory:'), () => []).spar(positions, key)
    expect(v.key).toBe(key)
    expect(new Chess(v.start.fen).turn()).toBe(v.start.color)
  })
  it('works on what stands out first, moves on after a game, and reports on it', () => {
    const store = new Store(':memory:'), trainer = new Trainer(store, () => [])
    for (let i = 0; i < 12; i++) store.saveGame(game(String(i)))
    const v = trainer.spar(positions)
    expect(v.first).not.toBeNull()
    expect(v.key).toBe(v.first!.key)
    expect(v.subjects[0].key).toBe(v.key)
    expect(v.start.from).not.toBeNull()
    const g = game('500', { startFen: v.start.startFen, drill: { id: v.start.id, title: v.start.title, goal: 'play', area: v.start.area, brief: '', plan: [], from: v.start.moves.length } })
    store.saveGame(g)
    const next = trainer.spar(positions, v.key)
    expect(next.start.id).not.toBe(v.start.id)
    expect(next).toMatchObject({ step: -75, played: 1 })
    expect(trainer.sparred('500')).toMatchObject({ key: v.key, good: false })
    expect(trainer.sparred('0')).toBeNull()
    expect(trainer.sparred('gone')).toBeNull()
    expect(trainer.spar(positions, 'nonsense').key).toBe(v.key)
  })
})
