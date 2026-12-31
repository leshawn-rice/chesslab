import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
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
const square = (s: string) => page.locator(`[data-square="${s}"]`)
const move = async (from: string, to: string) => { await square(from).click(); await square(to).click() }
const nav = (name: string) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name, exact: true }).click()
const button = (name: string | RegExp) => page.getByRole('button', { name, exact: true })
const tree = () => page.getByTestId('tree')
const draw = async (from: string, to: string) => {
  const [a, b] = [(await square(from).boundingBox())!, (await square(to).boundingBox())!]
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2)
  await page.mouse.down({ button: 'right' })
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 4 })
  await page.mouse.up({ button: 'right' })
}

test.beforeAll(async () => {
  profile = mkdtempSync(join(tmpdir(), 'chesslab-notebooks-'))
  const env = { ...process.env, CHESSLAB_USER_DATA: profile } as Record<string, string>
  delete env.ELECTRON_RUN_AS_NODE
  app = await launchApp(env)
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

test('a chapter keeps moves, side lines, notes, signs and drawings', async () => {
  await nav('Notebooks')
  await button('My openings').click()
  await page.getByLabel('Title', { exact: true }).fill('First')
  await button('Create chapter').click()
  await expect(page.getByLabel('Chapter title')).toHaveValue('First')
  await expect(page.getByTestId('save-state')).toHaveText('All changes saved')
  await page.getByLabel('Your note on the starting position').fill('Fight for the center.')
  await move('e2', 'e4')
  await page.getByLabel('Your note on e4').fill('Opens lines {for} the bishop.')
  await button('Good move').click()
  await draw('f1', 'c4')
  await square('d5').click({ button: 'right' })
  await expect(button('Clear drawings')).toBeVisible()
  await move('e7', 'e5')
  await page.getByLabel('Chapter title').click()
  await page.getByLabel('Chapter title').fill('King’s pawn')
  await page.getByLabel('Chapter title').blur()
  await page.keyboard.press('ArrowLeft')
  await move('c7', 'c5')
  await expect(tree()).toContainText('Fight for the center.1.e4!Opens lines for the bishop. 1...e51...c5')
  await button('Delete from here').click()
  await expect(tree()).not.toContainText('c5')
  await button('Undo').click()
  await expect(tree()).toContainText('1...c5')
  await page.keyboard.press('ArrowLeft')
  await shot('notebook-chapter')
  // Leaving right away still saves.
  await expect(page.getByTestId('save-state')).toHaveText('All changes saved')
  await page.getByRole('link', { name: 'My openings' }).click()
  await page.getByRole('link', { name: 'King’s pawn' }).click()
  await expect(tree()).toContainText('Fight for the center.1.e4!Opens lines for the bishop. 1...e51...c5')
  await tree().getByRole('button', { name: 'e4' }).click()
  await expect(page.locator('[data-testid="board"] [data-arrow], [data-testid="board"] svg polygon, [data-testid="board"] svg marker').first()).toBeAttached()
  // The same drawing again takes it away.
  await draw('f1', 'c4')
  await square('d5').click({ button: 'right' })
  await expect(button('Clear drawings')).toHaveCount(0)
  await draw('f1', 'c4')
  await expect(button('Clear drawings')).toBeVisible()
  // The same from the keyboard: M on f1, and M again on c4.
  const press = async (...keys: string[]) => { for (const k of keys) await page.keyboard.press(k) }
  const says = page.getByTestId('board-says')
  await page.getByRole('heading', { level: 1 }).focus()
  await press('Shift+Tab')
  for (let i = 0; i < 60 && !(await page.getByRole('application').evaluate((e) => e === document.activeElement)); i++) await press('Shift+Tab')
  await press('ArrowRight', 'ArrowDown')
  await expect(says).toHaveText('f1, white bishop, green arrow to c4')
  await press('m', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowUp', 'ArrowUp', 'ArrowUp', 'm')
  await expect(says).toHaveText('green arrow from f1 to c4 removed')
  await expect(button('Clear drawings')).toHaveCount(0)
  await press('m', 'r', 'm')
  await expect(says).toHaveText('red mark on c4')
  await press('m', 'Escape')
  await expect(says).toHaveText('Drawing stopped')
  await press('m', 'm', 'm', 'r', 'm')
  await expect(button('Clear drawings')).toBeVisible()
  await button('Clear drawings').click()
  await draw('f1', 'c4')
})

test('the engine can add a line to a chapter', async () => {
  test.setTimeout(90000)
  const before = await tree().getByRole('button').count()
  await button('Engine').click()
  // The first line can be a single move that the chapter already has.
  await expect(page.locator('.engine-keep').first()).toHaveText(/(\S+ ){4}\S+/, { timeout: 30000 })
  await button('Add line 1 to the chapter').click()
  await expect.poll(() => tree().getByRole('button').count()).toBeGreaterThan(before + 1)
  await button('Undo').click()
  await expect(tree().getByRole('button')).toHaveCount(before)
  await button('Engine').click()
})

test('a notebook goes out as a PGN file and comes back the same', async () => {
  const file = join(profile, 'out.pgn')
  await app.evaluate(({ dialog }, filePath) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath }) }, file)
  await page.getByRole('link', { name: 'My openings' }).click()
  await button('Export PGN').click()
  await expect(page.getByText('Exported as out.pgn.')).toBeVisible()
  const text = readFileSync(file, 'utf8')
  expect(text).toContain('{Fight for the center.} 1. e4 $1 {[%cal Gf1c4] Opens lines for the bishop.} 1... e5 (1... c5) *')
  await button('New chapter').click()
  await button('A PGN').click()
  await page.getByTestId('notebook-file').setInputFiles({ name: 'x.pgn', mimeType: 'text/plain', buffer: Buffer.from(`${text}\n\n[White "Bad"]\n[Black "Game"]\n\n1. e4 Ke4 *\n`) })
  await expect(page.getByText('Added 1 chapter. ChessLab could not read 1 game, and left it out.')).toBeVisible()
  await expect(page.getByTestId('chapter')).toHaveCount(2)
  await button('Export PGN').click()
  await expect.poll(() => { const all = readFileSync(file, 'utf8').split('[Event ').slice(1); return all.length === 2 && all[0].trim() === all[1].trim() }).toBe(true)
  await page.getByRole('button', { name: 'Delete King’s pawn' }).last().click()
  await button('Delete').click()
  await expect(page.getByTestId('chapter')).toHaveCount(1)
})

test('a chapter is renamed in the list, and a PGN with one game opens as a chapter with the title given', async () => {
  await page.getByRole('button', { name: 'Rename King’s pawn' }).click()
  await page.getByLabel('New title').fill('King’s pawn game')
  await button('Rename').click()
  await expect(page.getByRole('link', { name: 'King’s pawn game' })).toBeVisible()
  await button('New chapter').click()
  await shot('notebook-new')
  await page.getByLabel('Title', { exact: true }).fill('Pasted')
  await button('A PGN').click()
  await page.getByLabel('Paste a PGN').fill('1. d4 d5 2. c4 *')
  await button('Create chapter').click()
  await expect(page.getByLabel('Chapter title')).toHaveValue('Pasted')
  await expect(tree()).toContainText('c4')
  await page.getByRole('link', { name: 'My openings' }).click()
  await button('Delete Pasted').click()
  await button('Delete').click()
  await expect(page.getByTestId('chapter')).toHaveCount(1)
})

test('a review, a lesson, a puzzle and the analysis board can be added', async () => {
  test.setTimeout(150000)
  const add = async (title: RegExp) => {
    await button('Add to a notebook').click()
    await expect(page.getByLabel('Chapter title')).toHaveValue(title)
    await button('Add chapter').click()
    await expect(page.getByText('Added to My openings.')).toBeVisible()
  }
  await nav('My games')
  await page.getByRole('link', { name: 'Review' }).click()
  await expect(page.getByTestId('accuracy')).not.toBeEmpty({ timeout: 90000 })
  await add(/Game with Pip/)
  await page.getByRole('link', { name: 'Open it' }).click()
  await expect(tree()).toContainText('Qxd7+??')
  await shot('notebook-review')
  await button('More').click()
  await page.getByRole('link', { name: 'Open the game review' }).click()
  await expect(page.getByTestId('accuracy')).toBeVisible()
  await nav('Lessons')
  await page.getByRole('link', { name: /First Moves/ }).click()
  await page.locator('a[href*="/lesson/"]').first().click()
  await add(/step 1|\w/)
  await nav('Puzzles')
  await button('Show solution').click()
  await expect(page.getByTestId('why')).toBeVisible({ timeout: 20000 })
  await add(/^Puzzle: /)
  await nav('Analysis')
  await move('d2', 'd4')
  await add(/New analysis/)
  await nav('Notebooks')
  await expect(page.getByTestId('notebook')).toContainText('5 chapters')
  await page.getByTestId('notebook').click()
  await shot('notebook')
  await page.getByRole('button', { name: 'Move New analysis up' }).click()
  await expect(page.getByTestId('chapter').nth(3)).toContainText('New analysis')
})

for (const how of ['its window', 'the app']) test(`closing ${how} right after a change keeps the change, and leaves nothing running`, async () => {
  test.setTimeout(120000)
  const own = mkdtempSync(join(tmpdir(), 'chesslab-closing-')), env = { ...process.env, CHESSLAB_USER_DATA: own } as Record<string, string>
  delete env.ELECTRON_RUN_AS_NODE
  const open = async () => { const a = await launchApp(env), p = await a.firstWindow(); await expect(p.getByRole('navigation')).toBeVisible({ timeout: 30000 }); return { a, p } }
  let { a, p } = await open()
  try {
    await p.evaluate(async () => {
      const c = (window as any).chesslab
      await c.invoke('notebooks:change', { do: 'create', id: 'n', name: 'N' })
      await c.invoke('notebooks:change', { do: 'add', notebook: 'n', id: 'c', draft: { title: 'C', pgn: '*', flipped: false } })
      location.hash = '#/notebooks/n/c'
    })
    await p.getByLabel('Your note on the starting position').fill('Kept?')
    const main = a.process(), ended = new Promise((r) => main.once('exit', r))
    await a.evaluate(({ BrowserWindow, app }, window) => { if (window) BrowserWindow.getAllWindows()[0].close(); else app.quit() }, how === 'its window').catch(() => {})
    // An error about the closed database once kept it running, and then ChessLab could not be opened again.
    const stuck = await Promise.race([ended.then(() => false), new Promise((r) => setTimeout(() => r(true), 40000))])
    if (stuck) main.kill()
    expect(stuck).toBe(false)
    ;({ a, p } = await open())
    expect(await p.evaluate(() => (window as any).chesslab.invoke('notebooks:chapter', 'c').then((c: any) => c.pgn))).toContain('Kept?')
  } finally { await a.close().catch(() => {}); rmSync(own, { recursive: true, force: true }) }
})

test('nothing was logged as an error', () => { expect(problems).toEqual([]) })
