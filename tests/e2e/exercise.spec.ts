import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { launchApp } from './launch'

let app: ElectronApplication
let page: Page
let profile: string
const problems: string[] = []
const shots = process.env.CHESSLAB_SHOTS
const shot = async (name: string) => { if (shots) { mkdirSync(shots, { recursive: true }); await page.waitForTimeout(350); await page.screenshot({ path: join(shots, `${name}.png`) }) } }
const go = (route: string) => page.evaluate((to) => { location.hash = to }, route)
test.describe.configure({ mode: 'serial', timeout: 45000 })
const button = (name: string | RegExp) => page.getByRole('button', { name, exact: true })
const move = async (from: string, to: string) => { for (const s of [from, to]) await page.locator(`[data-square="${s}"]`).click() }
const FEN = '6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1'

test.beforeAll(async () => {
  profile = mkdtempSync(join(tmpdir(), 'chesslab-exercise-'))
  const env = { ...process.env, CHESSLAB_USER_DATA: profile } as Record<string, string>
  delete env.ELECTRON_RUN_AS_NODE
  app = await launchApp(env)
  page = await app.firstWindow()
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()) })
  page.on('pageerror', (e) => problems.push(e.message))
})
test.afterAll(async () => { await app?.close(); rmSync(profile, { recursive: true, force: true }) })

test('a position set up by hand is saved as an exercise with a goal, a task and hints', async () => {
  await go('/practice/positions?kind=mine')
  await expect(page.getByText('No exercises of your own yet')).toBeVisible()
  await shot('exercise-none')
  await page.getByRole('link', { name: 'Set up a position' }).click()
  await page.getByLabel('Or paste a FEN or PGN').fill(FEN)
  await button('Load it').click()
  await button('Save as an exercise').click()
  await page.getByLabel('Chapter title').fill('Back rank')
  await button('Add chapter').click()
  const box = page.getByRole('region', { name: 'Exercise' })
  await expect(box).toBeVisible()
  await box.getByRole('button', { name: 'Draw', exact: true }).click()
  await expect(box.getByRole('status')).toContainText('aim to win', { timeout: 20000 })
  await box.getByRole('button', { name: 'Win', exact: true }).click()
  await expect(box.getByRole('status')).toHaveCount(0)
  await page.getByLabel('What to do').fill('Mate in one move.')
  await page.getByLabel('Hints, one on each line').fill('Look at the last row.\nThe pawns are in the way of the king.')
  await shot('exercise-form')
})

test('it is played out with its hints, and marked done', async () => {
  await button('Practice it').click()
  await expect(page.getByText('Mate in one move.')).toBeVisible()
  await page.getByText('Your hints').click()
  await expect(page.getByText('Look at the last row.')).toBeVisible()
  await move('a1', 'a8')
  await expect(page.getByText('Goal reached')).toBeVisible()
  await page.getByRole('link', { name: 'More to practice' }).click()
  const row = page.getByRole('group', { name: 'Positions' }).getByRole('button')
  await expect(row).toHaveCount(1)
  await expect(row).toContainText('Back rank')
  await expect(row).toContainText('Done')
  await shot('exercise-list')
})

test('the task and hints are kept, and go out in the PGN', async () => {
  await page.getByRole('link', { name: 'Change it in My notebook' }).click()
  await expect(page.getByLabel('What to do')).toHaveValue('Mate in one move.')
  await expect(page.getByLabel('Hints, one on each line')).toHaveValue('Look at the last row.\nThe pawns are in the way of the king.')
  const file = join(profile, 'out.pgn')
  await app.evaluate(({ dialog }, filePath) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath }) }, file)
  await button('Save as PGN').click()
  await expect(page.getByText('Saved as out.pgn.')).toBeVisible()
  expect(readFileSync(file, 'utf8')).toContain('[ExerciseHintB "The pawns are in the way of the king."]')
})

test('a later position gets a chapter of its own, and an exercise can be removed', async () => {
  await move('e1', 'e2')
  await button('Make an exercise from here').click()
  await expect(page.getByLabel('Chapter title')).toHaveValue('Back rank, after Ke2')
  await expect(page.getByRole('region', { name: 'Exercise' }).getByRole('button', { name: 'Black' })).toHaveAttribute('aria-pressed', 'true')
  await button('Remove the exercise').click()
  await expect(button('Make this an exercise')).toBeVisible()
  await go('/practice/positions?kind=mine')
  await expect(page.getByRole('group', { name: 'Positions' }).getByRole('button')).toHaveCount(1)
  expect(problems).toEqual([])
})
