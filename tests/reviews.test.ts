import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, it } from 'vitest'
import { DataSchema } from '../src/main/backup'
import { Store } from '../src/main/store'

const p = { id: 'a', fen: '', moves: ['x', 'x', 'x', 'x'], rating: 600, themes: ['fork'] }
const make = (path = ':memory:') => { const t = { now: new Date('2026-12-27T10:00:00Z') }; return { t, s: new Store(path, () => t.now), later: (days: number) => { t.now = new Date(t.now.getTime() + days * 86400000) } } }
const days = (due: string | null, from: Date) => Math.round((Date.parse(due!) - from.getTime()) / 86400000)

it('keeps the reviews of someone who had the fixed steps', () => {
  const dir = mkdtempSync(join(tmpdir(), 'chesslab-old-'))
  const path = join(dir, 'old.db')
  make(path).s.close()
  // Back to how version 5 left the file.
  const db = new DatabaseSync(path)
  for (const t of ['puzzle_state', 'cards']) for (const c of ['stability', 'difficulty', 'reps', 'lapses']) db.exec(`ALTER TABLE ${t} DROP COLUMN ${c}`)
  for (const c of ['ms', 'hints', 'idea', 'tries', 'shown', 'gap']) db.exec(`ALTER TABLE attempts DROP COLUMN ${c}`)
  db.exec(`DROP TABLE repertoire; DROP TABLE findings; DROP TABLE collections; DROP TABLE collection_puzzles; DROP TABLE notebooks; DROP TABLE chapters; DROP TABLE reviews; DROP TABLE rivals; DROP TABLE reports; DROP TABLE shared; PRAGMA user_version = 5;
    INSERT INTO cards VALUES ('opening:x:0', 2, '2026-12-27T09:00:00.000Z', '2026-12-20T09:00:00.000Z'), ('opening:x:1', 5, NULL, '2026-12-01T09:00:00.000Z');
    INSERT INTO puzzle_state VALUES ('a', 1, 1, '2026-12-27T09:00:00.000Z', '2026-12-24T09:00:00.000Z');
    INSERT INTO attempts (at, kind, ref, themes, ok, rating, mine) VALUES ('2026-12-24T09:00:00.000Z', 'puzzle', 'a', '["fork"]', 0, 600, 600);`)
  db.close()
  const { s, t } = make(path)
  expect([s.cards().get('opening:x:0')!.due, s.cards().get('opening:x:1')!.due]).toEqual(['2026-12-27T09:00:00.000Z', null])
  expect(s.progress().puzzlesDue).toBe(1)
  expect(s.attempts()[0]).toMatchObject({ ref: 'a', ok: false, ms: null })
  expect(days(s.recordCard('opening:x:0', { ok: true }), t.now)).toBeGreaterThan(7)
  expect(s.recordCard('opening:x:1', { ok: true })).toBeNull()
  expect(days(s.recordPuzzle(p, true), t.now)).toBeGreaterThan(3)
  s.close()
  rmSync(dir, { recursive: true, force: true })
})
it('reads backups from before reviews adapted', () => {
  const { s } = make()
  s.recordCard('c', { ok: false })
  const d = JSON.parse(JSON.stringify(s.dump()))
  for (const c of d.cards) for (const k of ['stability', 'difficulty', 'reps', 'lapses']) delete c[k]
  const read = DataSchema.parse(d)
  s.load(read as never)
  expect(s.card('c')).toMatchObject({ stability: 1, streak: 0 })
  expect(DataSchema.safeParse({ ...read, cards: [{ ...read.cards[0], stability: 0 }] }).success).toBe(false)
})
it('asks sooner after help and later after a quick answer', () => {
  const after = (how: object, ok = true) => { const { s, t, later } = make(); s.recordPuzzle(p, false); later(1); s.recordPuzzle(p, true); later(3); return days(s.recordPuzzle(p, ok, how), t.now) }
  expect(after({ ms: 4000 })).toBeGreaterThan(after({ ms: 40000 }))
  expect(after({ ms: 40000 })).toBeGreaterThan(after({ ms: 400000 }))
  expect(after({ hints: 1 })).toBe(1)
})
it('keeps a hint from costing rating, and remembers how an answer was given', () => {
  const { s, t, later } = make()
  s.recordPuzzle(p, false, { hints: 1, ms: 3000 })
  s.finishAttempt('a', { tries: 2, ms: 9000, shown: false })
  expect(s.puzzleRating()).toBe(600)
  expect(s.attempts()[0]).toMatchObject({ ok: false, hints: 1, tries: 2, ms: 9000, shown: false, gap: null })
  expect(s.memory()).toEqual({ missed: 0, recognized: 1, recalled: 0, retained: 0 })
  later(2)
  s.recordPuzzle(p, true)
  expect(s.attempts()[0].gap).toBeCloseTo(2, 5)
  expect(s.memory().recalled).toBe(1)
  later(30)
  s.recordPuzzle(p, true)
  expect(s.memory().retained).toBe(1)
  expect(t.now).toBeTruthy()
  // Nonsense from the window is dropped.
  s.recordPuzzle({ ...p, id: 'b' }, true, { ms: -5 })
  expect(s.attempts()[0].ms).toBeNull()
})
