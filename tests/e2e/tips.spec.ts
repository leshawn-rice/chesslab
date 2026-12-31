import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Chess } from 'chess.js'
import { expect, test } from '@playwright/test'
import { launchApp } from './launch'

test('tips show up once, and an empty page offers an example', async () => {
  test.setTimeout(120_000)
  const profile = mkdtempSync(join(tmpdir(), 'chesslab-tips-'))
  const env = { ...process.env, CHESSLAB_USER_DATA: profile } as Record<string, string>
  delete env.ELECTRON_RUN_AS_NODE
  const app = await launchApp(env)
  try {
    const page = await app.firstWindow()
    const problems: string[] = []
    page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()) })
    page.on('pageerror', (e) => problems.push(e.message))
    const shots = process.env.CHESSLAB_SHOTS
    const snap = async (n: string) => { if (shots) { mkdirSync(shots, { recursive: true }); await page.waitForTimeout(400); await page.screenshot({ path: join(shots, `tips-${n}.png`) }) } }
    const go = (to: string) => page.evaluate((x) => { location.hash = x }, to)
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    const tip = page.getByTestId('tip')
    await page.getByRole('button', { name: 'Skip for now' }).click()

    // Without anything to show, there is no tip either.
    await go('/stats')
    await expect(page.getByText('Then you can see here how accurate your moves are', { exact: false })).toBeVisible()
    await expect(tip).toHaveCount(0)
    await snap('stats-empty')

    await go('/gauntlet')
    await expect(tip).toContainText('Each opponent has a typical mistake.')
    await snap('gauntlet')
    await button('Close this tip').click()
    await expect(tip).toHaveCount(0)
    await page.getByText('How this works').click()
    await expect(page.getByText('Games with hints or takebacks do not count.')).toBeVisible()
    await snap('gauntlet-how')

    await go('/notebooks')
    await expect(page.getByRole('heading', { name: 'No notebooks yet' })).toBeVisible()
    await snap('notebooks-empty')
    await button('Open an example').click()
    await expect(page.getByText('This notebook is an example.', { exact: false })).toBeVisible()
    await expect(page.getByTestId('chapter')).toHaveCount(2)
    await snap('example')
    await page.getByRole('link', { name: 'The first moves' }).click()
    await expect(page.getByTestId('tree')).toBeVisible()
    // The example has a side line, so there is nothing to explain about them.
    await expect(tip).toHaveCount(0)
    await snap('example-chapter')
    await button('Practice this chapter').click()
    await expect(tip).toContainText('The coach plays the other side.')
    await snap('line')
    await button('Close this tip').click()

    await go('/notebooks')
    await button('Endgames').click()
    await button('Create chapter').click()
    await expect(tip).toContainText('Play a move on the board to add it.')
    await snap('chapter')
    await go('/notebooks')
    await page.getByText('How this works').click()
    await expect(button('Open an example')).toHaveCount(0)
    await snap('notebooks-how')
    await page.getByRole('link', { name: /^Example: Italian Game/ }).click()
    await button('Delete notebook').click()
    await page.getByRole('alertdialog').getByRole('button').first().click()
    await expect(page.getByTestId('notebook')).toHaveCount(1)

    await page.evaluate((startFen) => (window as any).chesslab.invoke('games:save', {
      id: 'seed', createdAt: new Date().toISOString(), updatedAt: '', botId: 'pip', botName: 'Pip', botRating: 250, playerColor: 'w', startFen,
      moves: ['e2e4', 'e7e5', 'd1g4', 'g8f6', 'g4d7', 'b8d7', 'a2a3', 'f8c5'], result: '0-1', ending: 'You resigned', clock: null, timeLeft: null, assisted: false, evals: null
    }), new Chess().fen())
    await go('/stats')
    await page.reload()
    await expect(tip).toContainText('the last 30 days')
    await page.getByText('How this works').click()
    await snap('stats')
    await page.getByRole('group', { name: 'Time span' }).getByRole('button').last().click()
    await expect(tip).toHaveCount(0)
    await go('/practice')
    await page.getByText('How this works').click()
    await snap('practice')

    // What was closed stays closed.
    await go('/gauntlet')
    await page.reload()
    await expect(page.getByRole('heading', { name: 'Gauntlet' })).toBeVisible()
    await expect(tip).toHaveCount(0)
    expect(problems).toEqual([])
  } finally {
    await app.close()
    rmSync(profile, { recursive: true, force: true })
  }
})
