// Opens a database from every earlier version of ChessLab, and one that stopped in the middle.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { MIGRATIONS, Store } from '../src/main/store'
import { readBackup, writeBackup } from '../src/main/backup'

const at = '2026-12-01T10:00:00.000Z'
const game = { id: 'g', createdAt: at, updatedAt: '', botId: 'pip', botName: 'Pip', botRating: 250, playerColor: 'w', startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', moves: ['e2e4'], result: '1-0', ending: 'x', clock: null, timeLeft: null, assisted: false, evals: null }
/** What people had saved, by the version that first had a place for it. */
const DATA: [since: number, sql: string][] = [
  [1, `INSERT INTO settings VALUES ('theme', 'light'); INSERT INTO custom_bots VALUES ('custom-1', '${JSON.stringify({ id: 'custom-1', kind: 'uci', name: 'E', badge: 'E', blurb: '', command: 'e.exe', args: [], moveTimeMs: 100, options: {} })}');
    INSERT INTO games VALUES ('g', '${at}', '${JSON.stringify(game)}'); INSERT INTO lesson_progress VALUES ('l', 2, 1);
    INSERT INTO puzzle_state (puzzle_id, solved, streak, due_at, seen_at) VALUES ('p', 1, 2, '${at}', '${at}');`],
  [2, `INSERT INTO api_keys VALUES ('https://a.example', x'01');`],
  [3, `INSERT INTO attempts (at, kind, ref, themes, ok, rating, mine) VALUES ('${at}', 'puzzle', 'p', '["fork"]', 1, 600, 500); INSERT INTO cards (id, streak, due_at, seen_at) VALUES ('opening:own:x1', 1, '${at}', '${at}'); INSERT INTO scores VALUES ('puzzles-180', 7);`],
  [4, `INSERT INTO own_lines VALUES ('x1', 'Mine', 'white', 'Main line', 'e4 {Go} c5 Nf3'); INSERT INTO own_lines VALUES ('bad', 'Mine', 'white', 'Broken', 'e4 e4');`],
  [5, `INSERT INTO sites VALUES ('lichess', '${JSON.stringify({ site: 'lichess', username: 'QuietKnight', from: 1, through: 2, checkedAt: at, ratings: [], history: [] })}');`]
]
let dir = '', file = ''
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'chesslab-upgrade-')); file = join(dir, 'c.sqlite') })
afterEach(() => rmSync(dir, { recursive: true, force: true }))
function old(version: number): void {
  const db = new DatabaseSync(file)
  MIGRATIONS.slice(0, version).forEach((sql) => db.exec(sql))
  for (const [since, sql] of DATA) if (version >= since) db.exec(sql)
  db.exec(`PRAGMA user_version = ${version}`)
  db.close()
}

describe('a database from an earlier version', () => {
  it.each(MIGRATIONS.map((_, i) => i + 1))('version %i keeps everything', (version) => {
    old(version)
    const s = new Store(file, () => new Date(at))
    const d = s.dump()
    expect(d.settings).toEqual({ theme: 'light' })
    expect(d.bots).toHaveLength(1)
    expect(d.games).toEqual([game])
    expect(d.lessons).toEqual([{ lesson_id: 'l', step: 2, done: 1 }])
    expect(d.puzzles[0]).toMatchObject({ puzzle_id: 'p', solved: 1, streak: 2, due_at: at })
    expect(!!s.key('https://a.example')).toBe(version >= 2)
    expect(d.attempts).toHaveLength(version >= 3 ? 1 : 0)
    expect([...s.cards().keys()]).toEqual(version >= 3 ? ['opening:own:x1'] : [])
    expect(s.bestScores()).toEqual(version >= 3 ? { 'puzzles-180': 7 } : {})
    expect([d.lines.length, d.damaged.map((x) => x.table)]).toEqual(version >= 4 ? [1, ['own_lines']] : [0, []])
    expect(d.sites).toHaveLength(version >= 5 ? 1 : 0)
    // The good line becomes the repertoire once. A broken one does not stop ChessLab from starting.
    if (version < 7) expect(s.repertoire().map((m) => m.san)).toEqual(version >= 4 ? ['e4', 'c5', 'Nf3'] : [])
    s.close()
    const again = new Store(file)
    expect(again.dump()).toEqual(d)
    again.close()
    // And what was upgraded can be backed up and brought back.
    const fresh = new Store(':memory:'), kept = { ...d, lines: d.lines.filter((l) => l.id !== 'bad') }
    fresh.load(readBackup(writeBackup(kept, new Date(at)), () => true).data)
    expect(fresh.dump()).toEqual(kept)
    fresh.close()
  })
  it('stays as it was when an upgrade fails, and upgrades the next time', () => {
    old(6)
    const db = new DatabaseSync(file)
    db.exec('CREATE TABLE repertoire (x)')
    db.close()
    expect(() => new Store(file)).toThrow()
    const fix = new DatabaseSync(file)
    expect(fix.prepare('PRAGMA user_version').get()).toEqual({ user_version: 6 })
    fix.exec('DROP TABLE repertoire')
    fix.close()
    const s = new Store(file)
    expect(s.repertoire()).toHaveLength(3)
    s.close()
  })
  it('refuses data from a newer version, and leaves it alone', () => {
    old(MIGRATIONS.length)
    const db = new DatabaseSync(file)
    db.exec('PRAGMA user_version = 999')
    db.close()
    expect(() => new Store(file)).toThrow(/newer version/)
  })
})
