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
const shot = async (name: string) => { if (shots) { mkdirSync(shots, { recursive: true }); await page.waitForTimeout(350); await page.screenshot({ path: join(shots, `${name}.png`), fullPage: true }) } }
const invoke = (channel: string, ...args: unknown[]) => page.evaluate(([c, a]) => (window as any).chesslab.invoke(c, ...(a as unknown[])), [channel, args] as const)
const go = async (hash: string) => { await page.evaluate((h) => { location.hash = h }, hash) }

const LOST = ['e2e4', 'e7e5', 'd1g4', 'g8f6', 'g4d7', 'b8d7', 'a2a3', 'f8c5']
const FINE = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5']
const BLACK = ['d2d4', 'g8f6', 'c2c4', 'g7g6', 'b1c3', 'f8g7']
const save = (i: number, moves: string[], playerColor: 'w' | 'b') => invoke('games:save', {
  id: `own-${i}`, createdAt: `2026-12-0${i % 9 + 1}T1${i % 10}:00:00Z`, updatedAt: `2026-12-0${i % 9 + 1}T1${i % 10}:30:00Z`, botId: 'pip', botName: 'Pip', botRating: 100, playerColor,
  startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', moves, result: '0-1', ending: 'You resigned', clock: null, timeLeft: null, assisted: false, evals: null
})

test.beforeAll(async () => {
  profile = mkdtempSync(join(tmpdir(), 'chesslab-double-'))
  const env = { ...process.env, CHESSLAB_USER_DATA: profile } as Record<string, string>
  delete env.ELECTRON_RUN_AS_NODE
  app = await launchApp(env)
  page = await app.firstWindow()
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()) })
  page.on('pageerror', (e) => problems.push(e.message))
  await invoke('placement:save', { at: '2026-12-01T10:00:00Z', rating: 800, puzzleRating: 800, known: [], missed: [] })
  for (let i = 0; i < 4; i++) await save(i, LOST, 'w')
  await page.reload()
})
test.afterAll(async () => { await app?.close(); rmSync(profile, { recursive: true, force: true }) })

test('with few games, the double says what it needs', async () => {
  await go('/play')
  await page.getByRole('button', { name: /^Your double/ }).click()
  await expect(page.getByText('It needs 6 more of your games')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Start game' })).toBeDisabled()
  await page.getByRole('link', { name: 'How to add them' }).click()
  await expect(page.getByRole('heading', { name: '6 more games to go' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Import games' })).toBeVisible()
  await shot('double-few')
})

test('it shows what it plays and which mistakes it repeats', async () => {
  test.setTimeout(120000)
  await save(4, FINE, 'w')
  for (let i = 5; i < 12; i++) await save(i, BLACK, 'b')
  await invoke('engine:review', 'own-0')
  await go('/play')
  await page.reload()
  await go('/double')
  await expect(page.getByTestId('double-how')).toContainText('It knows 12 of your games and plays at about')
  await expect(page.getByTestId('double-b')).toContainText('7 of 7 games')
  const repeat = page.getByTestId('repeat').filter({ hasText: '3. Qxd7+' })
  await expect(repeat).toContainText('You played it all 4 times you were there.')
  await shot('double')
})

test('it opens like the person, says so, and is never rated', async () => {
  await page.getByRole('link', { name: 'Play your double' }).click()
  await expect(page.getByText('Learned from 12 of your games.')).toBeVisible()
  await expect(page.getByText(/Plays at about \d+/)).toBeVisible()
  await shot('double-play')
  await page.getByRole('button', { name: 'Black', exact: true }).click()
  await page.getByRole('button', { name: 'Start game' }).click()
  await expect(page.getByRole('heading', { name: 'Game with your double' })).toBeVisible()
  await expect(page.getByTestId('moves').getByRole('button')).toHaveText(['e4'], { timeout: 20000 })
  await expect(page.getByText('From your games: you played this all 5 times you were here.')).toBeVisible()
  await expect(page.getByText('Games with your double are never rated')).toBeVisible()
  await shot('double-game')
})

test('a repeated mistake can be punished from the other side', async () => {
  await go('/double')
  await page.getByTestId('repeat').filter({ hasText: '3. Qxd7+' }).getByRole('button', { name: 'Punish it' }).click()
  await expect(page.getByRole('heading', { name: 'Punish your own mistake' })).toBeVisible()
  await expect(page.getByText('Your double just played 3. Qxd7+')).toBeVisible()
  await expect(page.getByTestId('moves').getByRole('button')).toHaveCount(5)
  await shot('double-punish')
  await page.getByRole('button', { name: 'Resign' }).click()
  await page.getByRole('button', { name: 'Yes, resign' }).click()
  await page.getByRole('link', { name: 'More about your double' }).click()
  await expect(page.getByRole('heading', { name: 'Your double', exact: true })).toBeVisible()
  expect(problems).toEqual([])
})
