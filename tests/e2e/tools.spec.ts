import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { Chess } from 'chess.js'

let app: ElectronApplication
let page: Page
let profile: string
const problems: string[] = []
const shots = process.env.CHESSLAB_SHOTS
const shot = async (name: string) => { if (shots) { mkdirSync(shots, { recursive: true }); await page.waitForTimeout(350); await page.screenshot({ path: join(shots, `${name}.png`) }) } }
const move = async (from: string, to: string) => { await page.locator(`[data-square="${from}"]`).click(); await page.locator(`[data-square="${to}"]`).click() }
const fen = () => page.getByTestId('board').getAttribute('data-fen')
const nav = (name: string) => page.getByRole('navigation').getByRole('link', { name, exact: true }).click()
const button = (name: string) => page.getByRole('button', { name, exact: true })

test.beforeAll(async () => {
  profile = mkdtempSync(join(tmpdir(), 'chesslab-tools-'))
  const env = { ...process.env, CHESSLAB_USER_DATA: profile } as Record<string, string>
  delete env.ELECTRON_RUN_AS_NODE
  app = await _electron.launch({ args: ['.'], env })
  page = await app.firstWindow()
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()) })
  page.on('pageerror', (e) => problems.push(e.message))
  await page.evaluate((startFen) => (window as any).chesslab.invoke('games:save', {
    id: 'seed', createdAt: '2026-12-27T10:00:00Z', updatedAt: '', botId: 'pip', botName: 'Pip', botRating: 250, playerColor: 'w', startFen,
    moves: ['e2e4', 'e7e5', 'd1g4', 'g8f6', 'g4d7', 'b8d7', 'a2a3', 'f8c5'], result: '0-1', ending: 'You resigned', clock: null, timeLeft: null, assisted: false, evals: null
  }), new Chess().fen())
  await page.reload()
})
test.afterAll(async () => { await app?.close(); rmSync(profile, { recursive: true, force: true }) })

test('the analysis board shows live lines and keeps variations', async () => {
  await nav('Analysis')
  await expect(page.getByTestId('engine-line')).toHaveCount(3, { timeout: 20000 })
  await expect(page.getByText(/Depth \d\d/)).toBeVisible({ timeout: 20000 })
  await move('e2', 'e4')
  await move('e7', 'e5')
  await page.keyboard.press('ArrowLeft')
  await move('c7', 'c5')
  await move('g1', 'f3')
  await expect(page.getByTestId('tree')).toContainText('1.e4e51...c52.Nf3')
  await expect(page.getByText('Sicilian', { exact: false })).toBeVisible()
  // The engine follows to the new position, where it is Black's turn.
  await expect(page.getByTestId('engine-line').first()).toContainText('2... ', { timeout: 20000 })
  await shot('analysis')
  await button('Make this the main line').click()
  await expect(page.getByTestId('tree')).toContainText('1.e4c51...e52.Nf3')
  // Leaving the page keeps the board.
  await nav('Play')
  await nav('Analysis')
  await expect(page.getByTestId('tree')).toContainText('1.e4c51...e52.Nf3')
  await page.getByTestId('engine-line').first().click()
  await expect(page.getByTestId('tree').getByRole('button')).toHaveCount(5)
  // Catch the text here, so the test leaves the real clipboard alone.
  await page.evaluate(() => { navigator.clipboard.writeText = async (t) => { (window as any).copied = t } })
  await button('Copy PGN').click()
  await expect.poll(() => page.evaluate(() => (window as any).copied)).toContain('1. e4 c5 (1... e5) 2. Nf3')
})

test('checkmate on the analysis board stops the engine', async () => {
  await button('New board').click()
  for (const [a, b] of [['f2', 'f3'], ['e7', 'e5'], ['g2', 'g4'], ['d8', 'h4']]) await move(a, b)
  await expect(page.getByTestId('score')).toHaveText('Checkmate')
  await expect(page.getByTestId('engine-line')).toHaveCount(0)
  await expect(button('Play from here')).toBeDisabled()
})

test('a review opens on the analysis board at the same move, and can be played from there', async () => {
  await nav('My games')
  await page.getByRole('link', { name: 'Review' }).click()
  await expect(page.getByTestId('accuracy')).not.toBeEmpty({ timeout: 30000 })
  await page.getByTestId('moves').getByRole('button', { name: /^Qg4/ }).click()
  const at = await fen()
  await button('Analyze').click()
  await expect(page.getByRole('heading', { name: 'Game with Pip' })).toBeVisible()
  expect(await fen()).toBe(at)
  await expect(page.getByTestId('tree').getByRole('button')).toHaveCount(8)
  await button('Play from here').click()
  await page.getByLabel('Opponent').selectOption('greta')
  await button('White').click()
  await shot('analysis-play')
  await button('Start game').click()
  await expect(page.getByRole('heading', { name: 'Custom position' })).toBeVisible()
  await expect(page.getByText('Practice positions are never rated.')).toBeVisible()
  // Black was to move, so the bot goes first.
  await expect(page.getByTestId('moves').getByRole('button')).toHaveCount(4, { timeout: 15000 })
  await button('Resign').click()
  await button('Yes, resign').click()
  await page.getByRole('link', { name: 'Back to the analysis' }).click()
  await expect(page.getByTestId('tree').getByRole('button')).toHaveCount(8)
})

test('nothing went wrong in the window', () => { expect(problems).toEqual([]) })
