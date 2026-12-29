// One damaged row, in any table, must not spoil a backup or take good data with it.
import { copyFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { START_FEN } from '@shared/position'
import type { RepMove } from '@shared/repertoire'
import { cleared, isLocked, readBackup, saveBackup, TABLES, writeBackup, type BackupData } from '../src/main/backup'
import { Store } from '../src/main/store'

const at = '2026-12-01T10:00:00.000Z', now = new Date('2026-12-29T10:00:00Z')
const E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -', E4E5 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq -'
const moves: RepMove[] = [
  { side: 'white', key: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -', to: E4, uci: 'e2e4', san: 'e4', note: '', hard: false, ord: 0 },
  { side: 'white', key: E4, to: E4E5, uci: 'e7e5', san: 'e5', note: '', hard: false, ord: 0 },
  { side: 'white', key: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -', to: 'rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq -', uci: 'd2d4', san: 'd4', note: '', hard: true, ord: 1 }
]
const engine = (n: number) => ({ id: `custom-${n}`, kind: 'uci' as const, name: `Engine ${n}`, badge: 'E', blurb: '', command: 'engine.exe', args: [], moveTimeMs: 100, options: {} })
const schedule = { due_at: at, seen_at: at, stability: 2, difficulty: 5, reps: 1, lapses: 0 }
/** Two of everything, so that one can be damaged and the other has to survive. */
const full = (): BackupData => ({
  settings: { theme: 'dark', board: 'green' }, bots: [engine(1), engine(2)], damaged: [],
  games: ['g1', 'g2'].map((id, i) => ({ id, createdAt: `2026-12-0${2 - i}T10:00:00.000Z`, updatedAt: at, botId: 'pip', botName: 'Pip', botRating: 250, playerColor: 'w' as const, startFen: START_FEN, moves: ['e2e4'], result: '1-0' as const, ending: 'Resignation', clock: null, timeLeft: null, assisted: false, evals: null })),
  lessons: ['l1', 'l2'].map((lesson_id) => ({ lesson_id, step: 2, done: 1 })), puzzles: ['p1', 'p2'].map((puzzle_id) => ({ puzzle_id, solved: 1, streak: 2, ...schedule })),
  cards: ['c1', 'c2'].map((id) => ({ id, streak: 1, ...schedule })), scores: [{ mode: 'rush', best: 5 }, { mode: 'rush5', best: 7 }],
  attempts: ['p1', 'p2'].map((ref) => ({ at, kind: 'puzzle' as const, ref, themes: '["fork"]', ok: 1, rating: 600, mine: 500, ms: 10, hints: 0, idea: 1, tries: 0, shown: 0, gap: 1.5 })),
  lines: ['x1', 'x2'].map((id) => ({ id, opening: 'Mine', side: 'white' as const, name: id, pgn: 'e4 c5 Nf3' })), repertoire: moves,
  collections: [{ id: 'a', name: 'A', puzzles: ['p1', 'p2'] }, { id: 'b', name: 'B', puzzles: ['p1'] }],
  notebooks: ['n1', 'n2'].map((id) => ({ id, name: id, changedAt: at, chapters: ['1', '2'].map((c) => ({ id: `${id}-${c}`, title: 'T', pgn: '1. e4', flipped: false, link: '' })) })),
  reviews: ['g1', 'g2'].map((game_id) => ({ game_id, at })),
  sites: (['chesscom', 'lichess'] as const).map((site) => ({ site, username: 'QuietKnight', from: 1, through: 2, checkedAt: at, ratings: [], history: [] })),
  rivals: ['rival:a', 'rival:b'].map((id) => ({ id, name: id, site: 'pgn' as const, at, games: [{ color: 'w' as const, moves: ['e2e4'], result: '1-0' as const, at, rating: null }] })),
  reports: ['r1', 'r2'].map((id) => ({ id, at, said: 'x', by: 'worded' as const, facts: [], startFen: START_FEN, moves: ['e2e4'], note: '' }))
})
let dir: string, file: string
const open = <T>(work: (s: Store) => T, path = file): T => { const s = new Store(path, () => now); try { return work(s) } finally { s.close() } }
const sql = <T>(work: (d: DatabaseSync) => T): T => { const d = new DatabaseSync(file); try { return work(d) } finally { d.close() } }
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'chesslab-rows-')); file = join(dir, 'chesslab.sqlite'); open((s) => s.load(full())) })
afterEach(() => rmSync(dir, { recursive: true, force: true }))

/** Everything in the tables, apart from what a restore makes again: row numbers, times that only keep an order, the date of a game, which is also in its record, and a flag that is not 0 or 1. */
const rowsOf = (d: DatabaseSync, t: string) => { const s = d.prepare(`SELECT * FROM ${t}`); s.setReadBigInts(true); return (s.all() as Record<string, unknown>[]).map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === 'bigint' ? String(v) : v]))) }
const everything = () => sql((d) => TABLES.map((t) => [t, rowsOf(d, t).map((r) => JSON.stringify({ ...r, ...(t === 'attempts' ? { id: 0 } : {}), ...(t.startsWith('collection') ? { created_at: 0, added_at: 0 } : {}), ...(t === 'games' ? { created_at: 0 } : {}), ...(t === 'chapters' ? { ord: 0, flipped: 0 } : {}) })).sort()]))

describe('a damaged row', () => {
  it('is nowhere in good data', () => {
    const d = open((s) => s.dump())
    expect(d).toEqual(full())
    expect(open((s) => s.unreadable())).toEqual({ games: 0, custom_bots: 0, sites: 0, rivals: 0, reports: 0 })
  })
  const bad: SQLInputValue[] = ['\u0001\ufffdx{', '', new Uint8Array([255, 0, 1]), -1, 1.5, null, 9223372036854775807n]
  it.each(TABLES)('in %s leaves a backup that works, and comes back as it was', async (table) => {
    const columns = sql((d) => (d.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name)), whole = join(dir, 'whole.sqlite')
    copyFileSync(file, whole)
    let tried = 0
    for (const column of columns) for (const value of bad) {
      copyFileSync(whole, file)
      // Gives the test runner a chance to answer, or it reports a timeout.
      await new Promise((done) => setImmediate(done))
      try { sql((d) => d.prepare(`UPDATE ${table} SET ${column} = ? WHERE rowid = (SELECT MIN(rowid) FROM ${table})`).run(value)) } catch { continue }
      tried++
      const what = `${table}.${column} = ${String(value)}`, before = everything()
      const store = new Store(file, () => now)
      try {
        const dump = store.dump()
        expect(everything(), what).toEqual(before)
        const { data } = readBackup(writeBackup(dump, now))
        expect(Object.keys(data).filter((k) => k !== 'damaged').every((k) => Object.keys(data[k as keyof BackupData] as object).length > 0), what).toBe(true)
        // Undo and clearing use the data as it was read, not a file.
        store.load(dump)
        expect(everything(), what).toEqual(before)
        store.load(data)
        expect(() => [store.customBots(), store.accounts(), store.rivals(), store.reports(), store.ownGames(), store.settings()], what).not.toThrow()
      } finally { store.close() }
    }
    expect(tried).toBeGreaterThan(3)
  }, 60_000)
  it.each([['custom_bots', 'config'], ['sites', 'record'], ['rivals', 'record'], ['reports', 'record']] as const)('of JSON in %s with one wrong field is left out and counted', (table, column) => {
    const good = open((s) => s.dump())
    const record = JSON.parse(sql((d) => (d.prepare(`SELECT ${column} r FROM ${table} ORDER BY rowid`).get() as { r: string }).r))
    for (const key of Object.keys(record)) {
      open((s) => s.load(good))
      sql((d) => d.prepare(`UPDATE ${table} SET ${column} = ? WHERE rowid = (SELECT MIN(rowid) FROM ${table})`).run(JSON.stringify({ ...record, [key]: { a: 1 } })))
      open((s) => {
        expect(s.unreadable()[table], key).toBe(1)
        expect({ custom_bots: s.customBots(), sites: s.accounts(), rivals: s.rivals(), reports: s.reports() }[table], key).toHaveLength(1)
        expect(() => readBackup(writeBackup(s.dump(), now)), key).not.toThrow()
      })
    }
  })
  it('is replaced by the next score', () => {
    for (const value of ['x', 9223372036854775807n]) {
      sql((d) => d.prepare("UPDATE scores SET best = ? WHERE mode = 'rush'").run(value))
      open((s) => { expect(s.saveScore('rush', 3)).toEqual({ best: 3, record: true }); expect(s.bestScores()).toEqual({ rush: 3, rush5: 7 }) })
    }
  })
  it('stays with the bots when the progress is cleared', () => {
    sql((d) => d.exec("UPDATE custom_bots SET config = 'x' WHERE id = 'custom-1'; UPDATE sites SET record = 'x' WHERE site = 'lichess'"))
    open((s) => { s.load(cleared(s.dump(), 'progress', now)); expect(s.unreadable()).toMatchObject({ custom_bots: 1, sites: 0 }); expect(s.customBots()).toHaveLength(1) })
    open((s) => { s.load(cleared(s.dump(), 'everything', now)); expect(s.unreadable().custom_bots).toBe(0) })
  })
})

describe('a made-up backup', () => {
  const made = (damaged: unknown[]) => JSON.stringify({ app: 'ChessLab', format: 1, createdAt: at, data: { ...full(), damaged } })
  it('cannot bring in a bot or a setting as a damaged row', () => {
    const { data, leftOut } = readBackup(made([
      { table: 'custom_bots', cells: { id: 'custom-9', config: JSON.stringify(engine(9)) } }, { table: 'custom_bots', cells: { id: 'custom-8', config: 'x' } }, { table: 'settings', cells: { key: 'coachUrl', value: 'https://example.org' } }
    ]))
    expect([data.damaged, leftOut]).toEqual([[], 2])
  })
  it('cannot bring in a good row that way, even past the check of the file', () => {
    open((s) => {
      s.load({ ...full(), damaged: [
        { table: 'custom_bots', cells: { id: 'custom-9', config: JSON.stringify(engine(9)) } }, { table: 'settings', cells: { key: 'coachUrl', value: 'https://example.org' } },
        { table: 'reviews', cells: { game_id: 'g9', at } }, { table: 'rivals', cells: { id: 'rival:a', record: 'x' } }, { table: 'scores', cells: { mode: 'rush9', best: 'x', 'best) VALUES (1); --': 1 } }
      ] })
      expect(s.customBots().map((b) => b.id)).toEqual(['custom-1', 'custom-2'])
      expect([s.settings().coachUrl, s.reviews().has('g9'), s.rivals().length]).toEqual([undefined, false, 2])
      expect(s.dump().damaged).toEqual([{ table: 'scores', cells: { mode: 'rush9', best: 'x' } }])
    })
  })
  it('is refused with a table that is not there', () => {
    expect(() => readBackup(made([{ table: 'api_keys', cells: {} }]))).toThrow('damaged')
  })
})

describe('saving a backup', () => {
  const path = () => join(dir, 'b.json')
  it('reads it back, with a password too', async () => {
    await saveBackup(path(), full(), now)
    expect(readBackup(readFileSync(path(), 'utf8')).data).toEqual(full())
    await saveBackup(path(), full(), now, 'a long password')
    expect(isLocked(readFileSync(path(), 'utf8'))).toBe(true)
  })
  it('keeps the older file and says so when the new one could not be restored', async () => {
    writeFileSync(path(), 'older')
    await expect(saveBackup(path(), { ...full(), scores: [{ mode: 'rush', best: -1 }] }, now)).rejects.toThrow('could not be read back')
    expect(readFileSync(path(), 'utf8')).toBe('older')
    expect([existsSync(`${path()}.part`), readdirSync(dir).filter((f) => f.endsWith('.part'))]).toEqual([false, []])
  })
})
