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
  await page.getByLabel('Line title').fill('Back rank')
  await button('Add line').click()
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
  await page.getByRole('link', { name: 'Change it in My playbook' }).click()
  await expect(page.getByLabel('What to do')).toHaveValue('Mate in one move.')
  await expect(page.getByLabel('Hints, one on each line')).toHaveValue('Look at the last row.\nThe pawns are in the way of the king.')
  const file = join(profile, 'out.pgn')
  await app.evaluate(({ dialog }, filePath) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath }) }, file)
  await button('More').click()
  await button('Export PGN').click()
  await expect(page.getByText('Exported as out.pgn.')).toBeVisible()
  expect(readFileSync(file, 'utf8')).toContain('[ExerciseHintB "The pawns are in the way of the king."]')
})

test('a later position gets a chapter of its own, and an exercise can be removed', async () => {
  await move('e1', 'e2')
  await button('Exercise').click()
  await button('Make an exercise from here').click()
  await expect(page.getByLabel('Line title')).toHaveValue('Back rank, after Ke2')
  await expect(page.getByRole('region', { name: 'Exercise' }).getByRole('button', { name: 'Black' })).toHaveAttribute('aria-pressed', 'true')
  await button('Remove the exercise').click()
  await expect(button('Make this an exercise')).toBeVisible()
  await go('/practice/positions?kind=mine')
  await expect(page.getByRole('group', { name: 'Positions' }).getByRole('button')).toHaveCount(1)
  expect(problems).toEqual([])
})

const REPERTOIRE = `{We start with e4.} 1. e4 {We take the center.} 1... Nf6 {The knight attacks e4. If e4-e5, it moves on, and ...d7-d6 comes next.} (1... e5 2. Nf3 {Attacks the pawn.} (2. Bc4) 2... Nc6) 2. Nc3 {Not e5.} 2... d5 {Black hits the center.} 3. exd5 *`

test('a chapter is practiced like a lesson, against the coach and its own moves', async () => {
  await page.evaluate(async (pgn) => {
    const c = (window as any).chesslab
    await c.invoke('notebooks:change', { do: 'create', id: 'rep', name: 'My e4' })
    await c.invoke('notebooks:change', { do: 'add', notebook: 'rep', id: 'line', draft: { title: 'Alekhine Defense', pgn, flipped: false } })
    location.hash = '#/notebooks/rep/line'
  }, REPERTOIRE)
  await shot('chapter-start')
  await button('Practice this line').click()
  const progress = page.getByRole('progressbar', { name: 'Your progress' }), coach = page.getByRole('region', { name: 'Coach' })
  await expect(progress).toHaveAttribute('aria-valuetext', 'Move 1 of 3')
  // A note that names the move to find waits for it.
  await expect(coach).not.toContainText('We start with e4.')
  await expect(page.getByLabel('Variation 1 of 3').locator('option')).toHaveText(['Main line', 'With 1... e5', 'Variation 3'])
  await move('e2', 'e4')
  await expect(coach).toContainText('We start with e4.')
  await expect(coach).toContainText('We take the center.')
  await expect(coach).toContainText('The knight attacks e4.')
  await expect(coach).not.toContainText('Not e5.')
  await shot('chapter-practice')
  // Anything the chapter does not have is wrong, even a good move.
  await move('e4', 'e5')
  await expect(page.getByText('e5 is wrong here')).toBeVisible()
  await expect(progress.locator('.miss')).toHaveCount(1)
  await expect(page.locator('[data-square="e4"] [data-piece], [data-square="e4"] svg').first()).toBeAttached()
  await shot('chapter-wrong')
  await button('Show me').click()
  await expect(page.getByText('Your line plays Nc3')).toBeVisible()
  await move('b1', 'c3')
  await expect(coach).toContainText('Black hits the center.')
  await move('e4', 'd5')
  await expect(page.getByText('Variation complete')).toBeVisible()
  await expect(page.getByText('You missed 1 of 3 moves: Nc3. You have finished 1 of 3 variations.')).toBeVisible()
  await shot('chapter-complete')
  // The next line has the other reply, and either of the chapter's answers to it is right.
  await button('Next variation').click()
  await move('e2', 'e4')
  await expect(page.getByTestId('board').locator('[data-square="e5"] svg')).toBeAttached()
  await move('f1', 'c4')
  await expect(page.getByText('Every move was right. You have finished 2 of 3 variations.')).toBeVisible()
  await button('Play on against the coach').click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Alekhine Defense')
  await expect(page.getByText('The line is over. Now use your position.')).toBeVisible()
  // With Black, the coach begins.
  await go('/notebooks/rep/line/practice')
  await button('Play Black').click()
  await expect(coach).toContainText('We take the center.')
  await expect(page.getByLabel('Variation 1 of 3').locator('option', { hasText: 'done' })).toHaveCount(0)
  await move('e7', 'e5')
  await expect(coach).toContainText('Attacks the pawn.')
  expect(problems).toEqual([])
})

test('an exercise that follows its chapter counts as played after a line, and a side without moves says so', async () => {
  await page.evaluate(async () => {
    const c = (window as any).chesslab
    await c.invoke('notebooks:change', { do: 'add', notebook: 'rep', id: 'short', draft: { title: 'One move', pgn: '[ExerciseGoal "play"]\n[ExerciseSide "white"]\n\n1. e4 *\n', flipped: false } })
    location.hash = '#/practice/positions?kind=mine'
  })
  const row = page.getByRole('group', { name: 'Positions' }).getByRole('button', { name: /One move/ })
  await expect(row).toContainText('Follow the line')
  await expect(row).not.toContainText('Played')
  await row.click()
  await page.getByRole('link', { name: 'Practice this line' }).click()
  await button('Play Black').click()
  await expect(page.getByText('This line has no moves for Black to practice')).toBeVisible()
  await button('Play White').click()
  await move('e2', 'e4')
  await expect(page.getByText('Every move was right.')).toBeVisible()
  await expect(page.getByText('Line complete')).toBeVisible()
  await go('/practice/positions?kind=mine')
  await expect(row).toContainText('Played')
  // A line that stops before a mistake says why.
  await page.evaluate(async () => {
    await (window as any).chesslab.invoke('notebooks:change', { do: 'add', notebook: 'rep', id: 'cut', draft: { title: 'A cut line', pgn: '1. e4 e5 2. Ke2?? Nc6 *', flipped: false } })
    location.hash = '#/notebooks/rep/cut/practice'
  })
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('A cut line')
  await move('e2', 'e4')
  await expect(page.getByText('Your line marks the next move as a mistake, so practice stops here.')).toBeVisible()
  expect(problems).toEqual([])
})
