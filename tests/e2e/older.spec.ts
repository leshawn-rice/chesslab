// Updating: an older version saves things in the usual place, a newer one is installed over it, and finds them again.
// The installer workflow runs this twice, with CHESSLAB_UPDATE=before and =after. It uses the real profile, so it never runs anywhere else.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, test, type Page } from '@playwright/test'
import { launchApp } from './launch'
import { boardFen, finished, go, invoke, playOne, someMoves, START, startGame } from './play'

const part = process.env.CHESSLAB_UPDATE
/** Keys belong to an address, so the made-up model has the same one before and after. */
const PORT = 47311, MODELS = `http://127.0.0.1:${PORT}/v1`, KEY = 'made-up-key'
const at = '2026-12-01T10:00:00.000Z'
const notes = () => join(process.env.RUNNER_TEMP!, 'before-the-update.json')

/** A cell to compare. Records are read, because the same one can be written with its fields in another order. */
const cell = (v: unknown): unknown => {
  if (v instanceof Uint8Array) return Buffer.from(v).toString('hex')
  if (typeof v === 'string' && /^[{[]/.test(v)) try { return JSON.parse(v) } catch { /* plain text */ }
  return v
}
type Rows = Record<string, Record<string, unknown>[]>
/** Every row of every table, straight from the file. */
function rowsOf(file: string): Rows {
  const db = new DatabaseSync(file)
  try {
    const tables = (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all() as { name: string }[]).map((t) => t.name)
    return Object.fromEntries(tables.map((t) => [t, db.prepare(`SELECT * FROM ${t}`).all().map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, cell(v)])))]))
  } finally { db.close() }
}

/** The folders in which the app keeps files next to its database. */
const FOLDERS = ['voice-lines', 'backups', 'tablebases', 'models']
const VOICE_VERSION = 'voice-lines/version.txt'
const RECORDING = /^voice-lines\/[0-9a-f]{40}\.pcm$/
/** Every file in those folders with its checksum. */
const filesOf = (folder: string): Record<string, string> => Object.fromEntries(FOLDERS.filter((d) => existsSync(join(folder, d))).flatMap((d) =>
  readdirSync(join(folder, d), { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => {
    const path = join(f.parentPath, f.name)
    return [path.slice(folder.length + 1).replaceAll('\\', '/'), createHash('sha256').update(readFileSync(path)).digest('hex')]
  })))
const say = (page: Page, text: string) => page.evaluate(async (t) => { await window.chesslab.invoke('voice:say', { text: t, voice: 'af_heart', speed: 1 }) }, text)
const recordings = (folder: string) => Object.keys(filesOf(folder)).filter((f) => RECORDING.test(f))

test('what an older version saved is still there after an update', async () => {
  test.skip(!process.env.CI || !process.env.RUNNER_TEMP || (part !== 'before' && part !== 'after'), 'only in the installer workflow')
  test.setTimeout(300000)
  const env = { ...process.env } as Record<string, string>
  delete env.ELECTRON_RUN_AS_NODE
  delete env.CHESSLAB_USER_DATA
  const sent: (string | undefined)[] = [], problems: string[] = []
  const server = createServer((req, res) => { sent.push(req.headers.authorization); res.setHeader('Content-Type', 'application/json'); res.end('{"data":[{"id":"tiny-model"}]}') })
  await new Promise<void>((r) => server.listen(PORT, '127.0.0.1', r))
  /** Opens the app, does something in it and closes it. Returns its version and the folder with its data. */
  const open = async (work: (page: Page) => Promise<void>) => {
    const app = await launchApp(env, { realProfile: true })
    try {
      const page = await app.firstWindow()
      page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()) })
      page.on('pageerror', (e) => problems.push(e.message))
      await expect(page.getByRole('navigation').or(page.getByRole('button', { name: 'Skip for now' })).first()).toBeVisible({ timeout: 30000 })
      await work(page)
      return await app.evaluate(({ app: a }) => ({ version: a.getVersion(), folder: a.getPath('userData') }))
    } finally { await app.close() }
  }
  /** The model gets the key only if the app can still decrypt it. */
  const keyWorks = async (page: Page) => { expect(await invoke(page, 'bots:localModels', MODELS)).toEqual(['tiny-model']); expect(sent.at(-1)).toBe(`Bearer ${KEY}`) }

  try {
    if (part === 'before') {
      let going = '', fen = ''
      const { version, folder } = await open(async (page) => {
        await page.getByRole('button', { name: 'Skip for now' }).click()
        await invoke(page, 'games:save', finished('old-game', someMoves(3, 24)))
        await invoke(page, 'engine:review', 'old-game')
        await invoke(page, 'games:reviewed', 'old-game')
        await invoke(page, 'settings:set', 'theme', 'light')
        await invoke(page, 'settings:set', 'playerName', 'Robin')
        await invoke(page, 'lesson:save', { id: 'some-lesson', step: 3, done: true })
        await invoke(page, 'practice:score', { mode: 'threats', score: 7 })
        await invoke(page, 'practice:record', { kind: 'mistake', ref: 'game:old-game:3', themes: ['fork'], ok: false })
        const puzzle = await invoke(page, 'puzzles:next', {})
        await invoke(page, 'puzzles:record', { id: puzzle.id, solved: false })
        await invoke(page, 'collections:change', { do: 'create', id: 'mine', name: 'Mine', puzzle: puzzle.id })
        await invoke(page, 'notebooks:change', { do: 'create', id: 'n', name: 'My notebook' })
        await invoke(page, 'notebooks:change', { do: 'add', notebook: 'n', id: 'c', draft: { title: 'A chapter', pgn: '1. e4 {Good} e5 *', flipped: false } })
        await invoke(page, 'bots:save', { id: 'custom-1', kind: 'llm', name: 'Tiny', badge: 'T', blurb: '', baseUrl: MODELS, model: 'tiny-model', temperature: 0.5 })
        await invoke(page, 'reports:add', { said: 'Your bishop took a pawn.', by: 'worded', facts: [], startFen: START, moves: ['e2e4'], note: 'It was a knight.' })
        await invoke(page, 'ai:setKey', { url: MODELS, key: KEY })
        await keyWorks(page)
        for (const line of ['That is a solid move.', 'The knight is pinned.']) await say(page, line)
        await page.reload()
        await startGame(page, 'Pip')
        expect(await playOne(page)).not.toBeNull()
        going = page.url().split('#')[1]
        fen = await boardFen(page)
      })
      // What would take a chess site or a file dialog goes into the file itself.
      const file = join(folder, 'chesslab.sqlite'), db = new DatabaseSync(file)
      const key = START.split(' ').slice(0, 4).join(' ')
      db.prepare('INSERT INTO own_lines VALUES (?, ?, ?, ?, ?)').run('x1', 'Mine', 'white', 'Main line', 'e4 {Go} c5 Nf3')
      db.prepare('INSERT INTO repertoire VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run('white', key, 'e2e4', 'e4', 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -', 'Go', 0, 0)
      db.prepare('INSERT INTO sites VALUES (?, ?)').run('lichess', JSON.stringify({ site: 'lichess', username: 'QuietKnight', from: 1, through: 2, checkedAt: at, ratings: [], history: [] }))
      db.prepare('INSERT INTO rivals VALUES (?, ?)').run('rival:a', JSON.stringify({ id: 'rival:a', name: 'A', site: 'pgn', at, games: [{ color: 'w', moves: ['e2e4'], result: '1-0', at, rating: null }] }))
      // Sharing stays off, and this one is marked as skipped, so nothing goes to the real server.
      db.prepare('INSERT INTO shared VALUES (?, ?, ?, ?)').run('old-game', 'skipped', at, '')
      db.close()
      const rows = rowsOf(file)
      // Findings are worked out again from the games, so they may be missing. Everything else has to have something to lose.
      expect(Object.keys(rows).filter((t) => !rows[t].length && t !== 'findings')).toEqual([])
      // A newer version may delete its own recordings, and nothing else.
      expect(recordings(folder).length).toBeGreaterThanOrEqual(2)
      for (const f of ['voice-lines/notes.txt', 'voice-lines/mine.pcm', ...FOLDERS.slice(1).map((d) => `${d}/keep.txt`)]) {
        mkdirSync(dirname(join(folder, f)), { recursive: true })
        writeFileSync(join(folder, f), `This is ${f}.`)
      }
      writeFileSync(notes(), JSON.stringify({ version, folder, rows, files: filesOf(folder), going, fen }))
    } else {
      const old = JSON.parse(readFileSync(notes(), 'utf8')) as { version: string; folder: string; rows: Rows; files: Record<string, string>; going: string; fen: string }
      const { version, folder } = await open(async (page) => { await expect(page.getByRole('navigation')).toBeVisible(); await page.waitForTimeout(3000) })
      expect(version).toBe(JSON.parse(readFileSync('package.json', 'utf8')).version)
      expect(version).not.toBe(old.version)
      expect(folder).toBe(old.folder)
      // Every row is still there, with everything it had. A newer version may add columns, rows and tables.
      const rows = rowsOf(join(folder, 'chesslab.sqlite'))
      for (const [table, before] of Object.entries(old.rows)) {
        if (table === 'findings') continue
        for (const row of before) expect(rows[table], table).toContainEqual(expect.objectContaining(row))
      }
      // Recordings go only when the voice has a new version (STORE_VERSION in voice.ts), and then all of them. Every other file is as it was.
      const files = filesOf(folder), newVoice = files[VOICE_VERSION] !== old.files[VOICE_VERSION]
      const made = Object.keys(old.files).filter((f) => RECORDING.test(f))
      if (newVoice) expect(made.filter((f) => f in files)).toEqual([])
      const kept = Object.entries(old.files).filter(([f]) => !newVoice || (!RECORDING.test(f) && f !== VOICE_VERSION))
      expect(files).toMatchObject(Object.fromEntries(kept))
      console.log(`${newVoice ? made.length : 0} old recordings were deleted, and ${kept.length} files were kept`)
      // And it can be used: nothing is unreadable, the key works, the game that was going on goes on, and the old review opens.
      await open(async (page) => {
        expect(Object.values(await invoke<Record<string, number>>(page, 'data:unreadable')).every((n) => n === 0)).toBe(true)
        expect((await invoke<Array<{ id: string }>>(page, 'bots:list')).map((b) => b.id)).toEqual(expect.arrayContaining(['custom-1', 'rival:a']))
        await keyWorks(page)
        await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
        await go(page, old.going)
        await expect.poll(() => boardFen(page)).toBe(old.fen)
        expect(await playOne(page)).not.toBeNull()
        await go(page, '/review/old-game')
        await expect(page.getByTestId('moves').getByRole('button')).toHaveCount(24)
        await go(page, '/notebooks/n/c')
        await expect(page.getByText('A chapter').first()).toBeVisible()
        await say(page, 'That is a solid move.')
        await expect.poll(() => recordings(folder).length).toBeGreaterThan(0)
      })
      // What the new version recorded stays when it starts again.
      const mine = recordings(folder)
      await open(async (page) => { await page.waitForTimeout(3000) })
      expect(recordings(folder)).toEqual(expect.arrayContaining(mine))
      console.log(`${old.version} was updated to ${version}`)
    }
    expect(problems).toEqual([])
  } finally { server.close() }
})
