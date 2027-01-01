import { describe, expect, it } from 'vitest'
import { Chess } from 'chess.js'
import { loadPractice } from '../src/main/content'
import { Trainer } from '../src/main/practice'
import { Store } from '../src/main/store'
import type { GameRecord, Puzzle } from '@shared/api'
import { buildInsights, dayStreak, guessName, myColor, opponentName, studyGame, type Attempt } from '@shared/insights'
import { checkPractice } from '@shared/practice'

import { withSide } from '@shared/imports'

describe('practice content', () => {
  it('has only legal positions and moves', () => expect(checkPractice(loadPractice('content'))).toEqual([]))
})

const START = new Chess().fen()
/** Scholar's mate the player walked into as Black: 3...Nf6 allowed Qxf7#. */
const game = (over: Partial<GameRecord> = {}): GameRecord => ({
  id: 'g', createdAt: '2026-12-27T10:00:00Z', updatedAt: '', botId: 'pip', botName: 'Pip', botRating: 250, playerColor: 'b', startFen: START,
  moves: ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'f1c4', 'g8f6', 'h5f7'], result: '1-0', ending: 'Checkmate', clock: null, timeLeft: null, assisted: false,
  evals: [{ cp: 30, best: 'e2e4' }, { cp: 30, best: 'e7e5' }, { cp: 30, best: 'g1f3' }, { cp: -30, best: 'b8c6' }, { cp: -30, best: 'f1c4' }, { cp: -20, best: 'g7g6' }, { cp: 0, mate: 1, best: 'h5f7' }, { cp: 10000, best: null }], ...over
})
const at = '2026-12-27T10:00:00Z'
const answer = (theme: string, ok: boolean): Attempt => ({ at, kind: 'puzzle', ref: 'x', themes: [theme], ok, rating: 600, mine: 600 })
const puzzles: Puzzle[] = Array.from({ length: 60 }, (_, i) => ({ id: `p${i}`, fen: START, moves: [], rating: 600 + i, themes: [['mateIn1', 'fork', 'defensiveMove'][i % 3]] }))

describe('weaknesses', () => {
  it('finds a move that allowed checkmate, for the side the player had', () => {
    const { slips } = studyGame(game(), 'b')
    expect(slips).toMatchObject([{ ply: 5, area: 'threats', san: 'Nf6', bestSan: 'g6' }])
    expect(studyGame(game(), 'w').slips).toEqual([])
  })
  it('calls a queen left where it can be taken a loose piece', () => {
    const g = game({ playerColor: 'w', moves: ['e2e4', 'e7e5', 'd1g4', 'g8f6', 'g4d7', 'b8d7'], evals: [{ cp: 30, best: 'e2e4' }, { cp: 30, best: 'e7e5' }, { cp: 30, best: 'g1f3' }, { cp: 0, best: 'g8f6' }, { cp: -20, best: 'g4e2' }, { cp: -800, best: 'b8d7' }, { cp: -800, best: 'b1c3' }] })
    expect(studyGame(g, 'w').slips).toMatchObject([{ ply: 4, area: 'safety', what: 'This let your opponent take your queen on d7.' }])
  })
  it('puts the area with the most trouble first and says why', () => {
    const r = buildInsights([{ game: game(), color: 'b', found: studyGame(game(), 'b') }], [], [])
    expect(r.areas[0]).toMatchObject({ area: 'threats', slips: 1 })
    expect(r.areas[0].evidence[0]).toMatch(/1 mistake in your last game,/)
  })
  it('finds a weak puzzle theme, but not from a couple of misses', () => {
    const many = buildInsights([], [...Array(8)].map(() => answer('fork', false)), [])
    expect(many.areas[0].area).toBe('tactics')
    expect(many.areas[0].themes[0]).toMatchObject({ theme: 'fork', tried: 8, right: 0 })
    expect(buildInsights([], [answer('fork', false)], []).areas.every((a) => !a.evidence.length)).toBe(true)
  })
  it('works out who the player is in imported games', () => {
    const games = ['Ann vs. Bob', 'Cy vs. Ann', 'Ann vs. Di'].map((botName, i) => game({ id: `${i}`, botId: 'imported', botName }))
    expect(guessName(games)).toBe('Ann')
    expect(games.map((g) => myColor(withSide(g, { general: ['Ann'], sites: {} })))).toEqual(['w', 'b', 'w'])
    expect(myColor(games[0])).toBeNull()
  })
  it('counts days in a row, up to today or yesterday', () => {
    const day = (n: number) => new Date(2026, 11, n, 9).toISOString()
    expect(dayStreak([day(27), day(26), day(24)], new Date(2026, 11, 27, 20))).toBe(2)
    expect(dayStreak([day(26)], new Date(2026, 11, 27, 20))).toBe(1)
    expect(dayStreak([day(24)], new Date(2026, 11, 27, 20))).toBe(0)
  })
})

describe('the name of the opponent', () => {
  const game = (g: object) => ({ botId: 'imported', botName: 'Anna vs. Ben', playerColor: 'w', ...g }) as GameRecord
  it('comes from the other side of an imported game', () => {
    expect(opponentName(game({ side: 'w' }))).toBe('Ben')
    expect(opponentName(game({ side: 'b' }))).toBe('Anna')
  })
  it('is unknown without a side or a name', () => {
    expect(opponentName(game({}))).toBeNull()
    expect(opponentName(game({ side: 'w', botName: 'Anna vs. ?' }))).toBeNull()
  })
  it('is the bot in other games', () => expect(opponentName(game({ botId: 'pip', botName: 'Pip' }))).toBe('Pip'))
})

describe('practice sessions', () => {
  const setup = () => {
    let now = new Date('2026-12-27T12:00:00Z')
    const store = new Store(':memory:', () => now)
    return { store, trainer: new Trainer(store, () => puzzles, () => new Date(now)), later: (days: number) => { now = new Date(now.getTime() + days * 86400000 + 1000) } }
  }
  it('bring back a mistake from a game until it is learned', () => {
    const { store, trainer, later } = setup()
    store.saveGame(game())
    const [item] = trainer.session('mistakes')
    expect(item).toMatchObject({ kind: 'mistake', gameId: 'g', color: 'b', slip: { bestUci: 'g7g6' } })
    trainer.record({ kind: 'mistake', ref: 'game:g:5', themes: ['threats'], ok: false })
    expect(trainer.report().mistakesDue).toBe(0)
    later(1)
    expect(trainer.report().mistakesDue).toBe(1)
    trainer.record({ kind: 'mistake', ref: 'game:g:5', themes: ['threats'], ok: true })
    later(1)
    expect(trainer.report().mistakesDue).toBe(0)
  })
  it('mix own mistakes with different puzzles, mostly on the weak area', () => {
    const { store, trainer } = setup()
    store.saveGame(game())
    const items = trainer.session('daily')
    expect(items).toHaveLength(10)
    expect(items[0].kind).toBe('mistake')
    const ids = items.flatMap((i) => (i.kind === 'puzzle' ? i.puzzle.id : []))
    expect(new Set(ids).size).toBe(9)
    expect(items.some((i) => i.kind === 'puzzle' && i.puzzle.themes[0] === 'defensiveMove')).toBe(true)
  })
  it('give a newcomer simple puzzles, and list games still to be analyzed', () => {
    const { store, trainer } = setup()
    expect(trainer.session('daily')).toHaveLength(10)
    store.saveGame(game({ evals: null }))
    expect(trainer.report().unstudied).toEqual(['g'])
  })
  it('only move a card on when it was due', () => {
    const { store, later } = setup()
    const day = (due: string | null) => due && due.slice(0, 10)
    expect(day(store.recordCard('opening:x:0', { ok: false }))).toBe('2026-12-28')
    for (let i = 0; i < 5; i++) expect(day(store.recordCard('opening:x:0', { ok: true }))).toBe('2026-12-28')
    later(1)
    expect(store.recordCard('opening:x:0', { ok: true })! > '2026-12-29').toBe(true)
  })
  it('offer an area only when a session on it has something in it', () => {
    const { store, trainer } = setup()
    store.saveGame(game())
    expect(trainer.report().dueByArea).toEqual({ threats: 1 })
    expect(trainer.session('mistakes', 'threats')).toHaveLength(1)
    // An inaccuracy counts as evidence, but is too small to practice.
    const evals = game().evals!.map((e, i) => (i === 6 ? { cp: 130, best: 'h5f7' } : e))
    store.saveGame(game({ id: 'h', evals }))
    trainer.record({ kind: 'mistake', ref: 'game:g:5', themes: ['threats'], ok: true })
    expect(trainer.report().insights.areas.reduce((a, x) => a + x.slips, 0)).toBe(2)
    expect(trainer.report().dueByArea).toEqual({})
  })
  it('bring back mistakes from games older than the latest thirty', () => {
    const { store, trainer } = setup()
    store.saveGame(game())
    for (let i = 0; i < 40; i++) store.saveGame(game({ id: `new${i}`, createdAt: '2026-12-27T11:00:00Z', evals: null }))
    expect(trainer.session('mistakes')).toMatchObject([{ gameId: 'g' }])
    expect(trainer.report().insights.gamesStudied).toBe(0)
  })
  it('count only the first answer to a lesson step', () => {
    const { store, trainer } = setup()
    const answer = (ref: string, ok: boolean) => trainer.record({ kind: 'lesson', ref, themes: ['fork'], ok })
    answer('wm-fork:1', false); answer('wm-fork:1', true); answer('wm-fork:2', true)
    expect(store.attempts().map((a) => [a.ref, a.ok])).toEqual([['wm-fork:2', true], ['wm-fork:1', false]])
  })
})
