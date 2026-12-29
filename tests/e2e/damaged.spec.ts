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
