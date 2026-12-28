// Personal data (games, progress, bots, settings) in one SQLite file, through Node's
// built-in node:sqlite, so there is no native module to rebuild. Courses and puzzles
// are content files; rows here refer to them by id.
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { GameRecord, Progress, Puzzle, Settings } from '@shared/api'
import type { CustomBot } from '@shared/bots'
import type { Attempt } from '@shared/insights'
import { cardId, type OwnLine } from '@shared/practice'
import { movesOfLines, refOf, repertoireProblem, type RepChange, type RepMove } from '@shared/repertoire'
import { namesOf, withSide, type Names } from '@shared/imports'
import type { Site, SiteAccount } from '@shared/sites'
import type { BackupData } from './backup'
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
  `CREATE TABLE api_keys (origin TEXT PRIMARY KEY, secret BLOB NOT NULL);`,
  // Practice: every answer given, spaced repetition for mistakes and opening lines, and best scores.
  `
  CREATE TABLE attempts (id INTEGER PRIMARY KEY, at TEXT NOT NULL, kind TEXT NOT NULL, ref TEXT NOT NULL, themes TEXT NOT NULL, ok INTEGER NOT NULL, rating INTEGER, mine INTEGER);
  CREATE INDEX idx_attempts_at ON attempts(at);
  CREATE TABLE cards (id TEXT PRIMARY KEY, streak INTEGER NOT NULL, due_at TEXT, seen_at TEXT NOT NULL);
  CREATE TABLE scores (mode TEXT PRIMARY KEY, best INTEGER NOT NULL);
  `,
  // Opening lines the person added.
  `CREATE TABLE own_lines (id TEXT PRIMARY KEY, opening TEXT NOT NULL, side TEXT NOT NULL, name TEXT NOT NULL, pgn TEXT NOT NULL);`,
  // Accounts on chess sites, one for each site.
  `CREATE TABLE sites (site TEXT PRIMARY KEY, record TEXT NOT NULL);`,
  // Taken by the review scheduler, which is built on another branch.
  `SELECT 1;`,
  // Moves of the person's repertoire. Each belongs to the position it is played from.
  `CREATE TABLE repertoire (side TEXT NOT NULL, key TEXT NOT NULL, uci TEXT NOT NULL, san TEXT NOT NULL, next TEXT NOT NULL, note TEXT NOT NULL, hard INTEGER NOT NULL, ord INTEGER NOT NULL, PRIMARY KEY (side, key, uci));`
]
/** The migration that added the repertoire. */
const REPERTOIRE = 7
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
    const old = v
    for (; v < MIGRATIONS.length; v++) this.db.exec(`BEGIN; ${MIGRATIONS[v]} PRAGMA user_version = ${v + 1}; COMMIT;`)
    // Lines saved earlier become the start of the repertoire. They also stay in the opening trainer.
    if (old < REPERTOIRE && this.ownLines().length) this.together(() => this.putMoves(movesOfLines(this.ownLines())))
  }

  settings(): Settings {
    return Object.fromEntries((this.db.prepare('SELECT key, value FROM settings').all() as { key: string; value: string }[]).map((r) => [r.key, r.value]))
  }
  setSetting(key: string, value: string): Settings {
    this.db.prepare('INSERT INTO settings VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value)
    return this.settings()
  }

  /** Forgets all API keys, and leaves no trace of cleared data in the file. */
  forgetKeys(): void {
    this.db.exec('DELETE FROM api_keys; VACUUM; PRAGMA wal_checkpoint(TRUNCATE);')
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
  /** What the person is called in games from elsewhere. */
  names(games = this.games()): Names {
    return namesOf(this.settings(), this.accounts(), games)
  }
  /** Every game, with the person's side worked out in the imported ones. */
  ownGames(): GameRecord[] {
    const games = this.games()
    const names = this.names(games)
    return games.map((g) => withSide(g, names))
  }
  accounts(): SiteAccount[] {
    return (this.db.prepare('SELECT record FROM sites ORDER BY site').all() as { record: string }[]).map((r) => JSON.parse(r.record))
  }
  saveAccount(a: SiteAccount): void {
    this.db.prepare('INSERT INTO sites VALUES (?, ?) ON CONFLICT(site) DO UPDATE SET record = excluded.record').run(a.site, JSON.stringify(a))
  }
  forgetAccount(site: Site): void {
    this.db.prepare('DELETE FROM sites WHERE site = ?').run(site)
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

  puzzleRating(): number {
    return Number(this.settings().puzzleRating ?? START_RATING)
  }

  /** Missed puzzles that are ready for another try, longest waiting first. */
  duePuzzles(all: Puzzle[]): Puzzle[] {
    const due = this.db.prepare('SELECT puzzle_id FROM puzzle_state WHERE due_at <= ? ORDER BY due_at').all(this.now().toISOString()) as { puzzle_id: string }[]
    return due.flatMap((d) => all.find((x) => x.id === d.puzzle_id) ?? [])
  }

  nextPuzzle(all: Puzzle[], want: { theme?: string; review?: boolean; skip?: string }, random: () => number = Math.random): Puzzle | null {
    if (want.review) {
      return this.duePuzzles(all).find((p) => p.id !== want.skip) ?? null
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
    this.addAttempt({ kind: old ? 'review' : 'puzzle', ref: p.id, themes: p.themes, ok: solved, rating: p.rating, mine: this.puzzleRating() })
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

  addAttempt(a: Omit<Attempt, 'at'>): void {
    this.db.prepare('INSERT INTO attempts (at, kind, ref, themes, ok, rating, mine) VALUES (?, ?, ?, ?, ?, ?, ?)').run(this.now().toISOString(), a.kind, a.ref, JSON.stringify(a.themes), a.ok ? 1 : 0, a.rating, a.mine)
  }
  hasAttempt(kind: Attempt['kind'], ref: string): boolean {
    return !!this.db.prepare('SELECT 1 FROM attempts WHERE kind = ? AND ref = ? LIMIT 1').get(kind, ref)
  }
  /** The latest answers, newest first. */
  attempts(limit = 600): Attempt[] {
    return (this.db.prepare('SELECT * FROM attempts ORDER BY id DESC LIMIT ?').all(limit) as { at: string; kind: Attempt['kind']; ref: string; themes: string; ok: number; rating: number | null; mine: number | null }[])
      .map((r) => ({ at: r.at, kind: r.kind, ref: r.ref, themes: JSON.parse(r.themes), ok: !!r.ok, rating: r.rating, mine: r.mine }))
  }
  /** When each answer was given and in which training mode, newest first. */
  answers(): { at: string; kind: string }[] {
    return (this.db.prepare('SELECT at, kind FROM attempts ORDER BY id DESC LIMIT 20000').all() as { at: string; kind: string }[]).map((r) => ({ at: r.at, kind: r.kind }))
  }
  openingsLearned(): number {
    return Number((this.db.prepare("SELECT COUNT(*) n FROM cards WHERE id LIKE 'opening:%' AND id NOT LIKE 'opening:rep:%' AND streak > 0").get() as { n: number }).n)
  }

  /** Cards seen before. due is null once a card is learned for good. */
  cards(): Map<string, { due: string | null }> {
    return new Map((this.db.prepare('SELECT id, due_at FROM cards').all() as { id: string; due_at: string | null }[]).map((r) => [r.id, { due: r.due_at }]))
  }
  /** Returns when the card comes back, or null once it is learned. */
  recordCard(id: string, ok: boolean): string | null {
    const old = this.db.prepare('SELECT streak, due_at FROM cards WHERE id = ?').get(id) as { streak: number; due_at: string | null } | undefined
    // Repeating a card early is welcome, but only a success after the break shows that it stuck.
    if (ok && old && (old.due_at === null || old.due_at > this.now().toISOString())) return old.due_at
    const streak = ok ? (old?.streak ?? 0) + 1 : 0
    const days = streak < REVIEW_DAYS.length ? REVIEW_DAYS[streak] : null
    const due = days === null ? null : new Date(this.now().getTime() + days * 86400000).toISOString()
    this.db.prepare('INSERT INTO cards VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET streak = excluded.streak, due_at = excluded.due_at, seen_at = excluded.seen_at').run(id, streak, due, this.now().toISOString())
    return due
  }

  ownLines(): OwnLine[] {
    return this.db.prepare('SELECT id, opening, side, name, pgn FROM own_lines ORDER BY rowid').all().map((r) => ({ ...r })) as unknown as OwnLine[]
  }
  addLine(l: OwnLine): void {
    this.db.prepare('INSERT INTO own_lines VALUES (?, ?, ?, ?, ?)').run(l.id, l.opening, l.side, l.name, l.pgn)
  }
  deleteLine(id: string): void {
    this.db.prepare('DELETE FROM own_lines WHERE id = ?').run(id)
    this.db.prepare('DELETE FROM cards WHERE id = ?').run(cardId.own(id))
  }

  repertoire(): RepMove[] {
    return (this.db.prepare('SELECT side, key, next AS "to", uci, san, note, hard, ord FROM repertoire ORDER BY rowid').all() as unknown as Array<Omit<RepMove, 'hard'> & { hard: number }>).map((r) => ({ ...r, hard: !!r.hard }))
  }
  /** How often each position of the repertoire was asked and missed, and how surprises went. */
  repertoireResults(): { ref: string; asked: number; missed: number }[] {
    return (this.db.prepare("SELECT ref, COUNT(*) asked, SUM(1 - ok) missed FROM attempts WHERE kind = 'opening' AND (ref LIKE 'opening:rep:%' OR ref LIKE 'opening:odd:%') GROUP BY ref").all() as { ref: string; asked: number; missed: number }[]).map((r) => ({ ...r }))
  }
  private putMoves(moves: RepMove[]): void {
    const s = this.db.prepare(`INSERT INTO repertoire (side, key, uci, san, next, note, hard, ord) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(side, key, uci) DO UPDATE SET note = excluded.note, hard = excluded.hard, ord = excluded.ord`)
    for (const m of moves) s.run(m.side, m.key, m.uci, m.san, m.to, m.note, m.hard ? 1 : 0, m.ord)
  }
  /** Saves and deletes moves, or changes nothing if what is left would not make sense. */
  changeRepertoire({ put, drop }: RepChange): RepMove[] {
    this.together(() => {
      const s = this.db.prepare('DELETE FROM repertoire WHERE side = ? AND key = ? AND uci = ?')
      const known = new Set(this.repertoire().map(refOf))
      for (const m of drop) { s.run(m.side, m.key, m.uci); known.delete(refOf(m)) }
      this.putMoves(put)
      const problem = repertoireProblem(put.filter((m) => !known.has(refOf(m))), this.repertoire())
      if (problem) throw new Error(problem)
    })
    return this.repertoire()
  }

  bestScores(): Record<string, number> {
    return Object.fromEntries((this.db.prepare('SELECT mode, best FROM scores').all() as { mode: string; best: number }[]).map((r) => [r.mode, r.best]))
  }
  saveScore(mode: string, score: number): { best: number; record: boolean } {
    const old = this.bestScores()[mode] ?? 0
    if (score > old) this.db.prepare('INSERT INTO scores VALUES (?, ?) ON CONFLICT(mode) DO UPDATE SET best = excluded.best').run(mode, score)
    return { best: Math.max(old, score), record: score > old }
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

  /** Everything but API keys. */
  dump(): BackupData {
    const all = (sql: string) => this.db.prepare(sql).all() as never[]
    return {
      settings: this.settings() as Record<string, string>, bots: this.customBots(), games: this.games(),
      lessons: all('SELECT lesson_id, step, done FROM lesson_progress'), puzzles: all('SELECT puzzle_id, solved, streak, due_at, seen_at FROM puzzle_state'),
      lines: this.ownLines(),
      repertoire: this.repertoire(),
      sites: this.accounts(),
      attempts: all('SELECT at, kind, ref, themes, ok, rating, mine FROM attempts ORDER BY id'), cards: all('SELECT id, streak, due_at, seen_at FROM cards'), scores: all('SELECT mode, best FROM scores')
    }
  }
  /** Writes many things at once, which is much faster, and all of them or none. */
  together(work: () => void): void {
    this.db.exec('BEGIN IMMEDIATE')
    try { work(); this.db.exec('COMMIT') } catch (e) { this.db.exec('ROLLBACK'); throw e }
  }
  /** Replaces everything but API keys, or changes nothing if something goes wrong. */
  load(d: BackupData): void {
    this.together(() => {
      for (const t of ['settings', 'custom_bots', 'games', 'lesson_progress', 'puzzle_state', 'attempts', 'cards', 'scores', 'own_lines', 'repertoire', 'sites']) this.db.exec(`DELETE FROM ${t}`)
      const put = (sql: string, rows: Array<Array<string | number | null>>) => { const s = this.db.prepare(sql); for (const r of rows) s.run(...r) }
      put('INSERT INTO settings VALUES (?, ?)', Object.entries(d.settings))
      for (const b of d.bots) this.saveBot(b)
      for (const g of d.games) this.saveGame(g)
      for (const l of d.lines) this.addLine(l)
      this.putMoves(d.repertoire ?? movesOfLines(d.lines))
      for (const a of d.sites) this.saveAccount(a)
      put('INSERT INTO lesson_progress VALUES (?, ?, ?)', d.lessons.map((l) => [l.lesson_id, l.step, l.done]))
      put('INSERT INTO puzzle_state VALUES (?, ?, ?, ?, ?)', d.puzzles.map((p) => [p.puzzle_id, p.solved, p.streak, p.due_at, p.seen_at]))
      put('INSERT INTO attempts (at, kind, ref, themes, ok, rating, mine) VALUES (?, ?, ?, ?, ?, ?, ?)', d.attempts.map((a) => [a.at, a.kind, a.ref, a.themes, a.ok, a.rating, a.mine]))
      put('INSERT INTO cards VALUES (?, ?, ?, ?)', d.cards.map((c) => [c.id, c.streak, c.due_at, c.seen_at]))
      put('INSERT INTO scores VALUES (?, ?)', d.scores.map((s) => [s.mode, s.best]))
    })
  }

  close(): void {
    this.db.close()
  }
}
