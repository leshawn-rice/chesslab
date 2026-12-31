import { createServer, type Server } from 'node:http'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { launchApp } from './launch'

// Players, games and ratings here are made up, and a server on this computer stands in for the chess sites.
let app: ElectronApplication
let page: Page
let profile: string
let server: Server
let mode: 'ok' | 'slow' | 'limit' = 'ok'
const asked: Array<{ url: string; agent: string; cookie?: string }> = []
const problems: string[] = []
const shots = process.env.CHESSLAB_SHOTS
const shot = async (name: string) => { if (shots) { mkdirSync(shots, { recursive: true }); await page.waitForTimeout(350); await page.screenshot({ path: join(shots, `${name}.png`), fullPage: true }) } }
const button = (name: string) => page.getByRole('button', { name, exact: true })

/** Three pawns promote, and White ends it with checkmate. */
const LONG = '1. h4 g5 2. hxg5 h6 3. gxh6 a5 4. h7 a4 5. hxg8=Q a3 6. Qg3 axb2 7. f3 bxa1=Q 8. Qf2 d5 9. g4 Qxb1 10. a4 Qdd6 11. a5 Qg3 12. a6 Qxf2+ 13. Kxf2 Rxh1 14. axb7 Rxg1 15. bxc8=Q# 1-0'
const pgn = (moves: string, o: { white?: string; black?: string; day?: string; result?: string } = {}) => `[Event "Live Chess"]
[Site "Chess.com"]
[Date "${o.day ?? '2026.12.20'}"]
[White "${o.white ?? 'PawnStormer'}"]
[Black "${o.black ?? 'QuietKnight'}"]
[Result "${o.result ?? '0-1'}"]
[WhiteElo "512"]
[BlackElo "${490 + Number((o.day ?? '20').slice(-2))}"]
[TimeControl "900+10"]
[Termination "QuietKnight won by resignation"]

${moves}
`

test.beforeAll(async () => {
  server = createServer((req, res) => {
    const url = req.url!
    asked.push({ url, agent: String(req.headers['user-agent']), cookie: req.headers.cookie })
    const send = (body: unknown, status = 200) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)) }
    if (mode === 'limit') return send({}, 429)
    if (/nobody/.test(url)) return send({ code: 0 }, 404)
    const month = new Date().toISOString().slice(0, 7).replace('-', '/')
    if (url.endsWith('/stats')) return send({ chess_rapid: { last: { rating: 512 }, best: { rating: 540 }, record: { win: 20, loss: 22, draw: 1 } }, chess_blitz: { last: { rating: 430 }, record: { win: 3, loss: 9, draw: 0 } } })
    if (url.endsWith('/archives')) return send({ archives: [`https://api.chess.com/pub/player/quietknight/games/${month}`] })
    if (url.includes('/pub/')) return send({ games: ['1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 0-1', '1. d4 d5 2. c4 e6 0-1', '1. e4 c5 2. Nf3 d6 0-1'].map((m, i) => ({ rules: 'chess', end_time: Math.floor(Date.now() / 1000) - 60 + i, pgn: pgn(m, { day: `2026.12.1${i}` }) })) })
    if (url.includes('rating-history')) return send([{ name: 'Rapid', points: [[2026, 9, 1, 1400], [2026, 10, 1, 1460], [2026, 11, 1, 1480]] }])
    if (url.includes('/api/user/')) return send({ perfs: { rapid: { games: 40, rating: 1480 } } })
    res.writeHead(200, { 'Content-Type': 'application/x-chess-pgn' })
    res.write(pgn('1. c4 c5 1-0', { white: 'quiet_k', black: 'OtherOne', result: '1-0' }).replace('Chess.com', 'https://lichess.org/AbCdEf12').replace('[Date', '[UTCDate "2026.12.21"]\n[UTCTime "10:00:00"]\n[Date') + '\n\n[Event "')
    if (mode !== 'slow') res.end('Rated game"]\n[Site "https://lichess.org/AbCdEf34"]\n[White "quiet_k"]\n[Black "Third"]\n[Result "1-0"]\n\n1. e4 e6 1-0\n')
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  profile = mkdtempSync(join(tmpdir(), 'chesslab-import-'))
  const env = { ...process.env, CHESSLAB_USER_DATA: profile, CHESSLAB_SITES: `http://127.0.0.1:${(server.address() as AddressInfo).port}` } as Record<string, string>
  delete env.ELECTRON_RUN_AS_NODE
  app = await launchApp(env)
  page = await app.firstWindow()
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()) })
  page.on('pageerror', (e) => problems.push(e.message))
  await page.getByRole('navigation').getByRole('link', { name: 'My games', exact: true }).click()
})
test.afterAll(async () => { await app?.close(); server?.closeAllConnections(); server?.close(); rmSync(profile, { recursive: true, force: true }) })

test('a pasted game is imported, and reviewed from the side of the person', async () => {
  test.setTimeout(120_000)
  await page.getByRole('link', { name: 'Import games' }).first().click()
  await expect(page.getByRole('heading', { name: 'Import games' })).toBeVisible()
  expect(asked).toEqual([])
  await button('File or text').click()
  await page.getByLabel('Or paste a PGN').fill(pgn(LONG, { result: '1-0' }))
  await button('Import').click()
  await expect(page.getByText('1 game added')).toBeVisible()
  await expect(page.getByText('Which player are you?')).toBeVisible()
  await shot('import-who')
  await button('QuietKnight').click()
  await expect(page.getByText('Which player are you?')).toHaveCount(0)
  await expect(page.getByRole('group', { name: 'Your side in PawnStormer vs. QuietKnight' }).getByRole('button', { name: 'Black' })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('link', { name: 'Review with coach' }).click()
  await expect(page.getByRole('heading', { name: 'PawnStormer vs. QuietKnight' })).toBeVisible()
  await expect(page.getByTestId('accuracy')).toContainText('%', { timeout: 90_000 })
  await expect(page.getByRole('region', { name: 'Game summary' })).toContainText('You')
  await expect(page.getByRole('region', { name: 'Game summary' })).toContainText('PawnStormer')
  await expect(page.getByText('White 512, Black 510')).toBeVisible()
  await expect(button('Black')).toHaveAttribute('aria-pressed', 'true')
  await shot('import-review')
  await button('White').click()
  await expect(page.getByRole('region', { name: 'Game summary' })).toContainText('QuietKnight')
  await button('Black').click()
  await expect(page.getByRole('region', { name: 'Game summary' })).toContainText('PawnStormer')
})

test('a review can be made again with a deeper look', async () => {
  test.setTimeout(120_000)
  const review = page.url()
  const set = async (label: string) => { await page.getByRole('navigation').getByRole('link', { name: 'Settings' }).click(); await page.getByRole('navigation', { name: 'Settings sections' }).getByRole('link', { name: 'Analysis' }).click(); await page.getByRole('group', { name: 'Analysis of game reviews' }).getByRole('button', { name: label }).click(); await page.waitForTimeout(200) }
  // The review was normal, so a fast look offers nothing better.
  await set('Fast')
  await page.goto(review)
  await expect(page.getByTestId('accuracy')).toContainText('%')
  await expect(page.getByRole('button', { name: /^Check the game again/ })).toHaveCount(0)
  await set('Deep')
  await page.goto(review)
  await expect(page.getByText('This review is normal.')).toBeVisible()
  await shot('review-again')
  await page.getByRole('button', { name: 'Check the game again with deep analysis' }).click()
  await expect(page.getByText('Stockfish is checking every move again.')).toBeVisible()
  // It goes on in the background when the person leaves the page.
  await set('Normal')
  await page.goto(review)
  await expect.poll(() => page.evaluate(() => (window as any).chesslab.invoke('games:list').then((g: { quality?: string }[]) => g[0].quality)), { timeout: 100_000 }).toBe('deep')
})

test('files can be chosen or dropped, with copies and broken games left out', async () => {
  const file = join(profile, 'games.pgn')
  writeFileSync(file, [pgn(LONG, { result: '1-0' }), pgn('1. e4 Ke4 0-1', { white: 'Broken' }), pgn('1. b3 b6 1/2-1/2', { result: '1/2-1/2', day: '2026.12.05' })].join('\n'))
  await app.evaluate(({ dialog }, f) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] }) }, file)
  await page.getByRole('link', { name: 'My games' }).first().click()
  await page.getByRole('link', { name: 'Import games' }).click()
  await button('File or text').click()
  await button('Choose files').click()
  await expect(page.getByText('1 game was here already.')).toBeVisible()
  await page.getByText('1 game could not be read').click()
  await expect(page.getByText('Broken vs. QuietKnight', { exact: false })).toBeVisible()
  const data = await page.evaluateHandle((text) => { const d = new DataTransfer(); d.items.add(new File([text], 'more.pgn')); return d }, pgn('1. g3 g6 0-1', { day: '2026.12.06' }))
  await button('Import more').click()
  await page.locator('main').dispatchEvent('drop', { dataTransfer: data })
  await expect(page.getByText('1 game added')).toBeVisible()
  await expect(page.getByText('here already')).toHaveCount(0)
  await button('Undo this import').click()
  await expect(page.getByText('The import was undone.')).toBeVisible()
  expect(await page.evaluate(() => (window as any).chesslab.invoke('games:list').then((g: unknown[]) => g.length))).toBe(2)
})

test('games and ratings come from Chess.com and Lichess, only when asked', async () => {
  test.skip(!!process.env.CHESSLAB_EXE, 'A finished ChessLab only talks to the real sites, which tests should leave alone.')
  expect(asked).toEqual([])
  await button('Chess.com').click()
  await page.getByLabel('Chess.com username').fill('nobody')
  // Choosing how far back does not go online by itself.
  await button('Last month').click()
  await button('Last 3 months').click()
  expect(asked).toEqual([])
  await button('Get my games').click()
  await expect(page.getByRole('alert')).toContainText('no player with that username')
  await expect(page.getByLabel('Chess.com username')).toBeFocused()
  await page.getByLabel('Chess.com username').fill('QuietKnight')
  await button('Get my games').click()
  await expect(page.getByText('3 games added')).toBeVisible()
  await shot('import-result')
  await expect(page.getByTestId('ratings-chesscom')).toContainText('Rapid51243 games, best 540')
  await expect(page.getByText('From the games you imported.')).toBeVisible()
  await button('Import more').click()
  await button('Get my games').click()
  await expect(page.getByText('No new games')).toBeVisible()

  await button('Import more').click()
  await button('Lichess').click()
  await page.getByLabel('Lichess username').fill('quiet_k')
  await button('Get my games').click()
  await expect(page.getByText('2 games added')).toBeVisible()
  await expect(page.getByTestId('ratings-lichess')).toContainText('1480')
  await expect(page.getByText('Rapid, Dec 1, 2026: 1480')).toBeVisible()
  expect(asked.every((a) => a.agent === 'ChessLab' && !a.cookie)).toBe(true)
  await button('Import more').click()
  await shot('import-sites')

  mode = 'slow'
  await button('Get my games').click()
  await expect(button('Stop')).toBeVisible()
  // A backup cannot be restored in the middle of an import, which would mix two sets of games.
  for (const what of ['backup:restore', 'backup:undo']) expect(await page.evaluate((c) => (window as any).chesslab.invoke(c).then(() => '', (e: Error) => e.message), what)).toContain('still importing')
  await button('Stop').click()
  await expect(page.getByText('You stopped the download.', { exact: false })).toBeVisible()
  mode = 'limit'
  await button('Import more').click()
  await button('Get my games').click()
  await expect(page.getByRole('alert')).toContainText('asked ChessLab to slow down')
  mode = 'ok'
})

test('a site rating can set the starting level, and games can be filtered by site', async () => {
  test.skip(!!process.env.CHESSLAB_EXE, 'A finished ChessLab only talks to the real sites, which tests should leave alone.')
  await button('Start at 512').click()
  await expect(page.getByText('Your ChessLab rating now starts at 512.')).toBeVisible()
  await page.getByRole('link', { name: 'My games' }).first().click()
  await page.getByLabel('Kind of game').selectOption('lichess')
  await expect(page.getByTestId('game-row')).toHaveCount(2)
  await expect(page.getByTestId('game-row').first()).toContainText('Won')
  await page.getByLabel('Kind of game').selectOption('chesscom')
  await page.getByLabel('Result').selectOption('won')
  await expect(page.getByTestId('game-row').first()).toContainText('Chess.com, Rapid')
  await shot('import-list')
  await page.getByRole('navigation').getByRole('link', { name: 'Home', exact: true }).click()
  await expect(page.getByText('512').first()).toBeVisible()
})

test('no errors in the window', () => expect(problems).toEqual([]))
