import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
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

const drag = async (from: string, to: string) => {
  const [a, b] = [await page.locator(from).boundingBox(), await page.locator(to).boundingBox()]
  await page.mouse.move(a!.x + a!.width / 2, a!.y + a!.height / 2)
  await page.mouse.down()
  await page.mouse.move(b!.x + b!.width / 2, b!.y + b!.height / 2, { steps: 8 })
  await page.mouse.up()
}

test('a position can be built by hand, analyzed, and played', async () => {
  await nav('Analysis')
  await page.getByRole('link', { name: 'Set up a position or paste a game' }).click()
  await button('Clear').click()
  await expect(page.getByText('White needs a king.')).toBeVisible()
  await expect(button('Analyze')).toBeDisabled()
  await button('White king').click()
  await page.locator('[data-square="e1"]').click()
  await button('Black king').click()
  await page.locator('[data-square="e8"]').click()
  await drag('.palette [aria-label="White rook"]', '[data-square="h1"]')
  expect(await fen()).toBe('4k3/8/8/8/8/8/8/4K2R w - - 0 1')
  await button('Move').click()
  await page.getByLabel('White, short').check()
  await expect(page.getByLabel('White, long')).toBeDisabled()
  expect(await fen()).toBe('4k3/8/8/8/8/8/8/4K2R w K - 0 1')
  await drag('[data-square="h1"]', '[data-square="a1"]')
  expect(await fen()).toBe('4k3/8/8/8/8/8/8/R3K3 w - - 0 1')
  await drag('[data-square="a1"]', '.panel-head h2')
  expect(await fen()).toBe('4k3/8/8/8/8/8/8/4K3 w - - 0 1')
  await button('White queen').click()
  await page.locator('[data-square="d1"]').click()
  await shot('setup')
  await button('Analyze').click()
  await expect(page.getByRole('heading', { name: 'Custom position' })).toBeVisible()
  await expect(page.getByTestId('engine-line')).toHaveCount(3, { timeout: 20000 })
  await page.getByRole('link', { name: 'Set up a position or paste a game' }).click()
  expect(await fen()).toBe('4k3/8/8/8/8/8/8/3QK3 w - - 0 1')
  await button('Play a bot').click()
  await page.getByLabel('Opponent').selectOption('pip')
  await button('Start game').click()
  await expect(page.getByText('Started with White to move.')).toBeVisible()
  await move('d1', 'd6')
  await expect(page.getByTestId('moves').getByRole('button')).toHaveCount(2, { timeout: 15000 })
})

test('a pasted FEN or PGN is understood', async () => {
  await nav('Analysis')
  await page.getByRole('link', { name: 'Set up a position or paste a game' }).click()
  const box = page.getByLabel('Or paste a FEN or PGN')
  await box.fill('nonsense')
  await button('Load it').click()
  await expect(page.getByText('ChessLab could not read that', { exact: false })).toBeVisible()
  await box.fill('r3k2r/8/8/3pP3/8/8/8/R3K2R w KQkq d6 0 9')
  await button('Load it').click()
  expect(await fen()).toBe('r3k2r/8/8/3pP3/8/8/8/R3K2R w KQkq d6 0 9')
  await box.fill('[White "Ann"]\n[Black "Bo"]\n[Result "1-0"]\n\n1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# 1-0')
  await button('Load it').click()
  await button('Add to My games').click()
  await expect(page.getByTestId('game-row').filter({ hasText: 'Ann vs. Bo' })).toHaveCount(1)
  await nav('Analysis')
  await page.getByRole('link', { name: 'Set up a position or paste a game' }).click()
  await box.fill('1. d4 d5 2. c4')
  await button('Load it').click()
  await button('Analyze it').click()
  await expect(page.getByRole('heading', { name: 'Pasted game' })).toBeVisible()
  await expect(page.getByTestId('tree')).toContainText('1.d4d52.c4')
})

test('a backup can be saved, restored and undone', async () => {
  const file = join(profile, 'my-backup.json')
  await app.evaluate(({ dialog }, f) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: f })
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] })
  }, file)
  const names = () => page.evaluate(async () => ((await (window as any).chesslab.invoke('games:list')) as any[]).map((g) => g.id).sort())
  await nav('Settings')
  await button('Save a backup').click()
  await expect(page.getByText('Saved my-backup.json.')).toBeVisible()
  const before = await names()
  await page.evaluate(() => (window as any).chesslab.invoke('games:delete', 'seed'))
  await button('Light').click()
  await button('Choose a file').click()
  await expect(page.getByText(`and has ${before.length} games`, { exact: false })).toBeVisible()
  await page.getByRole('alertdialog').scrollIntoViewIfNeeded()
  await shot('backup')
  expect(await names()).not.toContain('seed')
  await button('Replace everything').click()
  await expect(page.getByText('Your backup is restored.', { exact: false })).toBeVisible()
  expect(await names()).toEqual(before)
  await expect(button('Dark')).toHaveAttribute('aria-pressed', 'true')
  await button('Undo the restore').click()
  await expect(page.getByText('Everything is back to how it was.')).toBeVisible()
  expect(await names()).toEqual(before.filter((x: string) => x !== 'seed'))
  await expect(button('Light')).toHaveAttribute('aria-pressed', 'true')
  await button('Dark').click()
  writeFileSync(file, '{"app":"ChessLab","format":1}')
  await button('Choose a file').click()
  await expect(page.getByText('That backup is damaged', { exact: false })).toBeVisible()
})

test('games can be searched, filtered and sorted', async () => {
  await nav('My games')
  const rows = page.getByTestId('game-row')
  await expect(rows.first()).toBeVisible()
  const all = await rows.count()
  await page.getByLabel('Search games').fill('ann')
  await expect(rows).toHaveCount(1)
  await expect(page.getByText(`1 of ${all} games`)).toBeVisible()
  await page.getByLabel('Search games').fill('')
  await page.getByLabel('Kind of game').selectOption('practice')
  await expect(rows.first()).toContainText('Custom position')
  await page.getByLabel('Result').selectOption('draw')
  await expect(page.getByText('No games match')).toBeVisible()
  await button('Clear the filters').click()
  await expect(rows).toHaveCount(all)
  await page.getByLabel('Sort').selectOption('longest')
  await shot('games')
})

test('a custom clock is used, and bots answer draw offers', async () => {
  await nav('Play')
  await page.getByRole('button', { name: /^Pip/ }).click()
  await button('Custom').click()
  await page.getByLabel('Minutes each').fill('2')
  await page.getByLabel('Seconds per move').fill('999')
  await page.getByLabel('Seconds per move').blur()
  await expect(page.getByLabel('Seconds per move')).toHaveValue('60')
  await shot('play-clock')
  await button('Start game').click()
  await expect(page.getByText('2:00')).toHaveCount(2)
  await expect(button('Draw')).toBeDisabled()
  await move('e2', 'e4')
  await expect(page.getByTestId('moves').getByRole('button')).toHaveCount(2, { timeout: 15000 })
  await button('Resign').click()
  await button('Yes, resign').click()
  // From set positions, because Pip's own first moves can be bad enough to want a draw at once.
  const resume = async (id: string, createdAt: string, moves: string[]) => {
    await page.evaluate((g) => (window as any).chesslab.invoke('games:save', {
      ...g, updatedAt: '', botId: 'pip', botName: 'Pip', botRating: 250, playerColor: 'w', startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      result: '*', ending: '', clock: null, timeLeft: null, assisted: false, evals: null
    }), { id, createdAt, moves })
    await page.reload()
    await nav('My games')
    await page.getByTestId('game-row').first().getByRole('link', { name: 'Resume' }).click()
    await button('Draw').click()
  }
  await resume('losing', '2026-12-29T09:00:00Z', ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'h5e5', 'c6e5'])
  await expect(page.getByText('Pip wants to play on.', { exact: false })).toBeVisible({ timeout: 15000 })
  await expect(button('Draw')).toBeDisabled()
  await shot('draw-offer')
  // A bot that is losing takes the draw.
  await resume('winning', '2026-12-29T10:00:00Z', ['e2e4', 'd7d5', 'e4d5', 'd8d5', 'b1c3', 'd5e6', 'f1e2', 'e6a2'])
  await expect(page.getByText('Pip accepted your draw offer.', { exact: false })).toBeVisible({ timeout: 15000 })
})

test('nothing went wrong in the window', () => { expect(problems).toEqual([]) })
