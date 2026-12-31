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
const go = async (to: string) => { await page.evaluate((h) => { location.hash = h }, to) }
const START = new Chess().fen()

test.beforeAll(async () => {
  profile = mkdtempSync(join(tmpdir(), 'chesslab-spar-'))
  const env = { ...process.env, CHESSLAB_USER_DATA: profile } as Record<string, string>
  delete env.ELECTRON_RUN_AS_NODE
  app = await launchApp(env)
  page = await app.firstWindow()
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()) })
  page.on('pageerror', (e) => problems.push(e.message))
  await page.evaluate(() => (window as any).chesslab.invoke('placement:save', { at: '2026-12-01T10:00:00Z', rating: 700, puzzleRating: 700, known: [], missed: [] }))
  await page.reload()
})
test.afterAll(async () => { await app?.close(); rmSync(profile, { recursive: true, force: true }) })

test('someone without games gets a set position', async () => {
  await go('#/practice')
  await page.getByRole('link', { name: 'Spar', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Sparring' })).toBeVisible()
  await expect(page.getByTestId('spar-from')).toContainText('None of your analyzed games has a fitting position yet.')
  const before = await page.getByTestId('spar-from').textContent()
  await page.getByRole('button', { name: 'Another position' }).click()
  await expect(page.getByTestId('spar-from')).not.toHaveText(before!)
  await page.getByRole('button', { name: /^Endgames/ }).click()
  await expect(page.getByTestId('spar-rival')).toBeVisible()
  await expect(page.getByRole('button', { name: /^Endgames/ })).toHaveAttribute('aria-pressed', 'true')
  await shot('spar-new')
})

test('a game starts before an own mistake, and ends with a report', async () => {
  await page.evaluate(async (startFen) => {
    for (let i = 0; i < 6; i++) await (window as any).chesslab.invoke('games:save', {
      id: `seed${i}`, createdAt: new Date(Date.now() - (i + 1) * 3600000).toISOString(), updatedAt: '', botId: 'pip', botName: 'Pip', botRating: 100, playerColor: 'w', startFen,
      moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'd2d3', 'd7d6', 'f3g5', 'g8f6'], result: '0-1', ending: 'You resigned', clock: null, timeLeft: null, assisted: false,
      evals: [30, 30, 30, 30, 20, 20, 20, -400, -400].map((cp, k) => { const best = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'g8f6', 'f1e2', 'd8g5', 'h2h4'][k]; return { cp, best, line: [best] } })
    })
  }, START)
  await go('#/practice')
  await page.reload()
  await page.getByRole('link', { name: 'Spar', exact: true }).click()
  // The practice page has these words too, so wait until it is gone.
  await expect(page.getByTestId('spar-from')).toContainText('From your game with Pip')
  await expect(page.getByText('Work on this first')).toBeVisible()
  await shot('spar-own')
  await page.getByRole('button', { name: 'Start sparring' }).click()
  await expect(page.getByText('Practice positions are never rated.')).toBeVisible()
  // The mistake was on move 4, so the game starts on move 2, with the first move on the board already.
  await expect(page.getByTestId('board')).toBeVisible()
  await expect(page.getByText('e5', { exact: true }).first()).toBeVisible()
  const id = (await page.evaluate(() => location.hash)).split('/').pop()!
  await shot('spar-game')
  // The rest of the game is written directly, so that the test does not depend on the bot.
  await go('#/practice')
  await page.evaluate(async (id) => {
    const lab = (window as any).chesslab, g = (await lab.invoke('games:list')).find((x: any) => x.id === id)
    await lab.invoke('games:save', { ...g, moves: [...g.moves.slice(0, g.drill.from), 'g1f3', 'b8c6', 'd2d4', 'e5d4', 'f3d4', 'g8f6', 'b1c3', 'f8b4', 'd4c6', 'b7c6'], result: '0-1', ending: 'You resigned' })
  }, id)
  await go(`#/game/${id}`)
  await page.reload()
  await page.getByRole('link', { name: 'See how you did' }).click()
  await expect(page.getByTestId('spar-report')).toBeVisible({ timeout: 60000 })
  await expect(page.getByTestId('spar-report')).toContainText(/It happened|You found|No chance of this kind|It did not happen/)
  await shot('spar-report')
  await page.getByRole('link', { name: 'Spar again' }).click()
  await expect(page.getByText('about 75 points below your rating')).toBeVisible()
})

test('fits a small light window', async () => {
  await page.setViewportSize({ width: 900, height: 640 })
  await page.evaluate(() => { document.documentElement.dataset.theme = 'light' })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
  await expect(page.getByRole('button', { name: 'Start sparring' })).toBeVisible()
  await shot('spar-small')
  expect(problems).toEqual([])
})
