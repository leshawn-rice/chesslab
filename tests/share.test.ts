import { Chess } from 'chess.js'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { GameRecord } from '@shared/api'
import { SHARED_BOTS } from '@shared/bots'
import { CLOCKS, GAME_FORMAT, MOST_GAMES_A_DAY, MOST_MOVES } from '@shared/game-format'
import { canShare, EXAMPLE, sharedGame } from '@shared/share'
import { settingsFrom } from '../src/main/backup'
import { Sharer } from '../src/main/share'
import { Store } from '../src/main/store'

const moves = EXAMPLE.moves, HOUR = 3600_000
const game = (id: string, over: Partial<GameRecord> = {}): GameRecord => ({
  id, createdAt: '2027-01-10T12:00:00.000Z', updatedAt: '2027-01-10T12:30:00.000Z', botId: 'milo', botName: 'Milo', botRating: 800, playerColor: 'w', startFen: new Chess().fen(), moves, result: '1-0', ending: 'Milo resigned',
  clock: { minutes: 10, increment: 0 }, timeLeft: [123456, 654321], assisted: false, evals: null, ...over
})
let store: Store, now: Date, sent: Array<{ url: string; init: RequestInit }>, answer: () => Promise<Response>, off: boolean
const sharer = (server: { url: string; months: number } | null = { url: 'https://share.test/v1/games', months: 12 }, patience = 30_000) =>
  new Sharer({ store: () => store, server, app: '9.9.9', offline: () => off, now: () => now, patience, net: (url, init) => { sent.push({ url, init }); return answer() } })
const pass = (hours: number) => { now = new Date(now.getTime() + hours * HOUR) }
beforeEach(() => { now = new Date('2027-01-10T10:00:00Z'); store = new Store(':memory:', () => now); sent = []; off = false; answer = async () => new Response(null, { status: 202 }) })
afterEach(() => store.close())

describe('what is shared', () => {
  it('counts the characters, Maia and Stockfish, and neither the coach nor a double', () => {
    expect([...SHARED_BOTS].sort()).toEqual(['dana', 'felix', 'greta', 'hugo', 'iris', 'maia', 'milo', 'nadia', 'otto', 'pip', 'rosa', 'soren', 'stockfish', 'stockfish-full', 'tilda', 'vera'])
  })
  it('has these fields and no others', () => {
    const text = JSON.stringify(sharedGame(game('secret-id'), { app: '9.9.9', games: [], placement: undefined, accounts: [{ site: 'lichess', username: 'somebody', from: 0, through: 0, checkedAt: null, history: [], ratings: [{ pace: 'Blitz', rating: 1449 }, { pace: 'Rapid', rating: 1551 }] }] }))
    expect(JSON.parse(text)).toEqual({ v: GAME_FORMAT, source: 'app', app: '9.9.9', bot: 'milo', botRating: 800, color: 'w', moves, result: '1-0', ending: 'Resignation', clock: { minutes: 10, increment: 0 }, rating: null, site: { name: 'lichess', pace: 'Rapid', rating: 1600 } })
    expect(text).not.toMatch(/secret|somebody|2027|123456/)
    expect(Object.keys(EXAMPLE).sort()).toEqual(Object.keys(JSON.parse(text)).sort())
  })
  it('is only whole games without help against the built-in bots', () => {
    expect(canShare(game('a'))).toBe(true)
    const drill = { id: 'x', title: '', goal: 'win', area: 'endgame', brief: '', plan: [], from: 0 } as unknown as GameRecord['drill']
    for (const over of [{ result: '*' }, { assisted: true }, { botId: 'custom-1' }, { botId: 'coach' }, { botId: 'double' }, { botId: 'rival:x' }, { botId: 'imported' }, { drill }, { moves: moves.slice(0, 19) }, { moves: Array(MOST_MOVES + 1).fill('e2e4') }, { startFen: '4k3/8/8/8/8/8/8/4K2R w K - 0 1' }, { imported: { site: 'pgn', whiteRating: null, blackRating: null } }] as Partial<GameRecord>[])
      expect(canShare(game('a', over)), JSON.stringify(over).slice(0, 80)).toBe(false)
  })
  it('has no clock but those the server takes', () => {
    for (const clock of [null, ...CLOCKS]) expect(canShare(game('a', { clock }))).toBe(true)
    for (const clock of [{ minutes: 10, increment: 5 }, { minutes: 47, increment: 0 }]) expect(canShare(game('a', { clock }))).toBe(false)
    expect(canShare(game('a', { ending: 'Something else' }))).toBe(false)
  })
})

describe('sharing', () => {
  it('is off, needs the word, and leaves out earlier games', async () => {
    store.saveGame(game('early', { createdAt: '2027-01-09T12:00:00.000Z' }))
    const s = sharer()
    expect(s.status()).toMatchObject({ on: false, waiting: [], example: { own: true } })
    for (const w of ['', 'yes', true, null]) expect(() => s.start(w)).toThrow('SHARE')
    pass(100); await s.tick()
    expect(sent).toEqual([])
    // Also a game with a date in the future, from a clock that was ahead.
    store.saveGame(game('ahead', { createdAt: '2028-01-01T00:00:00.000Z' })); store.saveGame(game('open', { result: '*' }))
    now = new Date('2027-01-10T10:00:00Z')
    expect(s.start(' share ')).toMatchObject({ on: true, waiting: [] })
    pass(100); await s.tick()
    expect(sent).toEqual([])
  })
  it('sends exactly what was shown, a day after the game, and once', async () => {
    const s = sharer(); s.start('SHARE'); store.saveGame(game('g')); pass(3)
    const [shown] = s.status().waiting
    expect(Date.parse(shown.sends)).toBe(now.getTime() + 24 * HOUR)
    pass(23); await s.tick(); expect(sent).toEqual([])
    pass(1); await s.tick(); pass(48); await s.tick()
    expect(sent).toHaveLength(1)
    expect(sent[0].init.body).toBe(`[${shown.text}]`)
    expect(sent[0].init).toMatchObject({ method: 'POST', credentials: 'omit', redirect: 'error', headers: { 'User-Agent': 'ChessLab' } })
    expect(s.status()).toMatchObject({ sent: 1, waiting: [] })
  })
  it('sends the text that was shown, whatever changes later', async () => {
    const s = sharer(); s.start('SHARE'); store.saveGame(game('g')); const [shown] = s.status().waiting
    store.saveAccount({ site: 'lichess', username: 'somebody', from: null, through: null, checkedAt: null, history: [], ratings: [{ pace: 'Rapid', rating: 1500 }] })
    store.saveGame(game('g', { result: '0-1' }))
    expect(s.status().waiting[0].text).toBe(shown.text)
    pass(25); await s.tick()
    expect(sent[0].init.body).toBe(`[${shown.text}]`)
  })
  it('sends at most 20 games at a time, with hours in between', async () => {
    const s = sharer(); s.start('SHARE'); for (let i = 0; i < 25; i++) store.saveGame(game(`g${i}`)); s.status(); pass(25)
    await s.tick(); pass(1); await s.tick()
    expect(sent.map((x) => JSON.parse(x.init.body as string).length)).toEqual([20])
    pass(7); await s.tick()
    expect(sent.map((x) => JSON.parse(x.init.body as string).length)).toEqual([20, 5])
  })
  it('gets many games through within what the server takes in a day, also when someone else uses the same address', async () => {
    const s = sharer(); s.start('SHARE'); for (let i = 0; i < 500; i++) store.saveGame(game(`g${i}`)); s.status(); pass(25)
    for (const others of [0, 30]) {
      const taken = new Map<string, number>(), got: number[] = []
      let refused = 0
      answer = async () => {
        const day = now.toISOString().slice(0, 10), n = JSON.parse(sent.at(-1)!.init.body as string).length, sum = (taken.get(day) ?? others) + n
        if (sum > MOST_GAMES_A_DAY) { refused++; return new Response(null, { status: 429 }) }
        taken.set(day, sum); got.push(n)
        return new Response(null, { status: 202 })
      }
      const before = s.status().waiting.length
      for (let h = 0; h < 24 * (others ? 30 : 4); h++) { await s.tick(); pass(1) }
      if (others) expect(s.status().waiting).toEqual([])
      else expect([refused, got.length]).toEqual([0, 12])
      expect(got.reduce((a, b) => a + b, 0)).toBe(before - s.status().waiting.length)
    }
    expect(s.status().sent).toBe(500)
  })
  it('never sends a game that was taken out or deleted, or anything after it is turned off', async () => {
    const s = sharer(); s.start('SHARE'); for (const id of ['a', 'b', 'c']) store.saveGame(game(id)); s.status()
    s.skip('a'); store.deleteGame('b'); pass(25)
    expect(s.status().waiting.map((w) => w.id)).toEqual(['c'])
    s.stop(); await s.tick()
    // Turning it on again does not bring them back.
    s.start('SHARE'); s.status(); pass(25); await s.tick()
    expect(sent).toEqual([])
    expect(store.shared().map((r) => [r.id, r.state])).toEqual([['a', 'skipped'], ['c', 'skipped']])
  })
  it('starts the wait again for a game with a damaged date', async () => {
    const s = sharer(); s.start('SHARE'); store.saveGame(game('g')); s.status()
    store.markShared('g', 'waiting', 'x', '{}')
    expect(s.status().waiting).toEqual([])
    expect(s.status().waiting).toMatchObject([{ id: 'g', sends: new Date(now.getTime() + 24 * HOUR).toISOString() }])
  })
  it('waits while the internet is off or missing, and a day when the server is busy', async () => {
    const s = sharer(); s.start('SHARE'); store.saveGame(game('g')); s.status(); pass(25)
    off = true; await s.tick(); expect(sent).toHaveLength(0)
    off = false; answer = async () => { throw new Error('no network') }; expect(await s.tick()).toBe(5 * 60_000); await s.tick()
    expect(sent).toHaveLength(1)
    // One more try soon, and then hours later.
    pass(0.1); expect(await s.tick()).toBeUndefined(); pass(7); await s.tick()
    expect(sent).toHaveLength(2)
    answer = async () => new Response(null, { status: 503 }); pass(1); await s.tick(); expect(s.status().problem).toContain('in a day')
    pass(23); await s.tick(); expect(sent).toHaveLength(3)
    answer = async () => new Response(null, { status: 202 }); pass(1); await s.tick()
    expect(sent).toHaveLength(4)
    expect(s.status()).toMatchObject({ sent: 1, problem: null })
  })
  it('keeps games when the server does not answer in time', async () => {
    const s = sharer(undefined, 20); s.start('SHARE'); store.saveGame(game('g')); s.status(); pass(25)
    answer = () => new Promise((_, no) => sent.at(-1)!.init.signal!.addEventListener('abort', () => no(new Error('too slow'))))
    await s.tick()
    expect(s.status().waiting).toHaveLength(1)
    answer = async () => new Response(null, { status: 504 }); pass(0.1); await s.tick()
    expect(s.status()).toMatchObject({ problem: null, waiting: [{ id: 'g' }] })
    answer = async () => new Response(null, { status: 202 }); pass(8); await s.tick()
    expect(s.status()).toMatchObject({ sent: 1, waiting: [] })
  })
  it('keeps games after an answer that is not about them', async () => {
    for (const status of [403, 404, 411, 429, 500, 503]) {
      const s = sharer(); s.start('SHARE'); store.saveGame(game(`g${status}`)); s.status(); pass(25); answer = async () => new Response(null, { status })
      await s.tick()
      expect(s.status().waiting).toHaveLength(1)
    }
  })
  it('does not send again what the server refuses', async () => {
    const s = sharer(); s.start('SHARE'); store.saveGame(game('g')); s.status(); pass(25); answer = async () => new Response(null, { status: 400 })
    await s.tick(); pass(48); await s.tick()
    expect(sent).toHaveLength(1)
    expect(s.status()).toMatchObject({ waiting: [], sent: 0, problem: expect.stringContaining('did not accept') })
  })
  it('stops a request that is on its way when it is turned off', async () => {
    const s = sharer(); s.start('SHARE'); store.saveGame(game('g')); s.status(); pass(25)
    answer = () => new Promise((_, no) => sent.at(-1)!.init.signal!.addEventListener('abort', () => no(new Error('stopped'))))
    const going = s.tick(); s.stop(); await going
    expect(s.status()).toMatchObject({ on: false, waiting: [], sent: 0 })
  })
  it('asks again when what is sent has changed', async () => {
    sharer().start('SHARE'); store.saveGame(game('g')); sharer().status(); pass(25)
    for (const server of [{ url: 'https://other.test/v1/games', months: 12 }, { url: 'https://share.test/v1/games', months: 24 }]) {
      const s = sharer(server)
      await s.tick()
      expect(s.status()).toMatchObject({ on: false, asksAgain: true, waiting: [] })
    }
    expect(sent).toEqual([])
    expect(sharer().status().on).toBe(true)
  })
  it('does nothing without a server, and never comes with a backup', async () => {
    const s = sharer(null)
    expect(() => s.start('SHARE')).toThrow('cannot share')
    expect(s.status().server).toBeNull()
    const real = sharer(); real.start('SHARE'); store.saveGame(game('g')); real.status()
    expect(store.dump().settings).not.toHaveProperty('sharing')
    const { sharing } = store.settings()
    expect(settingsFrom({ sharing, theme: 'light' }, {})).toEqual({ theme: 'light' })
    store.load(store.dump())
    expect([real.status().on, store.shared()]).toEqual([false, []])
  })
})
