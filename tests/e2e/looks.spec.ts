import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'

let app: ElectronApplication
let page: Page
let profile: string
const problems: string[] = []

test.beforeAll(async () => {
  profile = mkdtempSync(join(tmpdir(), 'chesslab-looks-'))
  const env = { ...process.env, CHESSLAB_USER_DATA: profile } as Record<string, string>
  delete env.ELECTRON_RUN_AS_NODE
  app = await _electron.launch({ args: ['.'], env })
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
