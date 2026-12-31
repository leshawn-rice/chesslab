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
const save = (id: string, more: object) => page.evaluate(([id, startFen, more]) => (window as any).chesslab.invoke('games:save', {
  id, createdAt: new Date().toISOString(), updatedAt: '', botId: 'benny', botName: 'Benny', botRating: 700, playerColor: 'w', startFen, moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6'], result: '1-0', ending: 'Benny resigned',
  clock: null, timeLeft: null, assisted: false, evals: null, ...(more as object)
}), [id, START, more] as const)

test.beforeAll(async () => {
  profile = mkdtempSync(join(tmpdir(), 'chesslab-gauntlet-'))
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

test('starts from Play, with the opponent closest to the rating', async () => {
  await go('#/play')
  await expect(page.getByRole('group', { name: 'Opponent' }).getByText('Benny')).toHaveCount(0)
  await page.getByRole('link', { name: /^Gauntlet/ }).click()
  await expect(page.getByRole('heading', { name: 'Gauntlet', level: 1 })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Benny/ })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByTestId('opponent')).toContainText('Leaves pieces unprotected')
  await expect(page.getByRole('button', { name: /^Cleo.*Locked/ })).toBeVisible()
  await shot('gauntlet-start')
  await page.getByRole('button', { name: /^Cleo/ }).click()
  await expect(page.getByTestId('opponent')).toContainText('Beat Benny with both colors to play Cleo.')
  await expect(page.getByRole('button', { name: 'Start game' })).toHaveCount(0)
})

test('the opponent answers with an opening of its own, and then thinks for itself', async () => {
  await page.getByRole('button', { name: /^Benny/ }).click()
  await page.getByRole('group', { name: 'You play' }).getByRole('button', { name: 'Black' }).click()
  await expect(page.getByTestId('opponent')).toContainText('Italian Game')
  await page.getByRole('button', { name: 'Start game' }).click()
  await expect(page.getByRole('heading', { name: 'Game with Benny' })).toBeVisible()
  await expect(page.getByText('e4', { exact: true }).first()).toBeVisible({ timeout: 20000 })
  const answer = await page.evaluate(([startFen]) => (window as any).chesslab.invoke('bots:move', { botId: 'benny', startFen, moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5', 'e1g1', 'g8f6', 'd2d3', 'd7d6', 'b1c3', 'e8g8'], rating: 700 }), [START])
  expect(answer.uci).toMatch(/^[a-h][1-8][a-h][1-8]/)
  expect(answer.note).toBeUndefined()
})

test('a win with each color opens the next one', async () => {
  const id = (await page.evaluate(() => location.hash)).split('/').pop()!
  await go('#/gauntlet')
  await page.evaluate((id) => (window as any).chesslab.invoke('games:delete', id), id)
  await save('white', {})
  await page.reload()
  await expect(page.getByRole('button', { name: /^Benny.*Won with White/ })).toBeVisible()
  await expect(page.getByRole('group', { name: 'You play' }).getByRole('button', { name: 'Black' })).toHaveAttribute('aria-pressed', 'true')
  // Benny leaves a piece where it can be taken, and it is taken.
  await save('black', { playerColor: 'b', result: '0-1', moves: ['e2e4', 'e7e5', 'd1g4', 'd7d5', 'b1c3', 'c8g4'] })
  await go('#/game/black')
  await page.reload()
  await page.getByRole('link', { name: 'See how you did' }).click()
  await expect(page.getByTestId('gauntlet-standing')).toContainText('You have beaten Benny with both colors. Cleo is next.')
  await expect(page.getByTestId('gauntlet-report')).toContainText('and you punished it', { timeout: 60000 })
  await shot('gauntlet-report')
  await page.getByRole('link', { name: 'On to Cleo' }).click()
  await expect(page.getByRole('button', { name: /^Benny.*Beaten/ })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Start game' })).toBeVisible()
  await shot('gauntlet-next')
})

test('fits a small light window', async () => {
  await page.setViewportSize({ width: 900, height: 640 })
  await page.evaluate(() => { document.documentElement.dataset.theme = 'light' })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
  await shot('gauntlet-small')
  expect(problems).toEqual([])
})
