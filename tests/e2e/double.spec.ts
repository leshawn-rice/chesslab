import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { launchApp } from './launch'

let app: ElectronApplication
let page: Page
let profile: string
let server: Server
let asked = 0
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

// A server on this computer stands in for Lichess. The player and the games are made up.
const theirs = Array.from({ length: 12 }, (_, i) => `[Event "Rated game"]
[Site "https://lichess.org/AbCdE${100 + i}"]
[White "${i < 8 ? 'BoldRook' : 'Third'}"]
[Black "${i < 8 ? 'Third' : 'BoldRook'}"]
[Result "${i % 2 ? '1-0' : '0-1'}"]
[UTCDate "2026.12.${10 + i}"]
[UTCTime "10:00:00"]
[WhiteElo "1450"]
[BlackElo "1450"]

${i < 8 ? '1. b3 e5 2. Bb2 Nc6' : '1. e4 c6 2. d4 d5'} ${i % 2 ? '1-0' : '0-1'}
`).join('\n')

test.beforeAll(async () => {
  server = createServer((req, res) => {
    asked++
    if (/nobody/.test(req.url!)) { res.writeHead(404); return res.end('{}') }
    res.writeHead(200)
    res.end(req.url!.includes('rating-history') ? '[]' : req.url!.includes('/api/user/') ? '{"perfs":{}}' : theirs)
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  profile = mkdtempSync(join(tmpdir(), 'chesslab-double-'))
  const env = { ...process.env, CHESSLAB_USER_DATA: profile, CHESSLAB_SITES: `http://127.0.0.1:${(server.address() as AddressInfo).port}` } as Record<string, string>
  delete env.ELECTRON_RUN_AS_NODE
  app = await launchApp(env)
  page = await app.firstWindow()
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()) })
  page.on('pageerror', (e) => problems.push(e.message))
  await invoke('placement:save', { at: '2026-12-01T10:00:00Z', rating: 800, puzzleRating: 800, known: [], missed: [] })
  for (let i = 0; i < 4; i++) await save(i, LOST, 'w')
  await page.reload()
})
test.afterAll(async () => { await app?.close(); server?.close(); rmSync(profile, { recursive: true, force: true }) })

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
})

test('another player can be copied from Lichess, without touching my own games', async () => {
  test.skip(!!process.env.CHESSLAB_EXE, 'A finished ChessLab only talks to the real sites, which tests should leave alone.')
  await invoke('settings:set', 'offline', 'on')
  await expect(invoke('rivals:fetch', { site: 'lichess', username: 'boldrook', days: 90 })).rejects.toThrow(/internet/i)
  expect(asked).toBe(0)
  await invoke('settings:set', 'offline', 'off')
  const mine = (await invoke('games:list') as unknown[]).length
  await go('/play')
  await page.getByRole('link', { name: 'Copy a player' }).click()
  await page.getByRole('button', { name: 'Lichess', exact: true }).click()
  await page.getByLabel('Their Lichess username').fill('nobody')
  await page.getByRole('button', { name: 'Get their games' }).click()
  await expect(page.getByRole('alert')).toContainText('no player with that username')
  await page.getByLabel('Their Lichess username').fill('boldrook')
  await shot('copy-new')
  await page.getByRole('button', { name: 'Get their games' }).click()
  await expect(page.getByRole('heading', { name: 'BoldRook', exact: true })).toBeVisible()
  await expect(page.getByTestId('double-how')).toContainText('It knows 12 of their games and plays at about 1300')
  await expect(page.getByTestId('double-w')).toContainText('scored 50%')
  await shot('copy-player')
  expect((await invoke('games:list') as unknown[]).length).toBe(mine)
  await page.getByRole('link', { name: 'Play BoldRook' }).click()
  await expect(page.getByText('Learned from 12 of their games.')).toBeVisible()
  await page.getByRole('button', { name: 'Black', exact: true }).click()
  await shot('copy-play')
  await page.getByRole('button', { name: 'Start game' }).click()
  await expect(page.getByTestId('moves').getByRole('button')).toHaveText(['b3'], { timeout: 20000 })
  await expect(page.getByText('From their games: BoldRook played this all 8 times they were here.')).toBeVisible()
  await expect(page.getByText('Games with a copy of BoldRook are never rated')).toBeVisible()
  await shot('copy-game')
})

test('players in a file can be copied too, and removed again', async () => {
  await go('/double/new')
  await page.getByRole('button', { name: 'File or text' }).click()
  await page.getByLabel('Or paste their games').fill(theirs.replaceAll('BoldRook', 'Quiet Bishop'))
  await page.getByRole('button', { name: 'Read the games' }).click()
  await page.getByRole('button', { name: /Quiet Bishop/ }).click()
  await expect(page.getByRole('heading', { name: 'Quiet Bishop', exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Get newer games' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Remove', exact: true }).click()
  await page.getByRole('button', { name: 'Yes, remove' }).click()
  if (!process.env.CHESSLAB_EXE) await expect(page.getByRole('button', { name: /^BoldRook/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Quiet Bishop/ })).toHaveCount(0)
  expect(problems).toEqual([])
})
