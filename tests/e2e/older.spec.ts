// Updating: an older version saves things in the usual place, a newer one is installed over it, and finds them again.
// The installer workflow runs this twice, with CHESSLAB_UPDATE=before and =after. It uses the real profile, so it never runs anywhere else.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { launchApp } from './launch'
import { boardFen, finished, go, invoke, playOne, someMoves, startGame } from './play'

const part = process.env.CHESSLAB_UPDATE
const KEY_FOR = 'https://models.example/v1'
const notes = () => join(process.env.RUNNER_TEMP!, 'before-the-update.json')

test('what an older version saved is still there after an update', async () => {
  test.skip(!process.env.CI || !process.env.RUNNER_TEMP || (part !== 'before' && part !== 'after'), 'only in the installer workflow')
  test.setTimeout(180000)
  const env = { ...process.env } as Record<string, string>
  delete env.ELECTRON_RUN_AS_NODE
  delete env.CHESSLAB_USER_DATA
  const app = await launchApp(env), problems: string[] = []
  try {
    const page = await app.firstWindow()
    page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()) })
    page.on('pageerror', (e) => problems.push(e.message))
    const version = await app.evaluate(({ app: a }) => a.getVersion())
    const look = async () => ({
      settings: await invoke(page, 'settings:get'), games: await invoke<Array<{ id: string }>>(page, 'games:list'), progress: await invoke(page, 'progress:get'),
      best: (await invoke(page, 'practice:report')).best, keys: (await invoke(page, 'ai:status')).keyOrigins, folder: await app.evaluate(({ app: a }) => a.getPath('userData'))
    })
    if (part === 'before') {
      await page.getByRole('button', { name: 'Skip for now' }).click()
      const moves = someMoves(3, 24)
      await invoke(page, 'games:save', finished('old-game', moves))
      await invoke(page, 'engine:review', 'old-game')
      await invoke(page, 'settings:set', 'theme', 'light')
      await invoke(page, 'settings:set', 'playerName', 'Robin')
      await invoke(page, 'lesson:save', { id: 'some-lesson', step: 3, done: true })
      await invoke(page, 'practice:score', { mode: 'threats', score: 7 })
      await invoke(page, 'practice:record', { kind: 'mistake', ref: 'game:old-game:3', themes: ['fork'], ok: false })
      await invoke(page, 'ai:setKey', { url: KEY_FOR, key: 'made-up-key' })
      await page.reload()
      await startGame(page, 'Pip')
      expect(await playOne(page)).not.toBeNull()
      const now = await look()
      expect(now.keys).toEqual(['https://models.example'])
      writeFileSync(notes(), JSON.stringify({ version, ...now, open: page.url().split('#')[1], fen: await boardFen(page) }))
    } else {
      const old = JSON.parse(readFileSync(notes(), 'utf8'))
      expect(version).toBe(JSON.parse(readFileSync('package.json', 'utf8')).version)
      expect(version).not.toBe(old.version)
      const now = await look()
      expect(now.folder).toBe(old.folder)
      // A newer version may add things, but keeps what was there.
      expect(now.settings).toMatchObject(old.settings)
      expect(now.progress).toMatchObject(old.progress)
      expect(now.best).toMatchObject(old.best)
      expect(now.keys).toEqual(old.keys)
      expect(now.games.map((g) => g.id).sort()).toEqual(old.games.map((g: { id: string }) => g.id).sort())
      for (const g of old.games) expect(now.games.find((x) => x.id === g.id)).toMatchObject(g)
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
      // The game that was going on goes on, and the old review opens.
      await go(page, old.open)
      await expect.poll(() => boardFen(page)).toBe(old.fen)
      expect(await playOne(page)).not.toBeNull()
      await go(page, '/review/old-game')
      await expect(page.getByTestId('moves').getByRole('button')).toHaveCount(24)
      console.log(`${old.version} was updated to ${version}`)
    }
    expect(problems).toEqual([])
  } finally { await app.close() }
})
