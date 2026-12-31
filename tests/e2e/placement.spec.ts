import { mkdirSync, mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { launchApp } from './launch'
import { startingAt, type LibraryPuzzle } from './library'
import { Chess } from 'chess.js'
import { QUESTIONS } from '../../src/shared/placement'

let app: ElectronApplication
let page: Page
let profile: string
const problems: string[] = []
const shots = process.env.CHESSLAB_SHOTS
const shot = async (name: string) => { if (shots) { mkdirSync(shots, { recursive: true }); await page.waitForTimeout(350); await page.screenshot({ path: join(shots, `${name}.png`) }) } }
const fen = () => page.getByTestId('board').getAttribute('data-fen')

test.beforeAll(async () => {
  profile = mkdtempSync(join(tmpdir(), 'chesslab-placement-'))
  const env = { ...process.env, CHESSLAB_USER_DATA: profile } as Record<string, string>
  delete env.ELECTRON_RUN_AS_NODE
  app = await launchApp(env)
  page = await app.firstWindow()
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()) })
  page.on('pageerror', (e) => problems.push(e.message))
})
test.afterAll(async () => { await app?.close(); rmSync(profile, { recursive: true, force: true }) })

test('a new person is placed by questions and puzzles', async () => {
  test.setTimeout(90000)
  // Made before the clock of the first check runs, because this takes seconds on a busy computer.
  startingAt(null)
  await page.getByRole('button', { name: /I play now and then/ }).click()
  await shot('placement-start')
  await page.getByRole('button', { name: 'Continue' }).click()
  for (const [i, q] of QUESTIONS.entries()) {
    await expect(page.getByText(q.prompt)).toBeVisible()
    if (i === 5) await shot('placement-rules')
    // Unsure about en passant, sure about the rest.
    await page.getByRole('button', { name: i === 6 ? 'I’m not sure' : q.options[q.answer], exact: true }).click()
  }
  for (let n = 1; n <= 6; n++) {
    await expect(page.getByRole('heading', { name: `Puzzle ${n} of 6` })).toBeVisible()
    let p: LibraryPuzzle | undefined
    await expect.poll(async () => { const now = await fen(); p = startingAt(now); return !!p }).toBe(true)
    if (n === 2) { await page.getByRole('button', { name: 'I don’t see it' }).click(); continue }
    for (let i = 1; i < p!.moves.length; i += 2) {
      const g = new Chess(p!.fen)
      p!.moves.slice(0, i).forEach((m) => g.move(m))
      await expect.poll(fen).toBe(g.fen())
      for (const s of [p!.moves[i].slice(0, 2), p!.moves[i].slice(2, 4)]) await page.locator(`[data-square="${s}"]`).click()
      if (p!.moves[i].length === 5) await page.getByRole('button', { name: 'Queen' }).click()
    }
  }
  // From 1100: +250 -200 +150 +120 +100 +80, less the gap between puzzles and games.
  await expect(page.getByRole('heading', { name: 'Your starting rating is 1400' })).toBeVisible()
  await shot('placement-done')
})

test('the result points Home, lessons and the first game at the right place', async () => {
  await page.getByRole('link', { name: 'Go to Home' }).click()
  await expect(page.getByRole('heading', { name: 'Three special moves' })).toBeVisible()
  await page.getByRole('navigation').getByRole('link', { name: 'Lessons' }).click()
  await page.getByRole('link', { name: /First Moves/ }).click()
  // All of the course except the special moves.
  const lessons = readFileSync('content/courses/first-moves.yaml', 'utf8').match(/^  - id: /gm)!.length
  await expect(page.getByText('You know this')).toHaveCount(lessons - 1)
  await shot('placement-course')
  await page.getByRole('navigation').getByRole('link', { name: 'Puzzles' }).click()
  await expect(page.getByTestId('puzzle-rating')).toHaveText('1600')
  await page.getByRole('navigation').getByRole('link', { name: 'Play', exact: true }).click()
  await expect(page.getByRole('button', { name: /Maia/ }).first()).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText('1400', { exact: true }).first()).toBeVisible()
})

test('it can be retaken from Settings, and canceling changes nothing', async () => {
  await page.getByRole('navigation').getByRole('link', { name: 'Settings' }).click()
  await page.getByRole('link', { name: 'Progress and backup' }).click()
  await page.getByRole('link', { name: 'Take it again' }).click()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(page.getByRole('heading', { name: 'Three special moves' })).toBeVisible()
})

test('nothing was logged as an error', () => expect(problems).toEqual([]))
