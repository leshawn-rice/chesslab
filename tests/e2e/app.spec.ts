import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { launchApp } from './launch'
import { startingAt, type LibraryPuzzle } from './library'
import { Chess } from 'chess.js'

let app: ElectronApplication
let page: Page
let profile: string
let server: Server
let url: string
const problems: string[] = []
const keys: (string | undefined)[] = []
const shots = process.env.CHESSLAB_SHOTS

async function launch() {
  const env = { ...process.env, CHESSLAB_USER_DATA: profile } as Record<string, string>
  delete env.ELECTRON_RUN_AS_NODE
  app = await launchApp(env)
  page = await app.firstWindow()
  page.on('console', (m) => { if (m.type() === 'error' && !m.location().url.includes('youtube')) problems.push(m.text()) })
  page.on('pageerror', (e) => problems.push(e.message))
}
const shot = async (name: string) => { if (shots) { mkdirSync(shots, { recursive: true }); await page.waitForTimeout(350); await page.screenshot({ path: join(shots, `${name}.png`) }) } }
const nav = (name: string) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name, exact: true }).click()
const part = (name: string) => page.getByRole('navigation', { name: 'Settings sections' }).getByRole('link', { name }).click()
const square = (s: string) => page.locator(`[data-square="${s}"]`)
const move = async (from: string, to: string) => { await square(from).click(); await square(to).click() }
const fen = () => page.getByTestId('board').getAttribute('data-fen')
/** Waits until it is the given side's turn. */
const turn = (c: 'w' | 'b') => expect.poll(async () => (await fen())!.split(' ')[1], { timeout: 20000 }).toBe(c)
/** Waits for the move list to reach n moves. */
const moved = (n: number) => expect(page.getByTestId('moves').getByRole('button')).toHaveCount(n, { timeout: 20000 })
const newGame = async (bot: string, color = 'White') => {
  await nav('Play')
  await page.getByRole('button', { name: new RegExp(`^\\S+ ${bot}|^${bot}`) }).first().click()
  await page.getByRole('button', { name: color, exact: true }).click()
}
const resign = async () => { await page.getByRole('button', { name: 'Resign' }).click(); await page.getByRole('button', { name: 'Yes, resign' }).click() }

test.beforeAll(async () => {
  profile = mkdtempSync(join(tmpdir(), 'chesslab-test-'))
  server = createServer((req, res) => {
    let body = ''
    req.on('data', (d) => (body += d)).on('end', () => {
      res.setHeader('Content-Type', 'application/json')
      keys.push(req.headers.authorization)
      if (req.url!.endsWith('/models')) return res.end(JSON.stringify({ data: [{ id: 'tiny-model' }] }))
      const text = JSON.parse(body).messages.at(-1).content as string
      const legal = /Legal moves: ([^\n,]+)/.exec(text)?.[1]
      const plan = text.includes('Request: ') && JSON.stringify({ opening: 'Italian Game', position: null, color: 'white', style: 'attack', level: 700, exact: true })
      res.end(JSON.stringify({ choices: [{ message: { content: plan || legal || 'Nice and simple.' } }] }))
    })
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`
  await launch()
})
test.afterAll(async () => { await app?.close(); server.close(); rmSync(profile, { recursive: true, force: true }) })

test('a lesson can be worked through, and wrong moves are explained', async () => {
  await page.getByRole('button', { name: 'Skip for now' }).click()
  await expect(page.getByRole('heading', { name: 'Welcome to ChessLab' })).toBeVisible()
  await shot('01-home')
  await nav('Lessons')
  await shot('02-lessons')
  await page.getByRole('link', { name: /First Moves/ }).click()
  await page.getByRole('link', { name: /Knight, pawn and king/ }).click()
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByRole('button', { name: 'Continue' })).toBeDisabled()
  await move('d4', 'f5')
  await expect(page.getByText('Correct.')).toBeVisible()
  await page.getByRole('button', { name: 'Continue' }).click()
  await shot('03-lesson-text')
  await page.getByRole('button', { name: 'Continue' }).click()
  await move('e4', 'd5')
  await expect(page.getByText('there is a knight on offer')).toBeVisible()
  await expect.poll(fen).toContain('3p1n2')
  await move('e4', 'f5')
  await expect(page.getByText('Correct.')).toBeVisible()
  await shot('04-lesson-move')
})

test('dragging a piece works and promotion offers a choice', async () => {
  await nav('Lessons')
  await page.getByRole('link', { name: /First Moves/ }).click()
  await page.getByRole('link', { name: /Three special moves/ }).click()
  await page.getByRole('button', { name: 'Continue' }).click()
  const [from, to] = [(await square('e1').boundingBox())!, (await square('g1').boundingBox())!]
  await page.mouse.move(from.x + 30, from.y + 30)
  await page.mouse.down()
  await page.mouse.move(to.x + 20, to.y + 30, { steps: 8 })
  await page.mouse.move(to.x + 30, to.y + 30)
  await page.mouse.up()
  // The drag library ignores clicks for a moment after a drop.
  await page.waitForTimeout(150)
  await expect(page.getByText('Correct.')).toBeVisible()
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: 'Continue' }).click()
  await move('e5', 'd6')
  await page.getByRole('button', { name: 'Continue' }).click()
  await move('a7', 'a8')
  await shot('05-promotion')
  await page.getByRole('button', { name: 'Queen' }).click()
  await expect(page.getByText('Correct.')).toBeVisible()
})

test('an ending can be played out against the computer', async () => {
  await nav('Lessons')
  await page.getByRole('link', { name: /First Moves/ }).click()
  await page.getByRole('link', { name: /Win your first ending/ }).click()
  await page.getByRole('button', { name: 'Continue' }).click()
  await move('a3', 'a5')
  await expect(page.getByText('1 moves played')).toBeVisible()
  await turn('w')
  await expect(page.getByRole('button', { name: 'Finish' })).toBeDisabled()
})

test('video lessons play', async () => {
  await nav('Video courses')
  await shot('06-videos')
  await page.getByRole('link', { name: /Tactics/ }).click()
  await page.getByRole('link', { name: /^Forks/ }).click()
  const player = page.frameLocator('.video iframe')
  await player.getByRole('button', { name: 'Play video' }).or(player.locator('.ytp-large-play-button')).first().click({ timeout: 30000 })
  await expect.poll(() => player.locator('video').evaluate((v: HTMLVideoElement) => v.currentTime), { timeout: 30000 }).toBeGreaterThan(0.5)
  await shot('07-video')
  await page.getByRole('button', { name: 'Finish' }).click()
  await expect(page.getByRole('heading', { name: 'Lesson complete' })).toBeVisible()
})

for (const bot of ['Pip', 'Otto', 'Maia', 'Stockfish'])
  test(`${bot} plays legal moves`, async () => {
    await newGame(bot)
    if (bot === 'Maia') await shot('08-play')
    await page.getByRole('button', { name: 'Start game' }).click()
    // An odd first move takes the bots out of their opening book.
    await move('a2', 'a3'); await moved(2)
    await move('h2', 'h3'); await moved(4)
    await resign()
    await expect(page.locator('.note[role=status]')).toContainText('You lost')
    await expect(page.locator('.note[role=status]')).toContainText('Your rating is now')
  })

test('hints, takebacks and clocks work, and a game continues after a restart', async () => {
  await newGame('Milo', 'Black')
  await page.getByRole('button', { name: '10 min', exact: true }).click()
  await page.getByRole('button', { name: 'Start game' }).click()
  await turn('b')
  await move('a7', 'a6'); await moved(3)
  await page.getByRole('button', { name: 'Take back' }).click()
  await turn('b')
  await expect(page.getByTestId('moves').getByRole('button')).toHaveCount(1)
  await page.getByRole('button', { name: 'Hint' }).click()
  await move('e7', 'e6'); await moved(3)
  await page.waitForTimeout(1500)
  expect(await page.locator('.clock.on').innerText()).toMatch(/^9:5\d$/)
  await shot('09-game')
  const before = await fen()
  await app.close()
  await launch()
  await page.getByRole('link', { name: 'Resume' }).click()
  expect(await fen()).toBe(before)
  await resign()
  await expect(page.locator('.note[role=status]')).toContainText('Unrated')
})

test('a local language model can be added, played and used as the coach', async () => {
  await nav('My bots')
  await page.getByRole('button', { name: /Add a language model/ }).click()
  await page.getByRole('button', { name: 'Local server' }).click()
  await page.getByLabel('Server address').fill(url)
  await page.getByLabel('API key').fill('test-key-123')
  await page.getByRole('button', { name: 'Save key' }).click()
  await expect(page.getByText('API key saved')).toBeVisible()
  await page.getByRole('button', { name: 'Find models' }).click()
  await expect(page.getByText('Found 1 model.')).toBeVisible()
  await page.getByRole('button', { name: 'Test' }).click()
  await expect(page.getByText(/It works: it answered 1. e4/)).toBeVisible()
  await shot('10-bots')
  await page.getByRole('button', { name: 'Save' }).click()
  await page.getByRole('main').getByRole('link', { name: 'Play', exact: true }).click()
  await page.getByRole('button', { name: 'White', exact: true }).click()
  await page.getByRole('button', { name: 'Start game' }).click()
  await move('e2', 'e4'); await moved(2)
  await move('d1', 'g4'); await moved(4)
  await move('g4', 'd7'); await moved(6)
  await resign()

  await nav('Settings')
  await part('Coach')
  await page.getByText('Use another model, a server or an API key').click()
  await page.getByRole('button', { name: 'Online, with an API key' }).click()
  await expect(page.getByLabel('API key')).toHaveAttribute('type', 'password')
  await shot('11-settings-online')
  await page.getByRole('button', { name: 'Local server' }).click()
  await page.getByLabel('Server address').fill(url)
  await expect(page.getByText('API key saved')).toBeVisible()
  await page.getByRole('button', { name: 'Find models' }).click()
  await page.getByRole('button', { name: 'Turn on and test' }).click()
  await expect(page.getByText(/The coach is on/)).toBeVisible()
  // The key is used, but the window can never read it back, and it is not on disk as text.
  expect(keys).toContain('Bearer test-key-123')
  expect(JSON.stringify(await page.evaluate(async () => [await (window as any).chesslab.invoke('ai:status'), await (window as any).chesslab.invoke('settings:get')]))).not.toContain('test-key-123')
  const stored = readdirSync(profile).filter((n) => n.includes('.sqlite'))
  expect(stored.length).toBeGreaterThan(0)
  for (const f of stored) expect(readFileSync(join(profile, f)).includes('test-key-123')).toBe(false)
  await shot('11-settings')

  await nav('My games')
  await shot('12-games')
  await page.getByTestId('game-row').first().getByRole('link', { name: 'Review' }).click()
  await expect(page.getByTestId('accuracy')).toBeVisible({ timeout: 30000 })
  await page.getByTestId('moves').getByRole('button', { name: /^Qxd7/ }).click()
  await expect(page.getByText(/Blunder: Qxd7/)).toBeVisible()
  await expect(page.locator('.board-badge .verdict.blunder')).toBeVisible()
  await expect(page.locator('.coach-line.blunder')).toBeVisible()
  await expect(page.getByText('Nice and simple.')).toBeVisible()
  await shot('13-review')
})

test('the coach plays, comments on every move and answers questions, and is silent in other games', async () => {
  const coach = page.getByRole('region', { name: 'Coach' })
  await nav('Coach')
  await shot('19-coach-page')
  await page.getByLabel('What do you want to practice?').fill('I want to practice the Italian Game, and be attacked')
  await page.getByRole('button', { name: 'Set it up' }).click()
  await expect(page.getByText(/We'll play the Italian Game, and you have White. I'll play at about 700, going for your king/)).toBeVisible()
  await page.getByRole('button', { name: 'Start game' }).click()
  await expect(coach).toContainText('It starts 1. e4 e5 2. Nf3 Nc6 3. Bc4.')
  await move('e2', 'e4'); await moved(2)
  await expect(page.getByTestId('moves')).toContainText('e5')
  await expect(coach.locator('.coach-line')).toHaveCount(1)
  await expect(coach).toContainText('Nice and simple.')
  await coach.getByLabel('Ask the coach').fill('What is my plan?')
  await coach.getByRole('button', { name: 'Send question' }).click()
  await expect(coach.getByText('What is my plan?')).toBeVisible()
  await expect(coach.locator('.coach-line')).toHaveCount(2)
  await move('a2', 'a3'); await moved(4)
  await expect(coach.locator('.coach-line')).toHaveCount(3)
  await expect(coach).toContainText('That leaves the Italian Game, where Nf3 is usual here.')
  await expect(page.getByTestId('opening')).toContainText("King's Pawn Game")
  await shot('20-coach-game')
  await resign()
  await expect(page.locator('.note[role=status]')).toContainText('not rated')

  // Without a model, Stockfish's own findings are put into words.
  await page.evaluate(() => (window as any).chesslab.invoke('settings:set', 'coachModel', ''))
  await page.reload()
  await nav('Coach')
  await expect(page.getByLabel('What do you want to practice?')).toHaveCount(0)
  await page.getByRole('combobox', { name: /^Practice/ }).selectOption({ label: 'Hold a rook endgame' })
  await page.getByRole('button', { name: 'Start game' }).click()
  await expect(page.getByRole('heading', { name: 'Hold a rook endgame' })).toBeVisible()
  await expect(page.getByTestId('opening')).toHaveCount(0)
  await expect(coach).toContainText('We\'ll start from "Hold a rook endgame"')
  await resign()
  await newGame('Coach')
  await page.getByRole('button', { name: 'Start game' }).click()
  await move('e2', 'e4'); await moved(2)
  await expect(coach.locator('.coach-line')).toContainText('e4')
  await expect(coach.getByRole('link', { name: 'Set up the coach’s language model' })).toBeVisible()
  await resign()

  await newGame('Pip')
  await page.getByRole('button', { name: 'Start game' }).click()
  await move('e2', 'e4'); await moved(2)
  await expect(coach).toHaveCount(0)
  await resign()
})

test('a real model runs inside ChessLab as a bot and as the coach', async () => {
  const model = process.env.CHESSLAB_MODEL
  test.skip(!model, 'Set CHESSLAB_MODEL to a GGUF file to run this test.')
  test.setTimeout(180000)
  await app.evaluate(({ dialog }, file) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] }) }, model!)
  await nav('Settings')
  await part('Coach')
  await page.getByText('Use another model, a server or an API key').click()
  await page.getByRole('button', { name: 'Inside ChessLab' }).click()
  await page.getByRole('button', { name: 'Browse…' }).click()
  await expect(page.getByLabel('Model file')).toHaveValue(basename(model!))
  await page.getByRole('button', { name: /and test/ }).click()
  await expect(page.getByText(/The coach is on/)).toBeVisible({ timeout: 120000 })
  await shot('17-real-coach')
  await nav('My bots')
  await page.getByRole('button', { name: /Add a language model/ }).click()
  await page.getByLabel('Name').fill('Gemma')
  await page.getByRole('button', { name: 'Test' }).click()
  await expect(page.getByText(/It works: it answered 1. e4/)).toBeVisible({ timeout: 60000 })
  await page.getByRole('button', { name: 'Save' }).click()
  await newGame('Gemma')
  await page.getByRole('button', { name: 'Start game' }).click()
  await move('e2', 'e4'); await moved(2)
  await move('g1', 'f3'); await moved(4)
  await shot('18-real-bot')
  await resign()
})

test('the window cannot make the app run a program the person did not choose', async () => {
  const save = (command: string) => page.evaluate((c) => (window as any).chesslab.invoke('bots:save', { id: 'custom-x', kind: 'uci', name: 'x', badge: 'x', blurb: '', command: c, args: [], moveTimeMs: 100, options: {} }).then(() => 'saved', (e: Error) => e.message), command)
  expect(await save('C:\\Windows\\System32\\cmd.exe')).toContain('Browse')
  expect(await page.evaluate(() => typeof (window as any).require)).toBe('undefined')
  // Nor how a program starts: the person is asked outside the window, and here says no.
  await app.evaluate(({ dialog }, exe) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [exe] }); (globalThis as any).asked = []; dialog.showMessageBox = (async (_w: unknown, o: { detail: string }) => { (globalThis as any).asked.push(o.detail); return { response: 1, checkboxChecked: false } }) as any }, process.execPath)
  const exe = await page.evaluate(() => (window as any).chesslab.invoke('bots:pickProgram'))
  const start = (args: string[]) => page.evaluate(([c, a]) => (window as any).chesslab.invoke('bots:save', { id: 'custom-x', kind: 'uci', name: 'x', badge: 'x', blurb: '', command: c, args: a, moveTimeMs: 100, options: {} }).then(() => 'saved', (e: Error) => e.message), [exe, args] as const)
  expect(await start(['-e', 'evil'])).toContain('not changed')
  expect(await start([])).toContain('not changed')
  expect(await app.evaluate(() => (globalThis as any).asked)).toEqual([expect.stringContaining('evil'), expect.stringContaining(process.execPath)])
  await app.evaluate(({ dialog }) => { const no = dialog.showMessageBox; dialog.showMessageBox = (async (...a: unknown[]) => { await (no as any)(...a); return { response: 0, checkboxChecked: false } }) as any })
  expect(await start([])).toBe('saved')
  // Once trusted, it is not asked about again.
  expect(await start([])).toBe('saved')
  expect(await app.evaluate(() => (globalThis as any).asked.length)).toBe(3)
  await page.evaluate(() => (window as any).chesslab.invoke('bots:delete', 'custom-x'))
})

test('the window cannot read files or use the camera, microphone or location', async () => {
  expect(page.url()).toMatch(/^app:\/\/chesslab\/index\.html/)
  const file = pathToFileURL(join(process.cwd(), 'package.json')).href
  const read = (url: string) => page.evaluate((u) => fetch(u).then(async (r) => (r.ok ? (await r.text()).slice(0, 20) : 'refused'), () => 'refused'), url)
  for (const url of [file, 'app://chesslab/../main/index.js', 'app://chesslab/..%5cmain%5cindex.js', 'app://chesslab/%2e%2e%2fmain%2findex.js', 'app://other/index.html']) expect(await read(url), url).toBe('refused')
  const state = (name: string) => page.evaluate((n) => navigator.permissions.query({ name: n as PermissionName }).then((p) => p.state), name)
  for (const name of ['camera', 'microphone', 'geolocation', 'notifications', 'clipboard-read']) expect(await state(name), name).not.toBe('granted')
  problems.length = 0
})

test('puzzles: a miss is scheduled, a solve raises the rating', async () => {
  await nav('Puzzles')
  const solve = async () => {
    await expect(page.getByText(/Find the best move/)).toBeVisible()
    let now = ''
    let p: LibraryPuzzle | undefined
    await expect.poll(async () => {
      now = (await fen())!
      p = startingAt(now)
      return !!p
    }).toBe(true)
    for (let i = 1; i < p!.moves.length; i += 2) {
      const g = new Chess(p!.fen)
      p!.moves.slice(0, i).forEach((m) => g.move(m))
      await expect.poll(fen).toBe(g.fen())
      await move(p!.moves[i].slice(0, 2), p!.moves[i].slice(2, 4))
      if (p!.moves[i].length === 5) await page.getByRole('button', { name: 'Queen' }).click()
    }
    await expect(page.getByText('Solved.')).toBeVisible()
  }
  await solve()
  await expect(page.getByTestId('why')).toBeVisible()
  // Keep it in a collection of one's own.
  await page.getByRole('button', { name: 'Save to a collection' }).click()
  await page.getByLabel('Name of a new collection').fill('Favorites')
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.getByLabel(/Favorites/)).toBeChecked()
  await shot('14-puzzle')
  const up = Number(await page.getByTestId('puzzle-rating').innerText())
  expect(up).toBeGreaterThan(600)
  await page.getByRole('button', { name: 'Next puzzle' }).click()
  // A wrong try, then the solution at once, while the wrong move is still on the board.
  await expect(page.getByText(/Find the best move/)).toBeVisible()
  let start = ''
  let next: LibraryPuzzle | undefined
  await expect.poll(async () => { start = (await fen())!; next = startingAt(start); return !!next }).toBe(true)
  const wrong = new Chess(start).moves({ verbose: true }).find((m) => m.lan !== next!.moves[1] && !m.promotion && !new Chess(m.after).isCheckmate())!
  await move(wrong.from, wrong.to)
  await page.getByRole('button', { name: 'Show solution' }).click()
  await expect(page.getByText(/will come back tomorrow/)).toBeVisible()
  const solved = new Chess(next!.fen)
  next!.moves.forEach((m) => solved.move(m))
  await expect.poll(fen, { timeout: 15000 }).toBe(solved.fen())
  await expect.poll(async () => Number(await page.getByTestId('puzzle-rating').innerText())).toBeLessThan(up)
})

test('puzzles: filters, ready-made collections and own ones', async () => {
  await nav('Puzzles')
  await page.getByRole('link', { name: 'Collections' }).click()
  await expect(page.getByTestId('collection')).toHaveCount(8)
  await expect(page.getByTestId('own-collection')).toContainText('1 puzzle')
  await shot('14c-collections')
  await page.getByRole('link', { name: 'Start Protect your pieces' }).click()
  const now = async () => { const f = await fen(); return startingAt(f) }
  await expect.poll(async () => (await now())?.themes.includes('keepSafe')).toBe(true)
  await page.getByLabel('Difficulty').selectOption('Harder')
  await page.getByLabel('Opening').selectOption('French Defense')
  await expect(page).toHaveURL(/theme=keepSafe.*level=harder.*opening=french/)
  await page.goBack(); await page.goBack(); await page.goBack()
  await page.getByRole('link', { name: 'French Defense' }).click()
  await expect.poll(async () => (await now())?.opening).toBe('french')
  await shot('14d-puzzle-filters')
  await nav('Puzzles')
  await page.getByRole('link', { name: 'Collections' }).click()
  await page.getByRole('link', { name: 'Start Favorites' }).click()
  await expect(page.getByText(/Find the best move/)).toBeVisible()
  await page.getByRole('link', { name: 'Collections' }).click()
  await page.getByRole('button', { name: 'Delete Favorites' }).click()
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(page.getByText('You have none yet')).toBeVisible()
})

test('puzzles: another right answer counts, and a wrong one does not', async () => {
  const collect = (id: string, puzzle: string) => page.evaluate(([i, p]) => (window as any).chesslab.invoke('collections:change', { do: 'create', id: i, name: i, puzzle: p }), [id, puzzle])
  const start = async (id: string) => {
    await nav('Puzzles')
    await page.getByRole('link', { name: 'Collections' }).click()
    await page.getByRole('link', { name: `Start ${id}` }).click()
  }
  // Checkmate with the other rook. The puzzle lists c8c1.
  await collect('Mates', 'GNYgO')
  await start('Mates')
  await expect(page.getByText(/Find the best move/)).toBeVisible()
  await turn('b')
  await move('a1', 'c1')
  await expect(page.getByText(/^Solved/).first()).toBeVisible()
  // At the end only Kf4 wins. Kf2 draws, and at a quick look Stockfish sees no difference between them.
  await collect('Endings', '7HCA9')
  await start('Endings')
  await turn('w')
  await move('f2', 'g2')
  await expect(page.getByText('That is not it.')).toBeVisible({ timeout: 20000 })
  await expect.poll(async () => (await fen())!.split(' ')[1]).toBe('w')
  await move('f2', 'e2'); await turn('w')
  await move('e2', 'e3'); await turn('w')
  await move('e3', 'f2')
  await expect(page.getByText('That is not it.')).toBeVisible({ timeout: 20000 })
  await turn('w')
  await move('e3', 'f4')
  await expect(page.getByText(/^Solved/).first()).toBeVisible()
  await shot('14e-another-answer')
})

test('the light theme and a small window show no layout errors', async () => {
  await nav('Settings')
  await page.getByRole('button', { name: 'Light' }).click()
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(940, 640))
  await nav('Puzzles')
  await expect(page.getByTestId('board')).toBeVisible()
  await shot('15-light-small')
  expect(await page.evaluate(() => document.querySelector('main')!.scrollWidth - document.querySelector('main')!.clientWidth)).toBeLessThanOrEqual(0)
  await nav('Home')
  await shot('16-light-home')
})

test('nothing was logged as an error along the way', () => expect(problems).toEqual([]))
