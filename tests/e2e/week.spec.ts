import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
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
  // Three training days, without today, so that today is a day off whatever day it is.
  const names = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'], today = (new Date().getDay() + 6) % 7
  for (const i of [today, (today + 2) % 7, (today + 4) % 7, (today + 6) % 7]) { await page.getByRole('button', { name: names[i], exact: true }).click(); await expect(page.getByRole('button', { name: names[i], exact: true })).toHaveAttribute('aria-pressed', 'false') }
  await expect(page.getByText('3 days a week, about 20 minutes each.')).toBeVisible()
  await expect(page.getByTestId('today')).toContainText('Today is a day off.')
  await page.getByRole('group', { name: 'Training days' }).scrollIntoViewIfNeeded()
  await shot('week-days')
  await page.getByRole('button', { name: names[today], exact: true }).click()
  await expect(page.getByTestId('today')).toContainText('for today')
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
  await page.getByTestId('advice').getByText('Why this?').click()
  await expect(page.getByTestId('why')).toContainText('of your winning chances per game, in 6 analyzed games.')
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

test('a game counts for the plan once its review was gone through', async () => {
  await page.evaluate(() => { const c = (window as any).chesslab; return c.invoke('games:list').then((all: any[]) => c.invoke('games:save', { ...all.find((g) => g.id === 'seed0'), id: 'today', updatedAt: new Date().toISOString() })) })
  await page.evaluate(() => { location.hash = '#/week' })
  await page.reload()
  const play = item('Play a game, then review it')
  await expect(play).toContainText('You played a game that you have not reviewed yet.')
  await expect(play).not.toHaveClass(/done/)
  await shot('week-unreviewed')
  await play.getByRole('link').click()
  const next = page.getByRole('button', { name: 'Next key moment' })
  await expect(next).toBeVisible()
  const reviewed = () => page.evaluate(() => (window as any).chesslab.invoke('week:get').then((w: any) => w.items.find((i: any) => i.kind === 'game').done))
  // Only opening it is not enough.
  expect(await reviewed()).toBe(0)
  while (await next.isVisible()) await next.click()
  await expect.poll(reviewed).toBe(1)
})

test('practice names the same thing first, and the plan fits a small light window', async () => {
  await page.evaluate(() => { location.hash = '#/practice' })
  await expect(page.getByTestId('focus').first()).toContainText('Keeping pieces safe', { timeout: 60000 })
  await expect(page.getByTestId('focus').first()).toContainText('You have the most trouble keeping pieces safe: 7 mistakes in 7 games.')
  await expect(page.locator('main h2').first()).toHaveText('Work on this first')
  await shot('practice-first')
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

test('statistics compare practiced mistakes with others, and say when it is too early', async () => {
  await page.evaluate(async () => {
    const c = (window as any).chesslab, seed = (await c.invoke('games:list')).find((g: any) => g.id === 'seed0')
    // Black leaves the queen on h4.
    const even = (best: string, line = [best]) => ({ cp: 20, best, line })
    const hung = { playerColor: 'b', moves: ['e2e4', 'e7e5', 'g1f3', 'd8h4', 'b1c3', 'h4e7'], evals: [even('e2e4'), even('e7e5'), even('g1f3'), even('b8c6'), { cp: 900, best: 'f3h4', line: ['f3h4', 'd7d5', 'e4d5'] }, { cp: 30, best: 'h4e7', line: ['h4e7', 'd2d4'] }, even('d2d4')] }
    for (let i = 0; i < 12; i++) await c.invoke('practice:record', { kind: 'rush', ref: `r${i}`, themes: ['keepSafe'], ok: i > 2 })
    for (let i = 0; i < 9; i++) await c.invoke('games:save', { ...seed, id: `more${i}`, createdAt: new Date(Date.now() - (i + 10) * 3600000).toISOString(), ...hung })
  })
  await page.evaluate(() => { location.hash = '#/stats?view=progress' })
  await page.reload()
  const row = page.getByTestId('practiced').filter({ hasText: 'Pieces you left hanging' })
  await expect(row).toContainText('Practiced 12 times, 9 right.')
  await expect(row).toContainText('Too early to say')
  await expect(row).toContainText(/Happened in your own moves: [\d.]+ per 100 moves \(9 in \d+ moves, most likely/)
  // Games from after the practice, without the mistake.
  await page.evaluate(async () => {
    const c = (window as any).chesslab, seed = (await c.invoke('games:list')).find((g: any) => g.id === 'seed0')
    const moves = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6', 'b5a4', 'g8f6']
    for (let i = 0; i < 12; i++) await c.invoke('games:save', { ...seed, id: `after${i}`, createdAt: new Date(Date.now() + (i + 1) * 60000).toISOString(), moves, evals: [...moves.map((best) => ({ cp: 20, best, line: [best] })), { cp: 20, best: 'e1g1', line: ['e1g1'] }] })
  })
  await page.reload()
  await expect(row).toContainText('Less often')
  await expect(row).toContainText(/ 0 per 100 moves \(0 in 48 moves, most likely 0 to [\d.]+\) after/)
  await page.getByTestId('training').scrollIntoViewIfNeeded()
  await row.scrollIntoViewIfNeeded()
  expect(await page.evaluate(() => document.querySelector('main')!.scrollWidth - document.querySelector('main')!.clientWidth)).toBe(0)
  await shot('stats-practice')
  // An older month, and a week from before.
  await page.evaluate(async () => {
    const c = (window as any).chesslab, seed = (await c.invoke('games:list')).find((g: any) => g.id === 'seed0')
    await c.invoke('games:save', { ...seed, id: 'old', createdAt: new Date(Date.now() - 70 * 86400000).toISOString() })
  })
  // The app itself never lets a page write the plan, so this goes into the file.
  const db = new DatabaseSync(join(profile, 'chesslab.sqlite')), day = 86400000
  const plan = JSON.parse((db.prepare("SELECT value FROM settings WHERE key = 'weekPlan'").get() as { value: string }).value), from = Date.parse(plan.from)
  plan.history = [{ from: new Date(from - 14 * day).toISOString(), until: new Date(from - 7 * day).toISOString(), key: 'area:endgame', title: 'Endgames', done: 3, of: 5 }]
  db.prepare("UPDATE settings SET value = ? WHERE key = 'weekPlan'").run(JSON.stringify(plan))
  db.close()
  await page.reload()
  await expect(page.getByTestId('months').getByRole('row')).toHaveCount(await page.evaluate(() => (window as any).chesslab.invoke('stats:get', 30).then((s: any) => s.months.length + 1)))
  await page.getByTestId('months').scrollIntoViewIfNeeded()
  await shot('stats-months')
  await page.evaluate(() => { location.hash = '#/week' })
  await expect(page.getByTestId('cycle')).toHaveCount(2)
  await expect(page.getByTestId('cycle').last()).toContainText('Endgames')
  await expect(page.getByTestId('cycle').last()).toContainText('1 week. Finished 3 of 5.')
  await page.getByTestId('cycles').scrollIntoViewIfNeeded()
  expect(await page.evaluate(() => document.querySelector('main')!.scrollWidth - document.querySelector('main')!.clientWidth)).toBe(0)
  await shot('week-cycles')
})

test('nothing was logged as an error', () => { expect(problems).toEqual([]) })
