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
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
    await page.getByText('How this works').click()
    await expect(page.getByText('Games with hints or takebacks do not count.')).toBeVisible()
    await snap('gauntlet-how')

    await go('/notebooks')
    await expect(page.getByRole('heading', { name: 'No playbooks yet' })).toBeVisible()
    await snap('notebooks-empty')
    await button('Add an example').click()
    await expect(page.getByText('This playbook is an example.', { exact: false })).toBeVisible()
    await expect(page.getByTestId('chapter')).toHaveCount(2)
    await snap('example')
    await page.getByRole('link', { name: 'The first moves' }).click()
    await expect(page.getByTestId('tree')).toBeVisible()
    // The example has a variation, so there is nothing to explain about them.
    await expect(tip).toHaveCount(0)
    await snap('example-chapter')
    await button('Practice this line').click()
    await expect(tip).toContainText('The coach plays the other side.')
    await snap('line')
    await button('Close this tip').click()

    await go('/notebooks')
    await button('Endgames').click()
    await button('Create line').click()
    await expect(tip).toContainText('Play a move on the board to add it.')
    await snap('chapter')
    // Someone who has a line with moves knows how it works.
    await page.locator('[data-square="e2"]').click()
    await page.locator('[data-square="e4"]').click()
    await expect(page.getByTestId('save-state')).toHaveText('All changes saved')
    await expect(tip).toBeVisible()
    await go('/notebooks')
    await page.getByRole('link', { name: /^Endgames/ }).click()
    await button('New line').click()
    await button('Create line').click()
    await expect(page.getByLabel('Line title')).toHaveValue('Line 2')
    await expect(tip).toHaveCount(0)
    await go('/notebooks')
    await page.getByText('How this works').click()
    await expect(button('Add an example')).toHaveCount(0)
    await snap('notebooks-how')
    await page.getByRole('link', { name: /^Example: Italian Game/ }).click()
    await button('Delete playbook').click()
    await page.getByRole('alertdialog').getByRole('button').first().click()
    await expect(page.getByTestId('notebook')).toHaveCount(1)

    for (const days of [0, 60]) await page.evaluate(([startFen, id, at]) => (window as any).chesslab.invoke('games:save', {
      id, createdAt: at, updatedAt: '', botId: 'pip', botName: 'Pip', botRating: 250, playerColor: 'w', startFen,
      moves: ['e2e4', 'e7e5', 'd1g4', 'g8f6', 'g4d7', 'b8d7', 'a2a3', 'f8c5'], result: '0-1', ending: 'You resigned', clock: null, timeLeft: null, assisted: false, evals: null
    }), [new Chess().fen(), `seed-${days}`, new Date(Date.now() - days * 86400000).toISOString()])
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
