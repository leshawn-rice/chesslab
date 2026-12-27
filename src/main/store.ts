// Personal data (games, progress, bots, settings) in one SQLite file, through Node's
// built-in node:sqlite, so there is no native module to rebuild. Courses and puzzles
// are content files; rows here refer to them by id.
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { GameRecord, Progress, Puzzle, Settings } from '@shared/api'
import type { CustomBot } from '@shared/bots'
import { START_RATING, updateRating } from '@shared/rating'

/** Never edit a shipped migration; append a new one. */
const MIGRATIONS = [
  `
  CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE custom_bots (id TEXT PRIMARY KEY, config TEXT NOT NULL);
  CREATE TABLE games (id TEXT PRIMARY KEY, created_at TEXT NOT NULL, record TEXT NOT NULL);
  CREATE INDEX idx_games_created ON games(created_at);
  CREATE TABLE lesson_progress (lesson_id TEXT PRIMARY KEY, step INTEGER NOT NULL, done INTEGER NOT NULL);
  CREATE TABLE puzzle_state (
    puzzle_id TEXT PRIMARY KEY,
    solved INTEGER NOT NULL,
    streak INTEGER NOT NULL,
    due_at TEXT,
    seen_at TEXT NOT NULL
  );
  `,
  // Encrypted by Windows for this user before they get here.
  `CREATE TABLE api_keys (origin TEXT PRIMARY KEY, secret BLOB NOT NULL);`
]
/** Days until a missed puzzle returns, after each success in a row. */
const REVIEW_DAYS = [1, 3, 7, 16, 35]

export class Store {
  private readonly db: DatabaseSync

  constructor(path: string, private readonly now: () => Date = () => new Date()) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
    this.db = new DatabaseSync(path)
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;')
    let v = (this.db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version
    if (v > MIGRATIONS.length) throw new Error('This data was saved by a newer version of ChessLab.')
    for (; v < MIGRATIONS.length; v++) this.db.exec(`BEGIN; ${MIGRATIONS[v]} PRAGMA user_version = ${v + 1}; COMMIT;`)
  }

  settings(): Settings {
    return Object.fromEntries((this.db.prepare('SELECT key, value FROM settings').all() as { key: string; value: string }[]).map((r) => [r.key, r.value]))
  }
  setSetting(key: string, value: string): Settings {
    this.db.prepare('INSERT INTO settings VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value)
    return this.settings()
  }

  keyOrigins(): string[] {
    return (this.db.prepare('SELECT origin FROM api_keys ORDER BY origin').all() as { origin: string }[]).map((r) => r.origin)
  }
  key(origin: string): Uint8Array | undefined {
    return (this.db.prepare('SELECT secret FROM api_keys WHERE origin = ?').get(origin) as { secret: Uint8Array } | undefined)?.secret
  }
  setKey(origin: string, secret: Uint8Array | null): void {
    if (secret) this.db.prepare('INSERT INTO api_keys VALUES (?, ?) ON CONFLICT(origin) DO UPDATE SET secret = excluded.secret').run(origin, secret)
    else this.db.prepare('DELETE FROM api_keys WHERE origin = ?').run(origin)
  }

  customBots(): CustomBot[] {
    return (this.db.prepare('SELECT config FROM custom_bots ORDER BY rowid').all() as { config: string }[]).map((r) => JSON.parse(r.config))
  }
  saveBot(bot: CustomBot): void {
    this.db.prepare('INSERT INTO custom_bots VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET config = excluded.config').run(bot.id, JSON.stringify(bot))
  }
  deleteBot(id: string): void {
    this.db.prepare('DELETE FROM custom_bots WHERE id = ?').run(id)
  }

  games(): GameRecord[] {
    return (this.db.prepare('SELECT record FROM games ORDER BY created_at DESC').all() as { record: string }[]).map((r) => JSON.parse(r.record))
  }
  game(id: string): GameRecord | undefined {
    const r = this.db.prepare('SELECT record FROM games WHERE id = ?').get(id) as { record: string } | undefined
    return r && JSON.parse(r.record)
  }
  saveGame(g: GameRecord): void {
    this.db.prepare('INSERT INTO games VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET record = excluded.record').run(g.id, g.createdAt, JSON.stringify(g))
  }
  deleteGame(id: string): void {
    this.db.prepare('DELETE FROM games WHERE id = ?').run(id)
  }

  saveLesson(p: { id: string; step: number; done: boolean }): void {
    this.db.prepare('INSERT INTO lesson_progress VALUES (?, ?, ?) ON CONFLICT(lesson_id) DO UPDATE SET step = excluded.step, done = MAX(done, excluded.done)').run(p.id, p.step, p.done ? 1 : 0)
  }

  private puzzleRating(): number {
    return Number(this.settings().puzzleRating ?? START_RATING)
  }

  nextPuzzle(all: Puzzle[], want: { theme?: string; review?: boolean; skip?: string }, random: () => number = Math.random): Puzzle | null {
    if (want.review) {
      const due = this.db.prepare('SELECT puzzle_id FROM puzzle_state WHERE due_at <= ? AND puzzle_id <> ? ORDER BY due_at').all(this.now().toISOString(), want.skip ?? '') as { puzzle_id: string }[]
      for (const d of due) { const p = all.find((x) => x.id === d.puzzle_id); if (p) return p }
      return null
    }
    const seen = new Set((this.db.prepare('SELECT puzzle_id FROM puzzle_state').all() as { puzzle_id: string }[]).map((r) => r.puzzle_id))
    const mine = this.puzzleRating()
    const pool = all.filter((p) => !seen.has(p.id) && p.id !== want.skip && (!want.theme || p.themes.includes(want.theme)))
    pool.sort((a, b) => Math.abs(a.rating - mine) - Math.abs(b.rating - mine))
    const near = pool.slice(0, 20)
    return near.length ? near[Math.floor(random() * near.length)] : null
  }

  recordPuzzle(p: Puzzle, solved: boolean): void {
    const old = this.db.prepare('SELECT streak, due_at FROM puzzle_state WHERE puzzle_id = ?').get(p.id) as { streak: number; due_at: string | null } | undefined
    // The rating moves on first tries only; seeing a puzzle again is practice.
    if (!old) this.setSetting('puzzleRating', String(updateRating(this.puzzleRating(), p.rating, solved ? 1 : 0, 32)))
    const reviewing = !solved || !!old?.due_at
    const streak = solved ? (old?.streak ?? 0) + 1 : 0
    const days = streak < REVIEW_DAYS.length ? REVIEW_DAYS[streak] : null
    const due = reviewing && days !== null ? new Date(this.now().getTime() + days * 86400000).toISOString() : null
    this.db.prepare(
      `INSERT INTO puzzle_state VALUES (?, ?, ?, ?, ?) ON CONFLICT(puzzle_id) DO UPDATE SET
       solved = MAX(solved, excluded.solved), streak = excluded.streak, due_at = excluded.due_at, seen_at = excluded.seen_at`
    ).run(p.id, solved ? 1 : 0, streak, due, this.now().toISOString())
  }

  progress(): Progress {
    const lessons: Progress['lessons'] = {}
    for (const r of this.db.prepare('SELECT * FROM lesson_progress').all() as { lesson_id: string; step: number; done: number }[]) lessons[r.lesson_id] = { step: r.step, done: !!r.done }
    const count = (sql: string, ...a: string[]) => Number((this.db.prepare(sql).get(...a) as { n: number }).n)
    return {
      lessons,
      puzzleRating: this.puzzleRating(),
      puzzlesSolved: count('SELECT COUNT(*) n FROM puzzle_state WHERE solved = 1'),
      puzzlesDue: count('SELECT COUNT(*) n FROM puzzle_state WHERE due_at <= ?', this.now().toISOString())
    }
  }

  close(): void {
    this.db.close()
  }
}
