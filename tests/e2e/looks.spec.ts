import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { launchApp } from './launch'

let app: ElectronApplication
let page: Page
let profile: string
const problems: string[] = []

test.beforeAll(async () => {
  profile = mkdtempSync(join(tmpdir(), 'chesslab-looks-'))
  const env = { ...process.env, CHESSLAB_USER_DATA: profile } as Record<string, string>
  delete env.ELECTRON_RUN_AS_NODE
  app = await launchApp(env)
  page = await app.firstWindow()
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()) })
  page.on('pageerror', (e) => problems.push(e.message))
  await page.getByRole('button', { name: 'Skip for now' }).click()
})
test.afterAll(async () => { await app?.close(); rmSync(profile, { recursive: true, force: true }) })

test('piece sets and boards change the preview at once, and are kept', async () => {
  await page.getByRole('link', { name: 'Settings' }).click()
  const preview = page.locator('.looks figure .mini')
  const square = () => preview.locator('i').first().evaluate((e) => [getComputedStyle(e).backgroundColor, e.innerHTML])
  const before = await square()
  await page.getByRole('group', { name: 'Pieces' }).getByRole('button', { name: 'Wood' }).click()
  await expect.poll(async () => (await square())[1]).not.toBe(before[1])
  await page.getByRole('group', { name: 'Board' }).getByRole('button', { name: 'Purple' }).click()
  await expect.poll(async () => (await square())[0]).toBe('rgb(236, 230, 243)')
  const after = await square()
  await page.reload()
  await expect.poll(square).toEqual(after)
})

test('coordinates can go outside the board, and turn with it', async () => {
  await page.getByRole('group', { name: 'Coordinates' }).getByRole('button', { name: 'Outside' }).click()
  await expect(page.locator('.looks figure .files')).toHaveText('abcdefgh')
  await page.evaluate(() => (window as any).chesslab.invoke('games:save', {
    id: 'coords', createdAt: '2026-12-01T10:00:00Z', updatedAt: '', botId: 'pip', botName: 'Pip', botRating: 250, playerColor: 'w', startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    moves: ['e2e4', 'e7e5'], result: '1-0', ending: 'Pip resigned.', clock: null, timeLeft: null, assisted: false, evals: [{ cp: 20, best: 'e2e4' }, { cp: 20, best: 'e7e5' }, { cp: 20, best: 'g1f3' }]
  }))
  await page.evaluate(() => { location.hash = '#/review/coords' })
  await page.reload()
  const board = page.getByTestId('board'), all = page.locator('.framed')
  await expect(all.locator('.ranks')).toHaveText('87654321')
  await page.getByRole('button', { name: /flip/i }).click()
  await expect(all.locator('.ranks')).toHaveText('12345678')
  await expect(all.locator('.files')).toHaveText('hgfedcba')
  for (const [width, height] of [[1280, 800], [960, 640]]) {
    await app.evaluate(({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows()[0].setContentSize(w, h), [width, height])
    await page.waitForTimeout(400)
    const [b, bar, numbers] = [(await board.boundingBox())!, (await page.locator('.eval').boundingBox())!, (await all.locator('.ranks').boundingBox())!]
    expect(numbers.x).toBeGreaterThanOrEqual(bar.x + bar.width)
    expect(b.x).toBeGreaterThanOrEqual(numbers.x + numbers.width - 1)
    expect(Math.abs(bar.height - b.height)).toBeLessThan(3)
    expect((await all.boundingBox())!.y + (await all.boundingBox())!.height).toBeLessThanOrEqual(await page.evaluate(() => innerHeight))
    if (process.env.CHESSLAB_SHOTS) await page.screenshot({ path: join(process.env.CHESSLAB_SHOTS, `coords-${width}.png`) })
  }
  if (process.env.CHESSLAB_SHOTS) {
    await page.evaluate(() => { location.hash = '#/play' }); await page.getByRole('button', { name: /^Pip/ }).click(); await page.getByRole('button', { name: 'Start game' }).click()
    await expect(all).toBeVisible(); await page.waitForTimeout(500); await page.screenshot({ path: join(process.env.CHESSLAB_SHOTS, 'coords-game.png') })
  }
  await page.evaluate(() => (window as any).chesslab.invoke('settings:set', 'coordinates', 'inside'))
  await page.evaluate(() => { location.hash = '#/settings' })
  await page.reload()
})

test('no piece touches the top of its square', async () => {
  for (const set of ['Rounded', 'Classic', 'Wood', 'Simple']) {
    await page.getByRole('group', { name: 'Pieces' }).getByRole('button', { name: set }).click()
    const gap = await page.locator('.looks figure .mini svg').evaluateAll((all) => Math.min(...all.map((svg) => {
      const square = svg.closest('i')!.getBoundingClientRect()
      return Math.min(...[...svg.querySelectorAll(':scope > path, :scope > circle')].map((e) => (e.getBoundingClientRect().top - square.top) / square.height))
    })))
    expect(gap, set).toBeGreaterThan(0.05)
  }
})

test('goals follow what was done today', async () => {
  await page.evaluate(async () => {
    const inv = (window as any).chesslab.invoke
    for (let i = 0; i < 3; i++) await inv('practice:record', { kind: 'mistake', ref: `m${i}`, themes: ['fork'], ok: true })
    await inv('lesson:save', { id: 'none', step: 1, done: false })
  })
  await page.evaluate(() => { location.hash = '/' })
  await page.reload()
  const today = page.getByRole('region', { name: 'Today' })
  await expect(today.getByText('3 of 10')).toBeVisible()
  await expect(today.getByRole('link', { name: /one of your mistakes \(done\)/ })).toBeVisible()
  await expect(today.getByRole('link', { name: 'Finish a game', exact: true })).toBeVisible()
  const earned = page.getByRole('region', { name: 'Achievements' })
  await expect(earned.getByText('0 earned')).toBeVisible()
  await earned.getByRole('button', { name: 'Show all' }).click()
  await expect(earned.getByText('First win')).toBeVisible()
})

test('nothing was logged as an error', () => { expect(problems).toEqual([]) })
