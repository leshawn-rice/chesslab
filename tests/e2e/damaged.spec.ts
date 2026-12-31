import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, test } from '@playwright/test'
import { launchApp } from './launch'

test('damaged data is put aside when the person says so, and ChessLab starts', async () => {
  test.skip(!!process.env.CHESSLAB_EXE, 'A finished ChessLab shows a system dialog here, which tests cannot press.')
  const profile = mkdtempSync(join(tmpdir(), 'chesslab-damaged-')), file = join(profile, 'chesslab.sqlite'), junk = 'Not a database. '.repeat(500)
  writeFileSync(file, junk)
  const env = { ...process.env, CHESSLAB_USER_DATA: profile, CHESSLAB_ANSWER: 'Start with empty data' } as Record<string, string>
  delete env.ELECTRON_RUN_AS_NODE
  const app = await launchApp(env)
  try {
    const page = await app.firstWindow()
    await expect(page.getByRole('navigation')).toBeVisible()
    expect(await page.evaluate(() => (window as any).chesslab.invoke('games:list'))).toEqual([])
    const aside = readdirSync(profile).filter((f) => f.startsWith('chesslab-damaged-'))
    expect(aside).toHaveLength(1)
    expect(readFileSync(join(profile, aside[0]), 'utf8')).toBe(junk)
  } finally {
    await app.close()
    rmSync(profile, { recursive: true, force: true })
  }
})

test('a game that cannot be read is mentioned, and the others are still there', async () => {
  const profile = mkdtempSync(join(tmpdir(), 'chesslab-damaged-'))
  const env = { ...process.env, CHESSLAB_USER_DATA: profile } as Record<string, string>
  delete env.ELECTRON_RUN_AS_NODE
  const at = new Date().toISOString()
  const game = { id: 'whole', createdAt: at, updatedAt: at, botId: 'pip', botName: 'Pip', botRating: 400, clock: null, timeLeft: null, assisted: false, playerColor: 'w', startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', moves: ['e2e4', 'e7e5'], result: '0-1', ending: 'Resignation', evals: null }
  let app = await launchApp(env)
  try {
    let page = await app.firstWindow()
    await expect(page.getByRole('navigation')).toBeVisible()
    await page.evaluate((g) => (window as any).chesslab.invoke('games:save', g), game)
    await app.close()
    const db = new DatabaseSync(join(profile, 'chesslab.sqlite'))
    db.prepare('INSERT INTO games VALUES (?, ?, ?)').run('broken', at, '{"id":"broken","moves":["e2')
    db.close()
    app = await launchApp(env)
    page = await app.firstWindow()
    await page.getByRole('navigation').getByRole('link', { name: 'My games', exact: true }).click()
    await expect(page.getByRole('status').filter({ hasText: 'One game could not be read' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Review' })).toHaveCount(1)
    if (process.env.CHESSLAB_SHOTS) await page.screenshot({ path: join(process.env.CHESSLAB_SHOTS, 'games-unreadable.png') })
  } finally {
    await app.close().catch(() => {})
    rmSync(profile, { recursive: true, force: true })
  }
})

test('damaged entries of other kinds are mentioned, and a backup still works', async () => {
  const profile = mkdtempSync(join(tmpdir(), 'chesslab-damaged-')), backup = join(profile, 'my-backup.json')
  const env = { ...process.env, CHESSLAB_USER_DATA: profile } as Record<string, string>
  delete env.ELECTRON_RUN_AS_NODE
  let app = await launchApp(env)
  try {
    await expect((await app.firstWindow()).getByRole('navigation')).toBeVisible()
    await app.close()
    const db = new DatabaseSync(join(profile, 'chesslab.sqlite'))
    db.exec(`INSERT INTO custom_bots VALUES ('custom-1', '{"id'); INSERT INTO sites VALUES ('lichess', '{}'); INSERT INTO rivals VALUES ('rival:a', x'00ff'); INSERT INTO reports VALUES ('r', 'x'); INSERT INTO scores VALUES ('rush', 'x')`)
    db.close()
    app = await launchApp(env)
    const page = await app.firstWindow()
    await expect(page.getByRole('navigation')).toBeVisible()
    for (const [route, words] of [['/bots', 'One of your bots'], ['/games/import', 'One linked account'], ['/double/new', 'One copied player'], ['/settings/coach', 'One report']]) {
      await page.evaluate((to) => { location.hash = to }, route)
      await expect(page.getByRole('status').filter({ hasText: `${words} could not be read` })).toBeVisible()
      if (process.env.CHESSLAB_SHOTS) await page.screenshot({ path: join(process.env.CHESSLAB_SHOTS, `unreadable${route.replaceAll('/', '-')}.png`) })
    }
    await app.evaluate(({ dialog }, f) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: f })
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] })
    }, backup)
    const damaged = () => page.evaluate(() => (window as any).chesslab.invoke('data:unreadable'))
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    await page.evaluate(() => { location.hash = '/settings/data' })
    await button('Save a backup').click()
    await expect(page.getByText('Saved my-backup.json.')).toBeVisible()
    await button('Choose a file').click()
    await button('Replace everything').click()
    // A bot is never taken from a file in this way, because it could name a program.
    await expect(page.getByText('Add a damaged bot again under My bots', { exact: false })).toBeVisible()
    expect(await damaged()).toEqual({ games: 0, custom_bots: 0, sites: 1, rivals: 1, reports: 1 })
    await button('Undo the restore').click()
    await expect(page.getByText('Everything is back to how it was.')).toBeVisible()
    expect(await damaged()).toEqual({ games: 0, custom_bots: 1, sites: 1, rivals: 1, reports: 1 })
  } finally {
    await app.close().catch(() => {})
    rmSync(profile, { recursive: true, force: true })
  }
})
