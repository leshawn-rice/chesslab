import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { Chess } from 'chess.js'

let app: ElectronApplication
let page: Page
let profile: string
const problems: string[] = []
const shots = process.env.CHESSLAB_SHOTS
const puzzles = JSON.parse(readFileSync('content/puzzles.json', 'utf8')) as Array<{ fen: string; moves: string[] }>
const shot = async (name: string) => { if (shots) { mkdirSync(shots, { recursive: true }); await page.waitForTimeout(350); await page.screenshot({ path: join(shots, `${name}.png`) }) } }
const move = async (from: string, to: string) => { await page.locator(`[data-square="${from}"]`).click(); await page.locator(`[data-square="${to}"]`).click() }
const fen = () => page.getByTestId('board').getAttribute('data-fen')

test.beforeAll(async () => {
  profile = mkdtempSync(join(tmpdir(), 'chesslab-practice-'))
  const env = { ...process.env, CHESSLAB_USER_DATA: profile } as Record<string, string>
  delete env.ELECTRON_RUN_AS_NODE
  app = await _electron.launch({ args: ['.'], env })
  page = await app.firstWindow()
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()) })
  page.on('pageerror', (e) => problems.push(e.message))
  // A lost game that Stockfish has not seen: White hangs the queen on move three.
  await page.evaluate((startFen) => (window as any).chesslab.invoke('games:save', {
    id: 'seed', createdAt: '2026-12-27T10:00:00Z', updatedAt: '', botId: 'pip', botName: 'Pip', botRating: 250, playerColor: 'w', startFen,
    moves: ['e2e4', 'e7e5', 'd1g4', 'g8f6', 'g4d7', 'b8d7', 'a2a3', 'f8c5'], result: '0-1', ending: 'You resigned', clock: null, timeLeft: null, assisted: false, evals: null
  }), new Chess().fen())
  await page.reload()
})
test.afterAll(async () => { await app?.close(); rmSync(profile, { recursive: true, force: true }) })

test('Practice studies a game by itself and names the weak spot', async () => {
  await page.getByRole('navigation').getByRole('link', { name: 'Practice' }).click()
  await expect(page.getByTestId('focus').first()).toContainText('Keeping pieces safe', { timeout: 30000 })
  await expect(page.getByText('Where you lose ground')).toBeVisible()
  await shot('practice')
})

test('a mistake from the game can be fixed, and is then done for the day', async () => {
  await page.getByRole('link', { name: 'Try them again' }).click()
  await expect(page.getByText(/You played Qxd7/)).toBeVisible()
  await move('g4', 'd7')
  await expect(page.getByText('That is not it.', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: 'Show answer' }).click()
  await expect(page.getByText(/was the strongest move/)).toBeVisible()
  await shot('practice-mistake')
})

test('a daily session runs puzzles after the mistakes', async () => {
  await page.getByRole('navigation').getByRole('link', { name: 'Practice' }).click()
  await page.getByRole('link', { name: 'Start', exact: true }).click()
  await expect(page.getByText('1 of 10')).toBeVisible()
  // The game's other mistakes may come first.
  while (!(await page.getByText(/^Chosen for/).isVisible())) {
    await page.getByRole('button', { name: 'Show answer' }).click()
    await page.getByRole('button', { name: 'Next' }).click()
    await expect(page.getByText(/^Chosen for|^From your game/)).toBeVisible()
  }
  let p: (typeof puzzles)[number] | undefined
  await expect.poll(async () => { const now = await fen(); p = puzzles.find((x) => { const g = new Chess(x.fen); g.move(x.moves[0]); return g.fen() === now }); return !!p }).toBe(true)
  for (let i = 1; i < p!.moves.length; i += 2) {
    const g = new Chess(p!.fen)
    p!.moves.slice(0, i).forEach((m) => g.move(m))
    await expect.poll(fen).toBe(g.fen())
    await move(p!.moves[i].slice(0, 2), p!.moves[i].slice(2, 4))
    if (p!.moves[i].length === 5) await page.getByRole('button', { name: 'Queen' }).click()
  }
  await expect(page.getByText('On the first try.')).toBeVisible()
  await shot('practice-puzzle')
  await page.getByRole('button', { name: 'Next' }).click()
  await expect(page.getByText(/^[2-9] of 10/)).toBeVisible()
  await page.getByRole('button', { name: 'Show solution' }).click()
  await expect(page.getByText(/will come back tomorrow/)).toBeVisible()
})

test('nothing was logged as an error', () => expect(problems).toEqual([]))
