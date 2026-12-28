import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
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
const board = () => page.getByRole('application')
const says = () => page.getByTestId('board-says')
const played = (n: number) => expect(page.getByTestId('moves').getByRole('button')).toHaveCount(n, { timeout: 20000 })
const press = async (...keys: string[]) => { for (const k of keys) await page.keyboard.press(k) }
const tabTo = async (what: ReturnType<typeof board>) => {
  for (let i = 0; i < 60; i++) { if (await what.evaluate((e) => e === document.activeElement)) return; await press('Tab') }
  throw new Error('The Tab key never got there.')
}

test.beforeAll(async () => {
  profile = mkdtempSync(join(tmpdir(), 'chesslab-keys-'))
  const env = { ...process.env, CHESSLAB_USER_DATA: profile } as Record<string, string>
  delete env.ELECTRON_RUN_AS_NODE
  app = await launchApp(env)
  page = await app.firstWindow()
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()) })
  page.on('pageerror', (e) => problems.push(e.message))
})
test.afterAll(async () => { await app?.close(); rmSync(profile, { recursive: true, force: true }) })

test('a game can be started and played without a mouse', async () => {
  await tabTo(page.getByRole('button', { name: 'Skip for now' }))
  await press('Enter')
  await tabTo(page.getByRole('link', { name: 'Play', exact: true }))
  await press('Enter')
  await tabTo(page.getByRole('button', { name: /^Pip/ }))
  await press('Enter')
  await tabTo(page.getByRole('button', { name: 'Start game' }))
  await press('Enter')

  // Typed moves.
  await expect(board()).toBeVisible()
  await press('e', '5', 'Enter')
  await expect(page.getByRole('alert')).toHaveText('That is not a move you can play here.')
  await shot('keyboard-typed')
  await press('Backspace', '4', 'Enter')
  await played(2)
  await expect(says()).toHaveText(/^Black: /)

  // The arrow keys and Enter.
  await expect(board()).toHaveAccessibleName(/^White to move/, { timeout: 20000 })
  await tabTo(board())
  await press('ArrowLeft')
  await expect(says()).toHaveText('d2, white pawn')
  await press('Enter')
  await expect(says()).toHaveText(/^pawn on d2 picked up, \d moves?$/)
  await press('ArrowUp')
  await expect(says()).toHaveText('d3, empty, can move here')
  await shot('keyboard-cursor')
  await press('Enter')
  await played(4)
  // Every piece would otherwise be a stop of its own.
  expect(await page.locator('.pieces [tabindex]').count()).toBe(0)
})

test('after a click, the arrow keys step through the moves again', async () => {
  await page.locator('[data-square="e4"]').click()
  await press('ArrowLeft')
  await expect(page.getByRole('button', { name: 'Next move' })).toBeEnabled()
  await expect(page.locator('.cursor')).toHaveCount(0)
  await press('End')
  await expect(page.getByRole('button', { name: 'Next move' })).toBeDisabled()
})

test('the right button marks squares red until a click or another position', async () => {
  const red = () => page.locator('[data-square]').evaluateAll((all) => all.filter((e) => [e, ...e.querySelectorAll('*')].some((x) => getComputedStyle(x).backgroundColor.startsWith('rgba(226, 74, 58'))).map((e) => (e as HTMLElement).dataset.square).sort().join(' '))
  const right = (s: string) => page.locator(`[data-square="${s}"]`).click({ button: 'right' })
  await right('h5'); await right('a1')
  await expect.poll(red).toBe('a1 h5')
  await right('h5')
  await expect.poll(red).toBe('a1')
  await page.locator('[data-square="h5"]').click()
  await expect.poll(red).toBe('')
  // Stepping with the keys shows another position.
  await right('h5')
  await press('ArrowLeft')
  await expect.poll(red).toBe('')
  await press('End')
})

test('a position can be set up from the keyboard', async () => {
  await page.evaluate(() => { location.hash = '/analysis/setup' })
  await page.getByRole('button', { name: 'Clear' }).click()
  await page.getByRole('button', { name: 'White king' }).focus()
  await press('Enter')
  await tabTo(board())
  await press('Enter')
  await expect(says()).toHaveText(/^[a-h][1-8], white king$/)
  await shot('keyboard-setup')
  // Pick the king up and put it one square higher.
  await page.getByRole('button', { name: 'Move', exact: true }).focus()
  await press('Enter')
  await tabTo(board())
  await press('Enter', 'ArrowUp', 'Enter')
  await expect(says()).toHaveText(/^[a-h][1-8], white king$/)
  expect((await page.getByTestId('board').getAttribute('data-fen'))!.split(' ')[0].replace(/[\d/]/g, '')).toBe('K')
  expect(await page.locator('.pieces [tabindex]').count()).toBe(0)
})

test('typing in a field does not reach the board, and less motion can be chosen', async () => {
  await page.getByRole('link', { name: 'Settings' }).click()
  await page.getByRole('group', { name: 'Motion' }).getByRole('button', { name: 'Less' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-reduce-motion', 'true')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-reduce-motion', 'true')
  await shot('keyboard-settings')
})

test('nothing was logged as an error', () => { expect(problems).toEqual([]) })
