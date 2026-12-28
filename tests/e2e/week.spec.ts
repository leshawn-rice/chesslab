import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { launchApp } from './launch'
import { Chess } from 'chess.js'

let app: ElectronApplication
let page: Page
let profile: string
const problems: string[] = []
const shots = process.env.CHESSLAB_SHOTS
const shot = async (name: string) => { if (shots) { mkdirSync(shots, { recursive: true }); await page.waitForTimeout(350); await page.screenshot({ path: join(shots, `${name}.png`) }) } }
const item = (text: string | RegExp) => page.getByTestId('week-item').filter({ hasText: text })

test.beforeAll(async () => {
  profile = mkdtempSync(join(tmpdir(), 'chesslab-week-'))
  const env = { ...process.env, CHESSLAB_USER_DATA: profile } as Record<string, string>
  delete env.ELECTRON_RUN_AS_NODE
  app = await launchApp(env)
  page = await app.firstWindow()
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()) })
  page.on('pageerror', (e) => problems.push(e.message))
  await page.evaluate(() => (window as any).chesslab.invoke('placement:save', { at: '2026-12-01T10:00:00Z', rating: 500, puzzleRating: 700, known: ['fm-goal'], missed: ['fm-special'] }))
  await page.reload()
})
test.afterAll(async () => { await app?.close(); rmSync(profile, { recursive: true, force: true }) })

test('someone new gets a plan from the placement', async () => {
  // Home shows it once something was done.
  await page.evaluate(() => (window as any).chesslab.invoke('lesson:save', { id: 'fm-goal', step: 0, done: true }))
  await page.reload()
  await expect(page.getByTestId('week')).toContainText('Your week: The rules you were unsure of')
  await shot('week-home')
  await page.getByRole('link', { name: 'See the plan and why' }).click()
  await expect(page.getByTestId('week-focus')).toContainText('there are 0 so far. Until then it starts from your placement, at about 500')
  await expect(page.getByTestId('week-item').first()).toContainText('The placement showed that this is worth a look.')
  await shot('week-start')
  const before = await page.getByTestId('week-item').count()
  await page.getByRole('button', { name: '4 hours' }).click()
  await expect.poll(() => page.getByTestId('week-item').count()).toBeGreaterThan(before)
  await page.getByLabel('Work on').selectOption('Endgames')
  await expect(page.getByTestId('week-focus')).toContainText('You chose this goal.')
  await page.getByRole('button', { name: '1 hour' }).click()
  await page.getByLabel('Work on').selectOption('What my results show')
})

test('results change the plan, and doing it ticks things off', async () => {
  await page.evaluate(async (startFen) => {
    for (let i = 0; i < 6; i++) await (window as any).chesslab.invoke('games:save', {
      id: `seed${i}`, createdAt: new Date(Date.now() - (i + 1) * 3600000).toISOString(), updatedAt: '', botId: 'pip', botName: 'Pip', botRating: 250, playerColor: 'w', startFen,
      moves: ['e2e4', 'e7e5', 'd1g4', 'g8f6', 'g4d7', 'b8d7', 'a2a3', 'f8c5'], result: '0-1', ending: 'You resigned', clock: null, timeLeft: null, assisted: false,
      evals: [{ cp: 30, best: 'e2e4', line: ['e2e4'] }, { cp: 30, best: 'e7e5', line: ['e7e5'] }, { cp: 30, best: 'g1f3', line: ['g1f3'] }, { cp: 0, best: 'g8f6', line: ['g8f6'] }, { cp: 0, best: 'g4g3', line: ['g4g3'] }, { cp: -900, best: 'b8d7', line: ['b8d7'] }, { cp: -900, best: 'g1f3', line: ['g1f3'] }, { cp: -900, best: 'f8c5', line: ['f8c5'] }, { cp: -900, best: 'g1f3', line: ['g1f3'] }]
    })
  }, new Chess().fen())
  await page.evaluate(() => { location.hash = '#/stats' })
  await page.reload()
  await expect(page.getByTestId('advice')).toContainText('You have the most trouble keeping pieces safe: 6 mistakes in 6 games.')
  await expect(page.getByTestId('advice')).toContainText('Your plan for this week: Keeping pieces safe.')
  await shot('week-stats')
  await page.getByRole('link', { name: 'See the plan', exact: true }).click()
  await expect(page.getByTestId('week-focus')).toContainText('New results changed this plan')
  await shot('week-focus')
  await item('Practice: Keeping pieces safe').getByRole('link').click()
  await expect(page.getByTestId('board')).toBeVisible()
  // Answers given anywhere count.
  await page.evaluate(async () => { for (let i = 0; i < 3; i++) await (window as any).chesslab.invoke('practice:record', { kind: 'mistake', ref: `mistake:seed${i}:4`, themes: ['safety'], ok: true }) })
  await page.evaluate(() => { location.hash = '#/week' })
  await expect(item('Fix mistakes from your games')).toContainText('3 of ')
  // Started now, so the plan stays.
  await page.getByRole('link', { name: 'See your statistics' }).click()
  await expect(page.getByTestId('advice')).toBeVisible()
})

test('practice names the same thing first, and the plan fits a small light window', async () => {
  await page.evaluate(() => { location.hash = '#/practice' })
  await expect(page.getByTestId('focus').first()).toContainText('Keeping pieces safe', { timeout: 60000 })
  await expect(page.getByTestId('focus').first()).toContainText('You have the most trouble keeping pieces safe: 6 mistakes in 6 games.')
  await page.evaluate(() => (window as any).chesslab.invoke('settings:set', 'theme', 'light'))
  await page.reload()
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(940, 640))
  for (const [hash, name] of [['#/', 'home'], ['#/week', 'week']]) {
    await page.evaluate((h) => { location.hash = h }, hash)
    await expect(page.getByTestId('week-item').first()).toBeVisible()
    expect(await page.evaluate(() => document.querySelector('main')!.scrollWidth - document.querySelector('main')!.clientWidth)).toBe(0)
    if (name === 'home') await page.getByTestId('week').scrollIntoViewIfNeeded()
    await shot(`week-small-${name}`)
  }
  await page.getByRole('button', { name: '4 hours' }).scrollIntoViewIfNeeded()
  await shot('week-small-set')
})

test('nothing was logged as an error', () => { expect(problems).toEqual([]) })
