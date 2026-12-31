import { attackedBy, bishopHops, knightRoute, pieceName, shortest } from '../../src/shared/drills'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { launchApp } from './launch'
import { startingAt, type LibraryPuzzle } from './library'
import { Chess } from 'chess.js'

let app: ElectronApplication
let page: Page
let profile: string
const problems: string[] = []
const shots = process.env.CHESSLAB_SHOTS
const shot = async (name: string) => { if (shots) { mkdirSync(shots, { recursive: true }); await page.waitForTimeout(350); await page.screenshot({ path: join(shots, `${name}.png`) }) } }
const move = async (from: string, to: string) => { await page.locator(`[data-square="${from}"]`).click(); await page.locator(`[data-square="${to}"]`).click() }
const fen = () => page.getByTestId('board').getAttribute('data-fen')

test.beforeAll(async () => {
  profile = mkdtempSync(join(tmpdir(), 'chesslab-practice-'))
  const env = { ...process.env, CHESSLAB_USER_DATA: profile } as Record<string, string>
  delete env.ELECTRON_RUN_AS_NODE
  app = await launchApp(env)
  page = await app.firstWindow()
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()) })
  page.on('pageerror', (e) => problems.push(e.message))
  // A lost game that Stockfish has not seen: White hangs the queen on move three.
  await page.evaluate((startFen) => (window as any).chesslab.invoke('games:save', {
    id: 'seed', createdAt: '2026-12-27T10:00:00Z', updatedAt: '', botId: 'pip', botName: 'Pip', botRating: 250, playerColor: 'w', startFen,
    moves: ['e2e4', 'e7e5', 'd1g4', 'g8f6', 'g4d7', 'b8d7', 'a2a3', 'f8c5'], result: '0-1', ending: 'You resigned', clock: null, timeLeft: null, assisted: false, evals: null
  }), new Chess().fen())
  // A newer game with a move that is not legal cannot be checked, and must not hold up the other one.
  await page.evaluate((startFen) => (window as any).chesslab.invoke('games:save', {
    id: 'broken', createdAt: '2026-12-27T11:00:00Z', updatedAt: '', botId: 'pip', botName: 'Pip', botRating: 250, playerColor: 'w', startFen,
    moves: ['e2e4', 'e7e5', 'e4e5', 'a7a6', 'a2a3', 'a6a5'], result: '0-1', ending: 'You resigned', clock: null, timeLeft: null, assisted: true, evals: null
  }), new Chess().fen())
  await page.reload()
})
test.afterAll(async () => { await app?.close(); rmSync(profile, { recursive: true, force: true }) })

test('Practice studies a game by itself and names the weak spot', async () => {
  await page.getByRole('navigation').getByRole('link', { name: 'Practice' }).click()
  await expect(page.getByTestId('focus').first()).toContainText('Keeping pieces safe', { timeout: 30000 })
  await expect(page.locator('main h2')).toContainText(["Today's practice", 'Stop repeating your mistakes', 'Choose better moves', 'Picture the board', 'Learn openings and endgames', 'What to work on'])
  await expect(page.getByText('Some games could not be checked.', { exact: false })).toBeVisible()
  await expect(page.getByText('Where you lose ground')).toBeVisible()
  await page.evaluate(() => (window as any).chesslab.invoke('games:delete', 'broken'))
  await shot('practice')
})

test('a mistake from the game can be fixed, and is then done for the day', async () => {
  await page.getByRole('link', { name: 'Try them again' }).click()
  await expect(page.getByText(/You played Qxd7/)).toBeVisible()
  await move('g4', 'd7')
  await expect(page.getByText('That is not it.', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: 'Show answer' }).click()
  await expect(page.getByTestId('why')).toContainText(/was the strongest move\.It .*You played Qxd7/)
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
  let p: LibraryPuzzle | undefined
  await expect.poll(async () => { const now = await fen(); p = startingAt(now); return !!p }).toBe(true)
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

test('an endgame can be played to checkmate, and is marked done', async () => {
  await page.getByRole('navigation').getByRole('link', { name: 'Practice' }).click()
  await page.getByRole('link', { name: 'Endgames' }).click()
  await page.getByRole('button', { name: /^King and queen against king/ }).click()
  await shot('positions')
  await page.getByRole('button', { name: 'Win it', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'King and queen against king' })).toBeVisible()
  const done = page.locator('.note[role=status]')
  // The test takes its moves from Stockfish, standing in for a player who knows this endgame.
  for (let i = 0; i < 40 && !(await done.isVisible()); i++) {
    const now = (await fen())!
    const best = (await page.evaluate((f) => (window as any).chesslab.invoke('engine:hint', f), now)).best as string
    await move(best.slice(0, 2), best.slice(2, 4))
    await expect.poll(async () => (await done.isVisible()) || ((await fen()) !== now && (await fen())!.split(' ')[1] === 'w'), { timeout: 15000 }).toBe(true)
  }
  await expect(done).toContainText('Goal reached')
  await expect(done).not.toContainText('rating')
  await shot('position-won')
  await page.getByRole('link', { name: 'More to practice' }).click()
  await expect(page.getByRole('button', { name: /^King and queen against king/ })).toContainText('Done')
})

test('a held draw ends after twenty moves', async () => {
  test.setTimeout(120000)
  await page.getByRole('navigation').getByRole('link', { name: 'Practice' }).click()
  await page.getByRole('link', { name: 'Endgames' }).click()
  await page.getByRole('button', { name: /^Hold a rook endgame/ }).click()
  await page.getByRole('button', { name: 'Hold the draw', exact: true }).click()
  const done = page.locator('.note[role=status]')
  for (let i = 0; i < 30 && !(await done.isVisible()); i++) {
    const now = (await fen())!
    const best = (await page.evaluate((f) => (window as any).chesslab.invoke('engine:hint', f), now)).best as string
    if (await done.isVisible()) break
    await move(best.slice(0, 2), best.slice(2, 4))
    await expect.poll(async () => (await done.isVisible()) || ((await fen()) !== now && (await fen())!.split(' ')[1] === 'b'), { timeout: 15000 }).toBe(true)
  }
  await expect(done).toContainText('Goal reached')
})

test('an opening can be learned, played from memory and played on', async () => {
  await page.getByRole('navigation').getByRole('link', { name: 'Practice' }).click()
  await page.getByRole('link', { name: 'Choose an opening' }).click()
  await page.getByRole('link', { name: /Meeting 1. e4 with e5/ }).click()
  const run = async () => {
    for (const [i, from, to] of [[1, 'e7', 'e5'], [3, 'b8', 'c6'], [5, 'g7', 'g6'], [7, 'g8', 'f6']] as const) {
      await expect(page.getByTestId('moves').getByRole('button')).toHaveCount(i)
      await move(from, to)
    }
  }
  await run()
  await page.getByRole('button', { name: 'Play it from memory' }).click()
  await expect(page.getByTestId('moves').getByRole('button')).toHaveCount(1)
  await move('d7', 'd5')
  await expect(page.getByText('This line plays e5')).toBeVisible()
  await expect.poll(fen).toContain('pppppppp/8/8/4P3')
  await shot('opening')
  await run()
  await expect(page.getByText('Finished, with 1 miss')).toBeVisible()
  await page.getByRole('button', { name: 'Play on against a bot' }).click()
  await expect(page.getByText('Practice positions are never rated.')).toBeVisible()
  await expect(page.getByTestId('moves').getByRole('button')).toHaveCount(9, { timeout: 20000 })
  await expect(page.getByRole('button', { name: 'Take back' })).toBeDisabled()
})

test('timed puzzles count solves, end after three misses and keep the best score', async () => {
  await page.getByRole('navigation').getByRole('link', { name: 'Practice' }).click()
  await page.getByRole('link', { name: 'Race the clock' }).click()
  const start = new Chess().fen()
  await expect.poll(fen).toBe(start)
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await expect(page.getByRole('timer')).toHaveText(/^(3:00|2:5\d)$/)
  /** Finds the puzzle on the board, which is shown after its first move. */
  const current = async () => {
    let found: LibraryPuzzle | undefined
    await expect.poll(async () => {
      const now = await fen()
      found = startingAt(now)
      return !!found
    }).toBe(true)
    return found!
  }
  const play = async (uci: string) => {
    await move(uci.slice(0, 2), uci.slice(2, 4))
    if (uci[4]) await page.getByRole('button', { name: { q: 'Queen', r: 'Rook', b: 'Bishop', n: 'Knight' }[uci[4]]! }).click()
  }
  const p = await current()
  const g = new Chess(p.fen)
  g.move(p.moves[0])
  for (const [i, m] of p.moves.slice(1).entries()) {
    if (i % 2 === 0) { await expect.poll(fen).toBe(g.fen()); await play(m) }
    g.move(m)
  }
  await expect(page.getByTestId('score')).toHaveText('1')
  await shot('timed-puzzles')
  for (let miss = 1; miss <= 3; miss++) {
    const q = await current()
    const b = new Chess(q.fen)
    b.move(q.moves[0])
    const bad = b.moves({ verbose: true }).find((m) => { if (m.lan === q.moves[1]) return false; const t = new Chess(b.fen()); t.move(m); return !t.isCheckmate() })!
    await play(bad.lan)
    if (miss < 3) await expect(page.getByText(`${miss} of 3 misses.`)).toBeVisible()
  }
  await expect(page.locator('.note[role=status]')).toContainText('You solved 1 puzzle.')
  await expect(page.getByTestId('best')).toHaveText('1')
  await page.getByRole('button', { name: 'Miss 2' }).click()
  await shot('timed-puzzles-over')
  await page.getByRole('button', { name: '5 min' }).click()
  await expect(page.getByTestId('best')).toHaveText('0')
})

test('a review sums up the game, and a mistake can be tried again', async () => {
  await page.evaluate(() => { location.hash = '/review/seed' })
  const summary = page.getByRole('region', { name: 'Game summary' })
  await expect(summary).toBeVisible({ timeout: 30000 })
  await expect(page.getByTestId('accuracy')).toContainText('%')
  await expect(page.getByTestId('accuracy-other')).toContainText('%')
  await expect(summary).toContainText("King's Pawn Game")
  await expect(summary.getByRole('button', { name: '3. Qxd7+' })).toBeVisible()
  await shot('review-summary')
  await summary.getByRole('button', { name: /^Retry your/ }).click()
  await expect(page.getByText(/In the game you played/)).toBeVisible()
  while (!(await page.getByText('In the game you played 3. Qxd7+.').isVisible())) {
    await page.getByRole('button', { name: 'Show answer' }).click()
    await page.getByRole('button', { name: 'Next mistake' }).click()
  }
  await move('g4', 'd7')
  await expect(page.getByText('Qxd7+ is what you played. Look for something else.')).toBeVisible()
  await expect(page.locator('.board-badge')).toHaveCount(0)
  await page.getByRole('button', { name: 'Show answer' }).click()
  await expect(page.getByText(/was the strongest move/)).toBeVisible()
  await shot('review-retry')
  await page.getByRole('button', { name: 'Back to the review' }).click()
  await expect(page.getByText(/Blunder: Qxd7/)).toBeVisible()
  await page.getByRole('button', { name: 'Retry this move' }).click()
  const best: string = await page.evaluate(async () => (await (window as any).chesslab.invoke('games:list')).find((g: any) => g.id === 'seed').evals[4].best)
  await move(best.slice(0, 2), best.slice(2, 4))
  await expect(page.getByText('Correct.')).toBeVisible({ timeout: 15000 })
  await page.evaluate(() => { location.hash = '/practice' })
  // Two changes of screen at once would leave the retry open.
  await expect(page.getByRole('heading', { name: 'Practice', level: 1 })).toBeVisible()
})

test('a reviewed game can be played on from any position', async () => {
  await page.evaluate(() => { location.hash = '#/review/seed' })
  await page.getByRole('button', { name: 'Next key moment' }).click()
  await page.getByRole('button', { name: 'Show the better move' }).click()
  const before = (await fen())!
  expect(before).toContain(' w ')
  await shot('review-play-from-here')
  await page.getByRole('button', { name: 'Play from here' }).click()
  await expect(page.getByRole('heading', { name: 'Replay: Game with Pip' })).toBeVisible()
  await expect.poll(fen).toBe(before)
  await expect(page.getByText('Practice positions are never rated.')).toBeVisible()
  await move('a2', 'a3')
  await expect.poll(async () => { const now = (await fen())!; return now !== before && now.split(' ')[1] === 'w' }, { timeout: 15000 }).toBe(true)
  await page.getByRole('button', { name: 'Resign' }).click()
  await page.getByRole('button', { name: 'Yes, resign' }).click()
  await expect(page.locator('.note[role=status]')).not.toContainText('rating')
  await page.getByRole('link', { name: 'Back to the review' }).click()
  await expect(page.getByRole('heading', { name: 'Game with Pip', exact: true })).toBeVisible()
})

test('a hint points at the piece, and the puzzle comes back', async () => {
  await page.getByRole('navigation').getByRole('link', { name: 'Puzzles' }).click()
  await page.getByRole('button', { name: 'Hint' }).click({ timeout: 10000 })
  await expect(page.getByRole('button', { name: 'Hint' })).toBeDisabled()
  await shot('puzzle-hint')
  await page.getByRole('button', { name: 'Show solution' }).click()
  await expect(page.getByText('Here is the solution. It will come back tomorrow.')).toBeVisible()
  await page.getByRole('navigation').getByRole('link', { name: 'Practice' }).click()
  await expect(page.getByTestId('memory')).toContainText('Recognized')
  await page.getByTestId('memory').scrollIntoViewIfNeeded()
  await shot('memory')
})

test('every theme has puzzles to choose', async () => {
  await page.getByRole('navigation').getByRole('link', { name: 'Puzzles' }).click()
  const pick = page.locator('label', { hasText: /^Practice/ }).locator('select')
  for (const theme of ['cornerMate', 'vukovicMate', 'killBoxMate', 'triangleMate', 'balestraMate', 'enPassant', 'discoveredCheck', 'attackingF2F7']) {
    await pick.selectOption(theme)
    await expect.poll(async () => startingAt(await fen())?.themes, { message: theme, timeout: 10000 }).toContain(theme)
  }
  await pick.selectOption('')
})

test('patterns over several games show how sure they are, and missed chances can be tried', async () => {
  // Three games in which Black leaves the queen on h4 and White does not take it. The last was reviewed before lines were kept.
  await page.evaluate(async (startFen) => {
    const line = (cp: number, ...l: string[]) => ({ cp, best: l[0], line: l })
    const evals = [line(20, 'e2e4'), line(20, 'e7e5'), line(20, 'g1f3'), line(20, 'b8c6'), line(900, 'f3h4', 'd7d5', 'e4d5'), line(30, 'h4e7', 'd2d4'), line(30, 'd2d4')]
    for (const [i, pace] of [5, 10, 10].entries()) await (window as any).chesslab.invoke('games:save', {
      id: `gift${i}`, createdAt: `2026-12-26T1${i}:00:00Z`, updatedAt: '', botId: 'pip', botName: 'Pip', botRating: 250, playerColor: 'w', startFen,
      moves: ['e2e4', 'e7e5', 'g1f3', 'd8h4', 'b1c3', 'h4e7'], result: '0-1', ending: 'You resigned', clock: { minutes: pace, increment: 0 }, timeLeft: null, assisted: false,
      evals: i < 2 ? evals : evals.map(({ cp, best }) => ({ cp, best }))
    })
    location.hash = '/'
  }, new Chess().fen())
  await page.getByRole('navigation').getByRole('link', { name: 'Practice' }).click()
  const pattern = page.getByTestId('pattern').filter({ hasText: 'Pieces you could have taken' })
  await expect(pattern).toContainText('3 times in 3 games', { timeout: 30000 })
  await expect(pattern).toContainText('Low confidence')
  await expect.poll(() => page.evaluate(async () => (await (window as any).chesslab.invoke('practice:report')).unlined.length), { timeout: 30000 }).toBe(0)
  await pattern.getByText('By color, time control and phase').click()
  await expect(pattern).toContainText('Rapid: 2 in 2 games')
  await pattern.scrollIntoViewIfNeeded()
  await shot('patterns')
  const gifts = page.getByRole('region', { name: 'Your opponents' })
  await expect(gifts).toContainText('Missed captures')
  await gifts.scrollIntoViewIfNeeded()
  await shot('gifts')
  await gifts.getByRole('link', { name: 'Try the ones you missed' }).click()
  await expect(page.getByText(/^(White|Black) has just made a mistake\.$/)).toBeVisible()
  await expect.poll(fen).toContain('P2q')
  await move('f3', 'h4')
  await expect(page.getByText(/^Correct/).first()).toBeVisible()
  await shot('gift-session')
  await page.evaluate(async () => { for (const i of [0, 1, 2]) await (window as any).chesslab.invoke('games:delete', `gift${i}`) })
})

test('statistics analyze games, name a weak spot and lead to its practice', async () => {
  test.setTimeout(90000)
  // Six recent games with a queen that White does not take, one of them not analyzed yet, and one old game.
  await page.evaluate(async (startFen) => {
    const line = (cp: number, ...l: string[]) => ({ cp, best: l[0], line: l })
    const evals = [line(20, 'e2e4'), line(20, 'e7e5'), line(20, 'g1f3'), line(20, 'b8c6'), line(900, 'f3h4', 'd7d5', 'e4d5'), line(30, 'h4e7', 'd2d4'), line(30, 'd2d4')]
    for (const i of [0, 1, 2, 3, 4, 5, 6]) await (window as any).chesslab.invoke('games:save', {
      id: `stat${i}`, createdAt: new Date(Date.now() - (i === 6 ? 200 : i + 1) * 86400000).toISOString(), updatedAt: '', botId: 'pip', botName: 'Pip', botRating: 250, playerColor: 'w', startFen,
      moves: ['e2e4', 'e7e5', 'g1f3', 'd8h4', 'b1c3', 'h4e7'], result: '0-1', ending: 'You resigned', clock: { minutes: 10, increment: 0 }, timeLeft: null, assisted: false, evals: i ? evals : null
    })
  }, new Chess().fen())
  await page.getByRole('navigation').getByRole('link', { name: 'Statistics' }).click()
  await page.getByRole('button', { name: /^Analyze/ }).click()
  await expect(page.getByRole('button', { name: /^Analyze/ })).toHaveCount(0, { timeout: 40000 })
  await expect(page.getByTestId('figure').first()).toContainText('The 30 days before have no games, which is too few to compare with.')
  await shot('statistics')
  await expect(page.getByTestId('skills').getByTestId('meter')).toHaveCount(4)
  await expect(page.getByTestId('skills')).toContainText('Opening')
  const part = page.getByLabel('Part of the statistics')
  await part.getByText('Your moves').click()
  // A few moves are not enough for a number.
  await expect(page.getByTestId('quality')).toContainText('moves so far. After 100,')
  await expect(page.getByTestId('stages')).toContainText('There are too few moves yet.')
  const more = (what: 'save' | 'delete') => page.evaluate(async (w) => {
    const c = (window as any).chesslab, seed = (await c.invoke('games:list')).find((g: any) => g.id === 'stat1')
    for (let i = 0; i < 30; i++) await (w === 'save' ? c.invoke('games:save', { ...seed, id: `more${i}` }) : c.invoke('games:delete', `more${i}`))
  }, what)
  await more('save')
  await page.reload()
  await part.getByText('Your moves').click()
  await expect(page.getByTestId('quality')).toContainText('Of every 100 moves')
  await page.getByRole('slider', { name: 'Mistakes by move number' }).press('Home')
  await expect(page.getByTestId('stages')).toContainText('1–10:')
  await shot('statistics-more')
  await part.getByText('Results').click()
  await expect(page.getByTestId('ended').getByRole('row', { name: /^Resignation/ })).toBeVisible()
  await more('delete')
  await page.reload()
  await part.getByText('Overview').click()
  await page.getByRole('radio', { name: 'All time' }).or(page.getByRole('button', { name: 'All time' })).first().click()
  await expect(page.getByTestId('figure').first()).not.toContainText('trend')
  await expect(page.getByTestId('advice')).toContainText('You miss pieces you could take')
  await page.getByTestId('advice').getByRole('link', { name: /^Practice/ }).click()
  await expect(page.getByText(/You played/)).toBeVisible()
  await page.evaluate(async () => { for (const i of [0, 1, 2, 3, 4, 5, 6]) await (window as any).chesslab.invoke('games:delete', `stat${i}`) })
})

test('square names can be drilled from either side', async () => {
  test.setTimeout(60000)
  await page.getByRole('navigation').getByRole('link', { name: 'Practice' }).click()
  await shot('practice-cards')
  await page.getByRole('link', { name: 'Find squares' }).click()
  await page.getByRole('button', { name: 'Black', exact: true }).click()
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  const target = page.getByTestId('target')
  const first = (await target.innerText()).trim()
  const other = first === 'a1' ? 'b2' : 'a1'
  await page.locator(`[data-square="${other}"]`).click()
  await expect(page.getByText(`That is ${other}.`, { exact: false })).toBeVisible()
  await expect(target).toHaveText(first)
  await shot('squares')
  for (let i = 1; i <= 5; i++) {
    await page.locator(`[data-square="${(await target.innerText()).trim()}"]`).click()
    await expect(page.getByTestId('score')).toHaveText(String(i))
  }
  await expect(page.locator('.note[role=status]')).toContainText('You found 5 squares, with 1 miss.', { timeout: 35000 })
  await expect(page.getByTestId('best')).toHaveText('5')
  await page.getByRole('button', { name: 'White', exact: true }).click()
  await expect(page.getByTestId('best')).toHaveText('0')
})

test('the thinking drills ask, judge and keep the best score', async () => {
  test.setTimeout(90000)
  const practice = () => page.getByRole('navigation').getByRole('link', { name: 'Practice' }).click()
  for (const [link, name] of [['Find threats', 'threats'], ['Pins and discovered attacks', 'pins'], ['Picture moves', 'visualize']]) {
    await practice()
    await page.getByRole('link', { name: link }).click()
    await page.getByRole('button', { name: 'Start', exact: true }).click()
    for (let i = 1; i <= 10; i++) {
      const prompt = await page.getByTestId('prompt').innerText()
      if (i === 1) await shot(`drill-${name}`)
      if (prompt.includes('Play the checkmate')) {
        const c = new Chess((await page.getByTestId('board').getAttribute('data-fen'))!)
        const m = c.moves({ verbose: true }).find((x) => x.san.endsWith('#'))!
        await page.locator(`[data-square="${m.from}"]`).click()
        await page.locator(`[data-square="${m.to}"]`).click()
        if (m.promotion) await page.getByRole('button', { name: { q: 'Queen', r: 'Rook', b: 'Bishop', n: 'Knight' }[m.promotion as 'q'], exact: true }).click()
      } else if (/Click/.test(prompt) || prompt.includes('nothing protect')) await page.locator('[data-square="e4"]').click()
      else await page.locator('.btn.option').first().click()
      await expect(page.locator('.note[role=status]')).toBeVisible()
      if (i === 2) await shot(`drill-${name}-answer`)
      await page.getByRole('button', { name: i === 10 ? 'See how you did' : 'Next', exact: true }).click()
    }
    await expect(page.locator('.note[role=status]')).toContainText('of 10 right')
  }
})

test('thinking a position through compares moves and says what each allows', async () => {
  test.setTimeout(120000)
  await page.getByRole('navigation').getByRole('link', { name: 'Practice' }).click()
  await page.getByRole('link', { name: 'Compare moves' }).click()
  await page.getByRole('button', { name: 'Level 2' }).click()
  await expect(page.getByTestId('level-about')).toContainText('who stands better')
  await shot('think-start')
  await page.getByRole('button', { name: 'Level 1' }).click()
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  const step = page.getByTestId('step')
  const fen = async () => (await page.getByTestId('board').getAttribute('data-fen'))!
  const play = async (m: { from: string; to: string; promotion?: string }) => {
    await page.locator(`[data-square="${m.from}"]`).click()
    await page.locator(`[data-square="${m.to}"]`).click()
    if (m.promotion) await page.getByRole('button', { name: 'Queen', exact: true }).click()
  }
  for (let round = 1; round <= 5; round++) {
    await expect(step).toHaveAttribute('data-step', 'candidate')
    // Moves that end the game would skip a step.
    const quiet = new Chess(await fen()).moves({ verbose: true }).filter((m) => !new Chess(m.after).isGameOver() && (!m.promotion || m.promotion === 'q'))
    const picks = [quiet[0], quiet.find((m) => m.to !== quiet[0].to)!]
    // Two good choices in a row lead to the next level: level 2 also asks who stands better, and level 3 asks for a third move.
    const level = Number((await page.getByTestId('level').innerText()).match(/Level (\d)/)![1])
    if (level === 3) picks.push(quiet.findLast((m) => !picks.includes(m))!)
    await play(picks[0])
    if (round === 1) {
      await play(picks[0])
      await expect(page.getByText('You already have that move.')).toBeVisible()
    }
    for (const m of picks.slice(1)) await play(m)
    for (let i = 0; i < picks.length; i++) {
      await expect(step).toHaveAttribute('data-step', 'answer')
      await expect.poll(fen).toBe(new Chess(picks[i].after).fen())
      if (round === 1 && i === 0) {
        // The board must not slip inside its frame.
        expect(await page.evaluate(() => [...document.querySelectorAll('.board-wrap, .board-wrap *')].filter((e) => e.scrollTop).length)).toBe(0)
        await shot('think-answer')
      }
      await play(new Chess(picks[i].after).moves({ verbose: true }).filter((m) => !m.promotion || m.promotion === 'q')[0])
      if (level > 1) {
        await expect(step).toHaveAttribute('data-step', 'stand')
        await page.getByRole('button', { name: 'About equal' }).click()
      }
    }
    await expect(step).toHaveAttribute('data-step', 'choose')
    if (round === 1) {
      await page.getByRole('button', { name: 'Take back' }).click()
      await expect(step).toHaveAttribute('data-step', 'answer')
      await play(new Chess(picks[1].after).moves({ verbose: true }).filter((m) => !m.promotion || m.promotion === 'q')[0])
      await shot('think-choose')
    }
    await page.getByRole('group', { name: 'Your moves' }).getByRole('button').first().click()
    await expect(page.getByTestId('outcome')).toBeVisible({ timeout: 30000 })
    await expect(page.getByTestId('line')).toHaveCount(picks.length)
    await expect(page.getByTestId('line').first()).toContainText(/Then (the position|you|your opponent)/)
    await page.getByTestId('line').nth(1).click()
    await expect.poll(fen).toBe(new Chess(picks[1].after).fen())
    if (round === 1) await shot('think-feedback')
    await page.getByRole('button', { name: round === 5 ? 'See how you did' : 'Next', exact: true }).click()
  }
  await expect(page.locator('.note[role=status]')).toContainText('of 5 good choices')

  // The top level: three moves, a second move of one's own, and who stands better.
  await page.getByRole('button', { name: 'Level 4' }).click()
  await page.getByRole('button', { name: 'Go again' }).click()
  await expect(page.getByTestId('level')).toContainText('Level 4')
  for (let i = 0, kind = ''; i < 20 && (kind = (await step.getAttribute('data-step'))!) !== 'choose'; i++) {
    const c = new Chess(await fen()), said = await page.getByTestId('candidate').count()
    const text = await step.innerText()
    if (kind === 'stand') await page.getByRole('button', { name: 'About equal' }).click()
    else {
      const all = c.moves({ verbose: true }).filter((m) => !new Chess(m.after).isGameOver() && (!m.promotion || m.promotion === 'q'))
      // Some positions have only a few moves.
      await play(all[kind === 'candidate' ? said * Math.min(3, Math.floor(all.length / 3) || 1) : 0])
    }
    if (kind === 'stand' && i < 8) await shot('think-judge')
    await expect.poll(async () => (await page.getByTestId('candidate').count()) + (await step.innerText()) !== said + text).toBe(true)
  }
  await page.getByRole('group', { name: 'Your moves' }).getByRole('button').last().click()
  await expect(page.getByTestId('line')).toHaveCount(3, { timeout: 30000 })
  await expect(page.getByTestId('line').first()).toContainText(/You judged your line well|at the end of your line/)
  await shot('think-top')
})

test('a knight finds the shortest way', async () => {
  await page.getByRole('navigation').getByRole('link', { name: 'Practice' }).click()
  await page.getByRole('link', { name: 'Knight routes' }).click()
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  const task = page.getByTestId('task')
  for (let i = 1; i <= 2; i++) {
    const route = knightRoute((await task.getAttribute('data-from'))!, (await task.getAttribute('data-to'))!)
    if (i === 1) await shot('knight')
    for (const s of route) await page.locator(`[data-square="${s}"]`).click()
    await expect(page.getByTestId('score')).toHaveText(String(i))
  }
})

test('a bishop finds its way around the pawns', async () => {
  await page.getByRole('navigation').getByRole('link', { name: 'Practice' }).click()
  await page.getByRole('link', { name: 'Bishop routes' }).click()
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  const task = page.getByTestId('task')
  for (let i = 1; i <= 3; i++) {
    const [from, to, pawns] = await Promise.all(['data-from', 'data-to', 'data-pawns'].map((a) => task.getAttribute(a)))
    if (i === 1) await shot('bishop')
    for (const s of shortest(from!, to!, bishopHops(pawns!.split(' ').filter(Boolean)))) await page.locator(`[data-square="${s}"]`).click()
    await expect(page.getByTestId('score')).toHaveText(String(i))
  }
})

test('attacked squares are marked, checked and get harder', async () => {
  test.setTimeout(90000)
  await page.getByRole('navigation').getByRole('link', { name: 'Practice' }).click()
  await page.getByRole('link', { name: 'Attacked squares' }).click()
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  const status = page.locator('.note[role=status]')
  for (let i = 1; i <= 10; i++) {
    // Pieces slide to their squares first.
    await page.waitForTimeout(400)
    const text = await page.locator('.panel-body').innerText()
    const pieces = Object.fromEntries([...text.matchAll(/(white|black) (king|queen|rook|bishop|knight|pawn) on ([a-h][1-8])/g)].map((m) => [m[3], m[1][0] + { king: 'K', queen: 'Q', rook: 'R', bishop: 'B', knight: 'N', pawn: 'P' }[m[2]]]))
    const from = Object.keys(pieces)[0]
    // While the pieces are on the board, they are read from it.
    if (!/on the board/.test(text)) Object.assign(pieces, await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-testid=board] [data-piece]')].map((e) => [e.closest<HTMLElement>('[data-square]')!.dataset.square, (e as HTMLElement).dataset.piece!]))))
    const squares = attackedBy(pieces, from)
    for (const s of i === 9 ? squares.slice(1).concat(squares.length === 1 ? ['a1', 'h8'].filter((x) => x !== from && x !== squares[0]).slice(0, 1) : []) : squares) await page.locator(`[data-square="${s}"]`).click()
    if ([1, 8].includes(i)) await shot(`attacks-${i}`)
    await page.getByRole('button', { name: 'Check', exact: true }).click()
    await expect(status).toContainText(i === 9 ? 'Not quite' : 'Right')
    if (i === 9) await shot('attacks-missed')
    await page.getByRole('button', { name: i === 10 ? 'See how you did' : 'Next', exact: true }).click()
  }
  await expect(status).toContainText('9 of 10 right')
  await expect(page.getByTestId('best')).toContainText('9')
})

test('a position can be rebuilt from memory', async () => {
  test.setTimeout(90000)
  await page.getByRole('navigation').getByRole('link', { name: 'Practice' }).click()
  await page.getByRole('link', { name: 'Rebuild a position' }).click()
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  const read = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-testid=board] [data-piece]')].map((e) => [e.closest<HTMLElement>('[data-square]')!.dataset.square!, (e as HTMLElement).dataset.piece!])))
  const status = page.locator('.note[role=status]')
  for (let i = 1; i <= 5; i++) {
    await expect(page.getByTestId('prompt')).toContainText('Remember these')
    await page.waitForTimeout(400)
    const all = Object.entries(await read())
    expect(all.length).toBeGreaterThan(2)
    if (i === 1) await shot('rebuild-look')
    await page.getByRole('button', { name: 'Hide it now' }).click()
    await expect.poll(async () => Object.keys(await read()).length).toBe(0)
    for (const [s, p] of i === 5 ? all.slice(1) : all) {
      await page.getByRole('button', { name: pieceName(p), exact: true }).click()
      await page.locator(`[data-square="${s}"]`).click()
    }
    if (i === 2) await shot('rebuild-build')
    await page.getByRole('button', { name: 'Check', exact: true }).click()
    await expect(status).toContainText(i === 5 ? `${all.length - 1} of ${all.length} right` : `${all.length} of ${all.length} right`)
    if (i === 5) await shot('rebuild-checked')
    await page.getByRole('button', { name: i === 5 ? 'See how you did' : 'Next', exact: true }).click()
  }
  await expect(status).toContainText('4 of 5 all right')
  await expect(page.getByTestId('best')).toContainText('pieces')
})

test('nothing was logged as an error', () => expect(problems).toEqual([]))
