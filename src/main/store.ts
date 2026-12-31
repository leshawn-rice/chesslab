// Personal data (games, progress, bots, settings) in one SQLite file, through Node's
// built-in node:sqlite, so there is no native module to rebuild. Courses and puzzles
// are content files; rows here refer to them by id.
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { EXAMPLE_NAME } from '@shared/example-notebook'
import type { GameRecord, Progress, Puzzle, Settings } from '@shared/api'
import { MOST_REPORTS, type CoachReport } from '@shared/reports'
import type { CustomBot } from '@shared/bots'
import type { Rival } from '@shared/double'
import type { Attempt, GameFindings } from '@shared/insights'
import { cardId, lineProblem, type OwnLine } from '@shared/practice'
import { movesOfLines, reachable, refOf, repertoireProblem, type RepChange, type RepMove } from '@shared/repertoire'
import { namesOf, withSide, type Names } from '@shared/imports'
import type { Site, SiteAccount } from '@shared/sites'
import { RECORDS, ROWS, TABLES, type BackupData, type Cell, type RecordTable, type Table } from './backup'
import { fromStreak, gradeOf, schedule, memoryOf, type Answer, type Card, type Memory } from '@shared/scheduler'
import { fits, STEP, type Collection, type CollectionChange, type PuzzleChoice } from '@shared/puzzles'
import { MARKER, ownPosition, type OwnPosition } from '@shared/exercise'
import { MOST_CHAPTERS, type Chapter, type Draft, type Notebook, type NotebookChange, type NotebookHead } from '@shared/notebook'
import { START_RATING, updateRating } from '@shared/rating'

/** Never edit a shipped migration; append a new one. */
export const MIGRATIONS = [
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
  // Encrypted by the system for this user before they get here.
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
  // Reviews that adapt. Cards from before keep a null stability until their next answer. Answers now say how they were given.
  ['puzzle_state', 'cards'].map((t) => `ALTER TABLE ${t} ADD COLUMN stability REAL; ALTER TABLE ${t} ADD COLUMN difficulty REAL; ALTER TABLE ${t} ADD COLUMN reps INTEGER; ALTER TABLE ${t} ADD COLUMN lapses INTEGER;`).join(' ') +
    ['ms INTEGER', 'hints INTEGER', 'idea INTEGER', 'tries INTEGER', 'shown INTEGER', 'gap REAL'].map((c) => ` ALTER TABLE attempts ADD COLUMN ${c};`).join(''),
  // Moves of the person's repertoire. Each belongs to the position it is played from.
  `CREATE TABLE repertoire (side TEXT NOT NULL, key TEXT NOT NULL, uci TEXT NOT NULL, san TEXT NOT NULL, next TEXT NOT NULL, note TEXT NOT NULL, hard INTEGER NOT NULL, ord INTEGER NOT NULL, PRIMARY KEY (side, key, uci));`,
  // What was found in reviewed games. It can always be worked out again, so backups leave it out.
  'CREATE TABLE findings (game_id TEXT PRIMARY KEY, stamp TEXT NOT NULL, found TEXT NOT NULL);',
  // Kept free for another branch. Put its migration here when the two meet.
  'SELECT 1;',
  // Collections of puzzles the person made.
  `CREATE TABLE collections (id TEXT PRIMARY KEY, name TEXT NOT NULL, created_at TEXT NOT NULL);
  CREATE TABLE collection_puzzles (collection_id TEXT NOT NULL, puzzle_id TEXT NOT NULL, added_at TEXT NOT NULL, PRIMARY KEY (collection_id, puzzle_id));`,
  // Study notebooks. Each chapter is one PGN.
  `CREATE TABLE notebooks (id TEXT PRIMARY KEY, name TEXT NOT NULL, changed_at TEXT NOT NULL);
  CREATE TABLE chapters (id TEXT PRIMARY KEY, notebook_id TEXT NOT NULL, ord INTEGER NOT NULL, title TEXT NOT NULL, pgn TEXT NOT NULL, flipped INTEGER NOT NULL, link TEXT NOT NULL);
  CREATE INDEX idx_chapters_notebook ON chapters(notebook_id, ord);`,
  // When the person first went through the review of a game, which is more than Stockfish having looked at it.
  'CREATE TABLE reviews (game_id TEXT PRIMARY KEY, at TEXT NOT NULL);',
  // Other players to play against. Their games stay apart from the person's own.
  'CREATE TABLE rivals (id TEXT PRIMARY KEY, record TEXT NOT NULL);',
  // What the coach said that the person reported as wrong.
  'CREATE TABLE reports (id TEXT PRIMARY KEY, record TEXT NOT NULL);',
  // For people who turned sharing on: games that wait, with the text that is sent, and games that are not to be sent (again). Not in backups.
  'CREATE TABLE shared (game_id TEXT PRIMARY KEY, state TEXT NOT NULL, at TEXT NOT NULL, text TEXT NOT NULL);'
]
/** The migration that added the repertoire. */
const REPERTOIRE = 7
interface CardRow { streak: number; due_at: string | null; seen_at: string; stability: number | null; difficulty: number | null; reps: number | null; lapses: number | null }
const CARD = 'streak, due_at, seen_at, stability, difficulty, reps, lapses'
const toCard = (r: CardRow): Card => {
  const old = fromStreak(r.streak, r.due_at, r.seen_at)
  return r.stability === null ? old : { ...old, stability: r.stability, difficulty: r.difficulty ?? old.difficulty, reps: r.reps ?? old.reps, lapses: r.lapses ?? 0 }
}
const cardValues = (c: Card) => [c.streak, c.due, c.seen, c.stability, c.difficulty, c.reps, c.lapses]
const KEEP_CARD = CARD.split(', ').map((c) => `${c} = excluded.${c}`).join(', ')
const ANSWER = 'at, kind, ref, themes, ok, rating, mine, ms, hints, idea, tries, shown, gap'
/** A time or a count from the window, or null when it is out of range. Very long times mean that the person left the board. */
const sane = (n: number | undefined, most: number) => (typeof n === 'number' && n >= 0 && n <= most ? Math.round(n) : null)
const LONGEST_THINK = 1800000

const parsed = <T>(json: string): T | null => { try { return JSON.parse(json) as T } catch { return null } }
interface RecordRow { id: string; record: string }
interface GameRow extends RecordRow { created_at: string }
/** The columns with the id and the record. The id is also in the record, under the name given last. */
const COLUMNS = { games: ['id', 'record', 'id'], custom_bots: ['id', 'config', 'id'], sites: ['site', 'record', 'site'], rivals: ['id', 'record', 'id'], reports: ['id', 'record', 'id'] } as const
const cell = (v: unknown): Cell => (v === null || typeof v === 'string' || Number.isFinite(v) ? (v as Cell) : v instanceof Uint8Array ? { base64: Buffer.from(v).toString('base64') } : typeof v === 'bigint' ? { integer: String(v) } : String(v))
const uncell = (v: Cell) => (v === null || typeof v !== 'object' ? v : 'integer' in v ? BigInt.asIntN(64, BigInt(v.integer)) : Buffer.from(v.base64, 'base64'))
type Row = Record<string, unknown>
export interface SharedRow { id: string; state: 'waiting' | 'sent' | 'skipped'; at: string; /** Exactly what is sent about the game, while it waits. */ text: string }

/** Whether games are shared is decided on each computer, so it stays out of backups. */
const withoutSharing = ({ sharing: _s, ...rest }: Settings) => rest as Record<string, string>

export class Store {
  private readonly db: DatabaseSync

  constructor(path: string, private readonly now: () => Date = () => new Date()) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
    this.db = new DatabaseSync(path)
    // A file that cannot be used is let go again, so that it can be moved or replaced.
    try { this.upgrade() } catch (e) { this.db.close(); throw e }
  }

  private upgrade(): void {
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;')
    let v = (this.db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version
    if (v > MIGRATIONS.length) throw new Error('This data was saved by a newer version of ChessLab.')
    for (; v < MIGRATIONS.length; v++) this.together(() => {
      this.db.exec(MIGRATIONS[v])
      // Lines saved earlier become the start of the repertoire. They also stay in the opening trainer.
      if (v + 1 === REPERTOIRE) this.putMoves(movesOfLines(this.ownLines().filter((l) => !lineProblem(l))))
      this.db.exec(`PRAGMA user_version = ${v + 1}`)
    })
  }

  settings(): Settings {
    return Object.fromEntries((this.db.prepare('SELECT key, value FROM settings').all() as { key: string; value: string }[]).filter((r) => typeof r.value === 'string').map((r) => [r.key, r.value]))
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

  /** Records that passed the full check, with their length. The check takes longer than reading, so it is not repeated. */
  private readonly good = new Map<string, number>()
  /** The record in a row, or null when the row is damaged. */
  private recordIn<T>(table: RecordTable, row: RecordRow): T | null {
    const x = typeof row.record === 'string' ? parsed<Record<string, unknown>>(row.record) : null, key = `${table} ${row.id}`
    if (!x || x[COLUMNS[table][2]] !== row.id) return null
    if (this.good.get(key) !== row.record.length) {
      if (!RECORDS[table].safeParse(x).success) return null
      this.good.set(key, row.record.length)
    }
    return x as T
  }
  private rows(table: RecordTable): RecordRow[] {
    const [id, record] = COLUMNS[table]
    return this.db.prepare(`SELECT ${id} id, ${record} record FROM ${table} ORDER BY rowid`).all() as unknown as RecordRow[]
  }
  private records<T>(table: RecordTable): T[] {
    return this.rows(table).flatMap((r) => this.recordIn<T>(table, r) ?? [])
  }
  /** How many records of each kind are damaged. They stay in the file as they are. */
  unreadable(): Record<RecordTable, number> {
    const count = (t: RecordTable) => this.rows(t).filter((r) => !this.recordIn(t, r)).length
    return { games: count('games'), custom_bots: count('custom_bots'), sites: count('sites'), rivals: count('rivals'), reports: count('reports') }
  }

  customBots(): CustomBot[] {
    return this.records('custom_bots')
  }
  saveBot(bot: CustomBot): void {
    this.good.delete(`custom_bots ${bot.id}`)
    this.db.prepare('INSERT INTO custom_bots VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET config = excluded.config').run(bot.id, JSON.stringify(bot))
  }
  deleteBot(id: string): void {
    this.db.prepare('DELETE FROM custom_bots WHERE id = ?').run(id)
  }

  /** The newest first. */
  reports(): CoachReport[] {
    return this.records<CoachReport>('reports').reverse()
  }
  addReport(r: CoachReport): void {
    this.db.prepare('INSERT INTO reports VALUES (?, ?)').run(r.id, JSON.stringify(r))
    this.db.prepare('DELETE FROM reports WHERE rowid NOT IN (SELECT rowid FROM reports ORDER BY rowid DESC LIMIT ?)').run(MOST_REPORTS)
  }
  deleteReport(id: string): void {
    this.db.prepare('DELETE FROM reports WHERE id = ?').run(id)
  }
  shared(): SharedRow[] {
    return this.db.prepare('SELECT game_id id, state, at, text FROM shared ORDER BY rowid').all() as unknown as SharedRow[]
  }
  /** `at` is when the game was put on the list, sent or taken out. */
  markShared(id: string, state: SharedRow['state'], at: string, text = ''): void {
    this.db.prepare('INSERT INTO shared VALUES (?, ?, ?, ?) ON CONFLICT(game_id) DO UPDATE SET state = excluded.state, at = excluded.at, text = excluded.text').run(id, state, at, text)
  }
  unmarkShared(id: string): void {
    this.db.prepare('DELETE FROM shared WHERE game_id = ?').run(id)
  }
  dropWaiting(): void {
    this.db.exec("DELETE FROM shared WHERE state = 'waiting'")
  }
  rivals(): Rival[] {
    return this.records('rivals')
  }
  rival(id: string): Rival | undefined {
    const r = this.db.prepare('SELECT id, record FROM rivals WHERE id = ?').get(id) as unknown as RecordRow | undefined
    return (r && this.recordIn<Rival>('rivals', r)) ?? undefined
  }
  saveRival(r: Rival): void {
    this.good.delete(`rivals ${r.id}`)
    this.db.prepare('INSERT INTO rivals VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET record = excluded.record').run(r.id, JSON.stringify(r))
  }
  deleteRival(id: string): void {
    this.db.prepare('DELETE FROM rivals WHERE id = ?').run(id)
  }

  games(): GameRecord[] {
    return this.gameRows().flatMap((r) => this.recordIn<GameRecord>('games', r) ?? [])
  }
  private gameRows(): GameRow[] {
    return this.db.prepare('SELECT id, created_at, record FROM games ORDER BY created_at DESC').all() as unknown as GameRow[]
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
    return this.records<SiteAccount>('sites').sort((a, b) => (a.site < b.site ? -1 : 1))
  }
  saveAccount(a: SiteAccount): void {
    this.good.delete(`sites ${a.site}`)
    this.db.prepare('INSERT INTO sites VALUES (?, ?) ON CONFLICT(site) DO UPDATE SET record = excluded.record').run(a.site, JSON.stringify(a))
  }
  forgetAccount(site: Site): void {
    this.db.prepare('DELETE FROM sites WHERE site = ?').run(site)
  }
  game(id: string): GameRecord | undefined {
    const r = this.db.prepare('SELECT id, created_at, record FROM games WHERE id = ?').get(id) as unknown as GameRow | undefined
    return (r && this.recordIn<GameRecord>('games', r)) ?? undefined
  }
  saveGame(g: GameRecord): void {
    this.good.delete(`games ${g.id}`)
    this.db.prepare('INSERT INTO games VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET record = excluded.record').run(g.id, g.createdAt, JSON.stringify(g))
  }
  deleteGame(id: string): void {
    this.db.prepare('DELETE FROM games WHERE id = ?').run(id)
    this.db.prepare('DELETE FROM findings WHERE game_id = ?').run(id)
    this.db.prepare('DELETE FROM reviews WHERE game_id = ?').run(id)
  }
  /** The person went through the review of a game. Only the first time is kept. */
  addReview(id: string): void {
    this.db.prepare('INSERT INTO reviews SELECT id, ? FROM games WHERE id = ? ON CONFLICT(game_id) DO NOTHING').run(this.now().toISOString(), id)
  }
  reviews(): Set<string> {
    return new Set((this.db.prepare('SELECT game_id FROM reviews').all() as { game_id: string }[]).map((r) => r.game_id))
  }

  /** Findings saved for a game, with the stamp that says what they were made from. Damaged ones are left out and made again. */
  findings(): Map<string, { stamp: string; found: GameFindings }> {
    return new Map((this.db.prepare('SELECT game_id, stamp, found FROM findings').all() as { game_id: string; stamp: string; found: string }[]).flatMap((r) => { const found = parsed<GameFindings>(r.found); return found ? [[r.game_id, { stamp: r.stamp, found }] as const] : [] }))
  }
  saveFindings(list: { id: string; stamp: string; found: GameFindings }[]): void {
    if (!list.length) return
    // Only for games that are still there: one may have been deleted since it was studied.
    const s = this.db.prepare('INSERT INTO findings SELECT id, ?, ? FROM games WHERE id = ? ON CONFLICT(game_id) DO UPDATE SET stamp = excluded.stamp, found = excluded.found')
    this.together(() => { for (const f of list) s.run(f.stamp, JSON.stringify(f.found), f.id) })
  }

  saveLesson(p: { id: string; step: number; done: boolean }): void {
    this.db.prepare('INSERT INTO lesson_progress VALUES (?, ?, ?) ON CONFLICT(lesson_id) DO UPDATE SET step = excluded.step, done = MAX(done, excluded.done)').run(p.id, p.step, p.done ? 1 : 0)
  }

  puzzleRating(): number {
    const saved = Number(this.settings().puzzleRating ?? START_RATING)
    return saved > 0 && saved < 5000 ? saved : START_RATING
  }

  /** Missed puzzles that are ready for another try, longest waiting first. */
  notebooks(): NotebookHead[] {
    return this.db.prepare('SELECT id, name, changed_at changedAt, (SELECT COUNT(*) FROM chapters WHERE notebook_id = notebooks.id) chapters FROM notebooks ORDER BY changed_at DESC, id').all() as unknown as NotebookHead[]
  }
  notebook(id: string): Notebook | null {
    const n = this.db.prepare('SELECT id, name FROM notebooks WHERE id = ?').get(id) as { id: string; name: string } | undefined
    return n ? { ...n, chapters: this.db.prepare('SELECT id, title FROM chapters WHERE notebook_id = ? ORDER BY ord').all(id) as unknown as Notebook['chapters'] } : null
  }
  private chapterRows(where: string, id: string): Chapter[] {
    return (this.db.prepare(`SELECT id, notebook_id notebook, title, pgn, flipped, link FROM chapters WHERE ${where} = ? ORDER BY ord`).all(id) as unknown as Array<Omit<Chapter, 'flipped'> & { flipped: number }>).map((c) => ({ ...c, flipped: !!c.flipped }))
  }
  chapter(id: string): Chapter | null { return this.chapterRows('id', id)[0] ?? null }
  /** Whether any chapter outside the example has moves. */
  notebooksBegun(): boolean {
    const all = this.db.prepare('SELECT pgn FROM chapters JOIN notebooks ON notebooks.id = notebook_id WHERE notebooks.name <> ?').iterate(EXAMPLE_NAME) as Iterable<{ pgn: string }>
    // Notes can look like moves, and the headers come before the first empty line.
    for (const { pgn } of all) if (/\d\.\s*[a-hKQRBNO]/.test(pgn.slice(pgn.indexOf('\n\n')).replace(/\{[^}]*\}/g, ''))) return true
    return false
  }
  chapters(notebook: string): Chapter[] { return this.chapterRows('notebook_id', notebook) }
  /** Chapters that are exercises, the notebook changed last first. */
  exercises(): OwnPosition[] {
    const rows = this.db.prepare('SELECT c.id, c.title, c.pgn, n.name notebook, n.id notebookId FROM chapters c JOIN notebooks n ON n.id = c.notebook_id WHERE instr(c.pgn, ?) ORDER BY n.changed_at DESC, n.id, c.ord').all(MARKER) as unknown as Array<Parameters<typeof ownPosition>[0]>
    return rows.flatMap((c) => ownPosition(c) ?? [])
  }
  /** Adds chapters at the end of a notebook, all of them or none. */
  addChapters(notebook: string, drafts: Array<Draft & { id: string }>): void {
    this.together(() => {
      const { n, last } = this.db.prepare('SELECT COUNT(*) n, MAX(ord) last FROM chapters WHERE notebook_id = ?').get(notebook) as { n: number; last: number | null }
      if (!this.touch(notebook)) throw new Error('That playbook no longer exists.')
      if (n + drafts.length > MOST_CHAPTERS) throw new Error(`A playbook holds up to ${MOST_CHAPTERS} lines. Start another one for these.`)
      const put = this.db.prepare('INSERT INTO chapters VALUES (?, ?, ?, ?, ?, ?, ?)')
      drafts.forEach((d, i) => put.run(d.id, notebook, (last ?? -1) + 1 + i, d.title, d.pgn, d.flipped ? 1 : 0, d.link ?? ''))
    })
  }
  private touch(notebook: string): boolean { return this.db.prepare('UPDATE notebooks SET changed_at = ? WHERE id = ?').run(this.now().toISOString(), notebook).changes > 0 }
  changeNotebooks(c: NotebookChange): void {
    if (c.do === 'add') return this.addChapters(c.notebook, [{ ...c.draft, id: c.id }])
    this.together(() => {
      if (c.do === 'create') { this.db.prepare('INSERT INTO notebooks VALUES (?, ?, ?)').run(c.id, c.name, this.now().toISOString()); return }
      if (c.do === 'rename') { this.db.prepare('UPDATE notebooks SET name = ? WHERE id = ?').run(c.name, c.id); this.touch(c.id); return }
      if (c.do === 'delete') { this.db.prepare('DELETE FROM chapters WHERE notebook_id = ?').run(c.id); this.db.prepare('DELETE FROM notebooks WHERE id = ?').run(c.id); return }
      const at = this.db.prepare('SELECT notebook_id notebook, ord FROM chapters WHERE id = ?').get(c.id) as { notebook: string; ord: number } | undefined
      if (!at) throw new Error('That line no longer exists.')
      if (c.do !== 'save' || !c.sameDate) this.touch(at.notebook)
      if (c.do === 'remove') this.db.prepare('DELETE FROM chapters WHERE id = ?').run(c.id)
      else if (c.do === 'save') this.db.prepare('UPDATE chapters SET title = COALESCE(?, title), pgn = COALESCE(?, pgn), flipped = COALESCE(?, flipped) WHERE id = ?').run(c.title ?? null, c.pgn ?? null, c.flipped === undefined ? null : Number(c.flipped), c.id)
      else if (c.do === 'move') {
        const other = this.db.prepare(`SELECT id, ord FROM chapters WHERE notebook_id = ? AND ord ${c.by > 0 ? '>' : '<'} ? ORDER BY ord ${c.by > 0 ? 'ASC' : 'DESC'} LIMIT 1`).get(at.notebook, at.ord) as { id: string; ord: number } | undefined
        if (!other) return
        const set = this.db.prepare('UPDATE chapters SET ord = ? WHERE id = ?')
        set.run(other.ord, c.id); set.run(at.ord, other.id)
      }
    })
  }

  collections(): Collection[] {
    const inside = this.db.prepare('SELECT collection_id, puzzle_id FROM collection_puzzles ORDER BY added_at, puzzle_id').all() as { collection_id: string; puzzle_id: string }[]
    return (this.db.prepare('SELECT id, name FROM collections ORDER BY created_at, id').all() as { id: string; name: string }[]).map((c) => ({ ...c, puzzles: inside.filter((x) => x.collection_id === c.id).map((x) => x.puzzle_id) }))
  }
  changeCollections(c: CollectionChange): Collection[] {
    const now = this.now().toISOString()
    const put = (id: string, puzzle: string) => this.db.prepare('INSERT OR IGNORE INTO collection_puzzles VALUES (?, ?, ?)').run(id, puzzle, now)
    this.together(() => {
      if (c.do === 'create') {
        const name = c.name.trim()
        if (this.collections().some((x) => x.name.toLowerCase() === name.toLowerCase())) throw new Error('You already have a collection with that name.')
        this.db.prepare('INSERT INTO collections VALUES (?, ?, ?)').run(c.id, name, now)
        if (c.puzzle) put(c.id, c.puzzle)
      } else if (!this.collections().some((x) => x.id === c.id)) throw new Error('That collection no longer exists.')
      else if (c.do === 'delete') {
        this.db.prepare('DELETE FROM collection_puzzles WHERE collection_id = ?').run(c.id)
        this.db.prepare('DELETE FROM collections WHERE id = ?').run(c.id)
      } else if (c.do === 'add') put(c.id, c.puzzle)
      else this.db.prepare('DELETE FROM collection_puzzles WHERE collection_id = ? AND puzzle_id = ?').run(c.id, c.puzzle)
    })
    return this.collections()
  }
  seenPuzzles(): Set<string> {
    return new Set((this.db.prepare('SELECT puzzle_id FROM puzzle_state').all() as { puzzle_id: string }[]).map((r) => r.puzzle_id))
  }

  duePuzzles(all: Puzzle[]): Puzzle[] {
    const due = this.db.prepare('SELECT puzzle_id FROM puzzle_state WHERE due_at <= ? ORDER BY due_at').all(this.now().toISOString()) as { puzzle_id: string }[]
    return due.flatMap((d) => all.find((x) => x.id === d.puzzle_id) ?? [])
  }

  nextPuzzle(all: Puzzle[], want: PuzzleChoice & { review?: boolean; skip?: string }, random: () => number = Math.random): Puzzle | null {
    if (want.review) {
      return this.duePuzzles(all).find((p) => p.id !== want.skip) ?? null
    }
    const seen = new Set((this.db.prepare('SELECT puzzle_id FROM puzzle_state').all() as { puzzle_id: string }[]).map((r) => r.puzzle_id))
    if (want.collection) {
      // The person chose these, often knowing them already, so they rotate: the one seen longest ago comes first.
      const inside = new Set(this.collections().find((c) => c.id === want.collection)?.puzzles)
      const last = new Map((this.db.prepare('SELECT puzzle_id, seen_at FROM puzzle_state').all() as { puzzle_id: string; seen_at: string }[]).map((r) => [r.puzzle_id, r.seen_at]))
      const round = all.filter((p) => fits(p, want, inside)).sort((a, b) => (last.get(a.id) ?? '').localeCompare(last.get(b.id) ?? ''))
      return round.find((p) => p.id !== want.skip) ?? round[0] ?? null
    }
    const aim = this.puzzleRating() + (want.level === 'harder' ? STEP : want.level === 'easier' ? -STEP : 0)
    const off = (p: Puzzle) => Math.abs(p.rating - aim)
    const pool = all.filter((p) => !seen.has(p.id) && p.id !== want.skip && fits(p, want))
    // Sorting everything is slow in a big library, so look close by first.
    const close = [60, 200, 600].map((w) => pool.filter((p) => off(p) <= w)).find((l) => l.length >= 20) ?? pool
    const near = close.sort((a, b) => off(a) - off(b)).slice(0, 20)
    return near.length ? near[Math.floor(random() * near.length)] : null
  }

  /** Returns when the puzzle comes back, or null if it does not. A puzzle solved with a hint counts as missed, but does not cost rating. */
  recordPuzzle(p: Puzzle, solved: boolean, how: Omit<Answer, 'ok'> = {}): string | null {
    const old = this.db.prepare(`SELECT ${CARD} FROM puzzle_state WHERE puzzle_id = ?`).get(p.id) as unknown as CardRow | undefined
    const answer = { steps: Math.floor(p.moves.length / 2), ...how, ok: solved && !how.hints }
    this.addAttempt({ kind: old ? 'review' : 'puzzle', ref: p.id, themes: p.themes, ok: answer.ok, rating: p.rating, mine: this.puzzleRating() }, answer, old?.seen_at)
    // The rating moves on first tries only; seeing a puzzle again is practice.
    if (!old && !how.hints) this.setSetting('puzzleRating', String(updateRating(this.puzzleRating(), p.rating, solved ? 1 : 0, 32)))
    const card = schedule(old ? toCard(old) : null, gradeOf(answer), this.now())
    // A puzzle solved at the first meeting, or learned, does not come back.
    if (answer.ok && !old?.due_at) card.due = null
    this.db.prepare(
      `INSERT INTO puzzle_state (puzzle_id, solved, ${CARD}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(puzzle_id) DO UPDATE SET solved = MAX(solved, excluded.solved), ${KEEP_CARD}`
    ).run(p.id, answer.ok ? 1 : 0, ...cardValues(card))
    return card.due
  }

  /** `seen` is when the same thing was last answered. */
  addAttempt(a: Pick<Attempt, 'kind' | 'ref' | 'themes' | 'ok' | 'rating' | 'mine'>, how: Omit<Answer, 'ok'> = {}, seen?: string): void {
    const gap = seen ? Math.max(0, (this.now().getTime() - Date.parse(seen)) / 86400000) : null
    this.db.prepare(`INSERT INTO attempts (${ANSWER}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?)`)
      .run(this.now().toISOString(), a.kind, a.ref, JSON.stringify(a.themes), a.ok ? 1 : 0, a.rating, a.mine, sane(how.ms, LONGEST_THINK), sane(how.hints, 20), how.idea === undefined ? null : Number(how.idea), gap)
  }
  /** Adds what is only known at the end to the latest answer: wrong tries, all the time taken, and whether the solution was shown. */
  finishAttempt(ref: string, { tries, ms, shown }: { tries: number; ms: number; shown: boolean }): void {
    this.db.prepare('UPDATE attempts SET tries = ?, ms = COALESCE(?, ms), shown = ? WHERE id = (SELECT MAX(id) FROM attempts WHERE ref = ?) AND tries IS NULL').run(sane(tries, 1000), sane(ms, LONGEST_THINK), shown ? 1 : 0, ref)
  }
  hasAttempt(kind: Attempt['kind'], ref: string): boolean {
    return !!this.db.prepare('SELECT 1 FROM attempts WHERE kind = ? AND ref = ? LIMIT 1').get(kind, ref)
  }
  /** The latest answers, newest first. */
  attempts(limit = 600): Attempt[] {
    return (this.db.prepare('SELECT * FROM attempts ORDER BY id DESC LIMIT ?').all(limit) as { at: string; kind: Attempt['kind']; ref: string; themes: string; ok: number; rating: number | null; mine: number | null; ms: number | null; hints: number | null; idea: number | null; tries: number | null; shown: number | null; gap: number | null }[])
      .map((r) => ({ at: r.at, kind: r.kind, ref: r.ref, themes: parsed<string[]>(r.themes) ?? [], ok: !!r.ok, rating: r.rating, mine: r.mine, ms: r.ms, hints: r.hints, idea: r.idea === null ? null : !!r.idea, tries: r.tries, shown: r.shown === null ? null : !!r.shown, gap: r.gap }))
  }
  /** How well each puzzle, mistake and line is known, by its latest answer. Ones that were only met once and solved are left out. */
  memory(): Record<Memory, number> {
    const out = { missed: 0, recognized: 0, recalled: 0, retained: 0 }
    const latest = this.db.prepare(`SELECT ok, idea, hints, gap FROM attempts WHERE id IN (SELECT MAX(id) FROM attempts WHERE kind IN ('puzzle', 'review', 'mistake', 'opening') GROUP BY ref HAVING COUNT(*) > 1 OR MIN(ok) = 0)`).all() as { ok: number; idea: number | null; hints: number | null; gap: number | null }[]
    for (const a of latest) out[memoryOf({ ...a, ok: !!a.ok, idea: !!a.idea })]++
    return out
  }
  /** When each answer was given and in which training mode, newest first. */
  answers(): { at: string; kind: string }[] {
    return (this.db.prepare('SELECT at, kind FROM attempts ORDER BY id DESC LIMIT 20000').all() as { at: string; kind: string }[]).map((r) => ({ at: r.at, kind: r.kind }))
  }
  openingsLearned(): number {
    return Number((this.db.prepare("SELECT COUNT(*) n FROM cards WHERE id LIKE 'opening:%' AND id NOT LIKE 'opening:rep:%' AND id NOT LIKE 'opening:spot:%' AND streak > 0").get() as { n: number }).n)
  }

  /** Cards seen before. due is null once a card is learned for good. */
  cards(): Map<string, { due: string | null }> {
    return new Map((this.db.prepare('SELECT id, due_at FROM cards').all() as { id: string; due_at: string | null }[]).map((r) => [r.id, { due: r.due_at }]))
  }
  /** Returns when the card comes back, or null once it is learned. */
  recordCard(id: string, answer: Answer, learnedAfter?: number): string | null {
    const old = this.card(id)
    // Repeating a card early is allowed, but only a success after the break counts as remembered.
    if (answer.ok && !answer.hints && old && (old.due === null || old.due > this.now().toISOString())) return old.due
    const card = schedule(old, gradeOf(answer), this.now(), learnedAfter)
    this.db.prepare(`INSERT INTO cards (id, ${CARD}) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET ${KEEP_CARD}`).run(id, ...cardValues(card))
    return card.due
  }
  card(id: string): Card | null {
    const r = this.db.prepare(`SELECT ${CARD} FROM cards WHERE id = ?`).get(id) as unknown as CardRow | undefined
    return r ? toCard(r) : null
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

  /** Without damaged ones, so that the next score takes their place. */
  bestScores(): Record<string, number> {
    return Object.fromEntries((this.db.prepare('SELECT mode, best FROM scores WHERE best BETWEEN 0 AND 1e9').all() as { mode: string; best: number }[]).map((r) => [r.mode, r.best]))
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

  /** Rows that cannot go into a backup in the usual way, because they are damaged or belong to a damaged row. */
  private damagedRows(): { table: Table; at: number; row: Row }[] {
    const out: { table: Table; at: number; row: Row }[] = [], good = {} as Record<Table, Row[]>
    for (const table of TABLES) {
      const inside = (parent: Table, id: unknown) => good[parent].some((p) => p.id === id)
      const fits = (r: Row) => {
        if (Object.entries(r).some(([k, v]) => k !== 'at_row' && typeof v === 'bigint')) return false
        if (table in COLUMNS) { const t = table as RecordTable, [id, record] = COLUMNS[t]; return !!this.recordIn(t, { id: r[id], record: r[record] } as RecordRow) }
        return ROWS[table as keyof typeof ROWS].safeParse(r).success && (table !== 'collection_puzzles' || inside('collections', r.collection_id)) && (table !== 'chapters' || inside('notebooks', r.notebook_id))
      }
      // The id of an answer is only a row number, and a restore gives it a new one. A damaged number can be too large for JavaScript, and reading it the usual way would throw.
      const s = this.db.prepare(`SELECT rowid at_row, ${table === 'attempts' ? ANSWER : '*'} FROM ${table}`)
      s.setReadBigInts(true)
      const rows = (s.all() as Row[]).map((r) => { for (const k in r) if (typeof r[k] === 'bigint' && Number.isSafeInteger(Number(r[k]))) r[k] = Number(r[k]); return r })
      let ok = rows.filter(fits)
      if (table === 'repertoire') { const seen = reachable(ok.map((r) => ({ ...r, to: r.next })) as unknown as RepMove[]); ok = ok.filter((r) => seen.has(`${r.side} ${r.key}`)) }
      good[table] = ok
      const fine = new Set(ok)
      for (const r of rows) if (!fine.has(r)) { const { at_row, ...row } = r; out.push({ table, at: at_row as number, row }) }
    }
    return out
  }
  /** Everything but API keys. One damaged row would make the whole backup useless, so those go in apart from the others, as they are. */
  dump(): BackupData {
    const bad = this.damagedRows()
    if (!bad.length) return this.contents()
    // Taken out only while the rest is read.
    this.db.exec('BEGIN IMMEDIATE')
    try {
      for (const x of bad) this.db.prepare(`DELETE FROM ${x.table} WHERE rowid = ?`).run(x.at)
      return { ...this.contents(), damaged: bad.map(({ table, row }) => ({ table, cells: Object.fromEntries(Object.entries(row).map(([k, v]) => [k, cell(v)])) })) }
    } finally { this.db.exec('ROLLBACK') }
  }
  private contents(): BackupData {
    const all = (sql: string) => this.db.prepare(sql).all() as never[]
    return {
      settings: withoutSharing(this.settings()), bots: this.customBots(), games: this.games(), damaged: [],
      lessons: all('SELECT lesson_id, step, done FROM lesson_progress'), puzzles: all(`SELECT puzzle_id, solved, ${CARD} FROM puzzle_state`),
      lines: this.ownLines(),
      repertoire: this.repertoire(),
      collections: this.collections(),
      notebooks: this.notebooks().map(({ id, name, changedAt }) => ({ id, name, changedAt, chapters: this.chapters(id).map(({ notebook: _n, ...c }) => c) })),
      sites: this.accounts(),
      rivals: this.rivals(),
      reports: this.reports(),
      reviews: all('SELECT game_id, at FROM reviews'),
      attempts: all(`SELECT ${ANSWER} FROM attempts ORDER BY id`), cards: all(`SELECT id, ${CARD} FROM cards`), scores: all('SELECT mode, best FROM scores')
    }
  }
  /** Runs `work` in one transaction: all of it or none, and much faster than single writes. */
  together(work: () => void): void {
    this.db.exec('BEGIN IMMEDIATE')
    try { work(); this.db.exec('COMMIT') } catch (e) { this.db.exec('ROLLBACK'); throw e }
  }
  /** Replaces everything but API keys, or changes nothing if something goes wrong. */
  load(d: BackupData): void {
    this.good.clear()
    this.together(() => {
      for (const t of ['shared', 'reports', 'settings', 'custom_bots', 'games', 'lesson_progress', 'puzzle_state', 'attempts', 'cards', 'scores', 'own_lines', 'repertoire', 'sites', 'findings', 'collections', 'collection_puzzles', 'notebooks', 'chapters', 'reviews', 'rivals']) this.db.exec(`DELETE FROM ${t}`)
      const put = (sql: string, rows: Array<Array<string | number | null | Uint8Array>>) => { const s = this.db.prepare(sql); for (const r of rows) s.run(...r) }
      put('INSERT INTO settings VALUES (?, ?)', Object.entries(d.settings))
      for (const b of d.bots) this.saveBot(b)
      for (const g of d.games) this.saveGame(g)
      put('INSERT INTO reviews VALUES (?, ?)', d.reviews.map((r) => [r.game_id, r.at]))
      for (const l of d.lines) this.addLine(l)
      this.putMoves(d.repertoire ?? movesOfLines(d.lines))
      for (const r of d.rivals) this.saveRival(r)
      for (const r of [...d.reports].reverse()) this.addReport(r)
      for (const a of d.sites) this.saveAccount(a)
      // The times keep their order.
      const nth = (i: number) => new Date(i).toISOString()
      put('INSERT INTO collections VALUES (?, ?, ?)', d.collections.map((c, i) => [c.id, c.name, nth(i)]))
      put('INSERT INTO collection_puzzles VALUES (?, ?, ?)', d.collections.flatMap((c) => c.puzzles.map((p, i) => [c.id, p, nth(i)])))
      put('INSERT INTO notebooks VALUES (?, ?, ?)', d.notebooks.map((n) => [n.id, n.name, n.changedAt]))
      put('INSERT INTO chapters VALUES (?, ?, ?, ?, ?, ?, ?)', d.notebooks.flatMap((n) => n.chapters.map((c, i) => [c.id, n.id, i, c.title, c.pgn, Number(c.flipped), c.link])))
      put('INSERT INTO lesson_progress VALUES (?, ?, ?)', d.lessons.map((l) => [l.lesson_id, l.step, l.done]))
      const card = (c: CardRow) => [c.streak, c.due_at, c.seen_at, c.stability, c.difficulty, c.reps, c.lapses]
      put(`INSERT INTO puzzle_state (puzzle_id, solved, ${CARD}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, d.puzzles.map((p) => [p.puzzle_id, p.solved, ...card(p)]))
      put(`INSERT INTO attempts (${ANSWER}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, d.attempts.map((a) => [a.at, a.kind, a.ref, a.themes, a.ok, a.rating, a.mine, a.ms, a.hints, a.idea, a.tries, a.shown, a.gap]))
      put(`INSERT INTO cards (id, ${CARD}) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, d.cards.map((c) => [c.id, ...card(c)]))
      put('INSERT INTO scores VALUES (?, ?)', d.scores.map((s) => [s.mode, s.best]))
      this.putDamaged(d.damaged)
    })
  }

  /** Puts damaged rows back. One that can be read after all goes again: a made-up backup could bring in an engine that way without the checks for bots. */
  private putDamaged(rows: BackupData['damaged']): void {
    const added: { table: Table; at: number }[] = []
    for (const { table, cells } of rows) {
      const columns = (this.db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name).filter((c) => Object.hasOwn(cells, c) && !(table === 'attempts' && c === 'id'))
      if (!columns.length) continue
      const r = this.db.prepare(`INSERT OR IGNORE INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`).run(...columns.map((c) => uncell(cells[c])))
      if (r.changes) added.push({ table, at: Number(r.lastInsertRowid) })
    }
    if (!added.length) return
    const bad = new Set(this.damagedRows().map((x) => `${x.table} ${x.at}`))
    for (const x of added) if (!bad.has(`${x.table} ${x.at}`)) this.db.prepare(`DELETE FROM ${x.table} WHERE rowid = ?`).run(x.at)
  }

  close(): void {
    this.db.close()
  }
}
