// One damaged record must not take the other games with it.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { Chess } from 'chess.js'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { GameRecord } from '@shared/api'
import { searchable } from '@shared/find-games'
import { myGameRating } from '@shared/game-rating'
import { cleared, readBackup, writeBackup } from '../src/main/backup'
import { Trainer } from '../src/main/practice'
import { Store } from '../src/main/store'

const now = new Date('2026-12-29T10:00:00Z'), moves = 'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 f3g5 d7d5'.split(' ')
const game = (id: string): GameRecord => ({
  id, createdAt: '2026-12-28T10:00:00.000Z', updatedAt: '2026-12-28T11:00:00.000Z', botId: 'pip', botName: 'Pip', botRating: 250, playerColor: 'w', startFen: new Chess().fen(), moves, result: '1-0', ending: 'Resignation',
  clock: { minutes: 10, increment: 0 }, timeLeft: null, assisted: false, evals: [...moves, null].map((best) => ({ cp: 20, best, line: best ? [best] : [] }))
})
let dir: string, file: string, store: Store
/** Damage is found when ChessLab starts, so the store is opened again. */
const again = () => { store.close(); store = new Store(file, () => now) }
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'chesslab-games-')); file = join(dir, 'chesslab.sqlite'); store = new Store(file, () => now); store.saveGame(game('good')); store.saveGame(game('bad')) })
afterEach(() => { store.close(); rmSync(dir, { recursive: true, force: true }) })
const db = <T>(work: (d: DatabaseSync) => T): T => { const d = new DatabaseSync(file); try { return work(d) } finally { d.close() } }
const damage = (record: string | Uint8Array) => { db((d) => d.prepare("UPDATE games SET record = ? WHERE id = 'bad'").run(record)); again() }
const record = () => db((d) => (d.prepare("SELECT record FROM games WHERE id = 'bad'").get() as { record: string | Uint8Array }).record)

describe('a damaged game', () => {
  it('is left out, counted and kept as it is', () => {
    damage('{"id":"bad","moves":["e2')
    expect([store.games().map((g) => g.id), store.ownGames().length, store.unreadable().games, store.game('bad')]).toEqual([['good'], 1, 1, undefined])
    expect(record()).toBe('{"id":"bad","moves":["e2')
  })
  it('never hides the good one, wherever the damage is', () => {
    const text = JSON.stringify(game('bad'))
    for (let i = 0; i < text.length; i += 11) {
      const bad = text.slice(0, i) + '\u0001~"9'.slice(0, 1 + (i % 4)) + text.slice(i + 1 + (i % 4))
      damage(bad)
      const trainer = new Trainer(store, () => [], () => now)
      const games = store.ownGames()
      expect(games.some((g) => g.id === 'good'), bad).toBe(true)
      expect(() => { trainer.stats(null); trainer.report(); trainer.goals([]); trainer.week([]); for (const g of games) { searchable(g); myGameRating(g, games, undefined) } }, bad).not.toThrow()
      expect(record()).toBe(bad)
      // The backup can be restored, with everything in it.
      const { data } = readBackup(writeBackup(store.dump(), now), () => true)
      expect(data.games.length + data.damaged.length, bad).toBe(2)
    }
  })
  it.each([
    ['a best move that is a number', { evals: Array.from({ length: 9 }, () => ({ cp: 1, best: 5, line: 'x' })) }], ['a drill that is text', { drill: 'x' }], ['a clock that is text', { clock: 'x' }],
    ['a plan that is a number', { plan: 5 }], ['an import that is text', { imported: 'x' }], ['a name of 3 MB', { botName: 'x'.repeat(3_000_000) }], ['a link to another site', { imported: { site: 'pgn', whiteRating: null, blackRating: null, url: 'https://example.org/' } }]
  ])('stays out with %s, also when a backup brings it in', (_, change) => {
    const made = JSON.stringify({ ...game('bad'), ...change })
    damage(made)
    const check = () => {
      expect([store.games().map((g) => g.id), store.unreadable().games, record() === made]).toEqual([['good'], 1, true])
      const trainer = new Trainer(store, () => [], () => now)
      expect(() => { trainer.stats(null); trainer.report(); trainer.week([]); trainer.openingResults() }).not.toThrow()
    }
    check()
    store.load(readBackup(writeBackup(store.dump(), now), () => true).data)
    check()
  })
  it('that is no longer text comes back the same from a backup', () => {
    const bytes = new Uint8Array([0, 255, 16])
    damage(bytes)
    db((d) => d.prepare("UPDATE games SET created_at = ? WHERE id = 'bad'").run(bytes))
    store.load(readBackup(writeBackup(store.dump(), now), () => true).data)
    expect([store.games().map((g) => g.id), store.unreadable().games, record()]).toEqual([['good'], 1, bytes])
  })
  it('comes back as it was from a backup, and goes when the progress is cleared', () => {
    damage('not a game')
    const { data } = readBackup(writeBackup(store.dump(), now), () => true)
    store.load(cleared(store.dump(), 'progress', now))
    expect(store.unreadable().games).toBe(0)
    store.load(data)
    expect([store.games().length, store.unreadable().games, record()]).toEqual([1, 1, 'not a game'])
  })
  it('does not stop the statistics when only the saved findings are damaged', async () => {
    const trainer = new Trainer(store, () => [], () => now)
    await trainer.ready()
    db((d) => d.exec("UPDATE findings SET found = '{\"slips\":[' WHERE game_id = 'bad'"))
    expect(new Trainer(store, () => [], () => now).stats(null).reviewed).toBe(2)
  })
})
