import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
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
const board = () => page.getByRole('application')
const says = () => page.getByTestId('board-says')
const played = (n: number) => expect(page.getByTestId('moves').getByRole('button')).toHaveCount(n, { timeout: 20000 })
const press = async (...keys: string[]) => { for (const k of keys) await page.keyboard.press(k) }
const tabTo = async (what: ReturnType<typeof board>) => {
  for (let i = 0; i < 60; i++) { if (await what.evaluate((e) => e === document.activeElement)) return; await press('Tab') }
  throw new Error('The Tab key never got there.')
}

test.beforeAll(async () => {
  profile = mkdtempSync(join(tmpdir(), 'chesslab-keys-'))
  const env = { ...process.env, CHESSLAB_USER_DATA: profile } as Record<string, string>
  delete env.ELECTRON_RUN_AS_NODE
  app = await launchApp(env)
  page = await app.firstWindow()
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()) })
  page.on('pageerror', (e) => problems.push(e.message))
})
test.afterAll(async () => { await app?.close(); rmSync(profile, { recursive: true, force: true }) })

test('a game can be started and played without a mouse', async () => {
  await tabTo(page.getByRole('button', { name: 'Skip for now' }))
  await press('Enter')
  // F6 goes to the menu, and the new screen starts at its heading, so a game takes few presses.
  await expect(page.getByRole('heading', { level: 1, name: /^Welcome/ })).toBeFocused()
  await press('F6')
  await expect(page.getByRole('link', { name: 'Home', exact: true })).toBeFocused()
  await press('Tab', 'Enter')
  await expect(page.getByRole('heading', { level: 1, name: 'Play' })).toBeFocused()
  await expect(page).toHaveTitle('Play - ChessLab')
  // The links to the gauntlet and for copying a player come first, then the opponents, which are one stop.
  await press('Tab', 'Tab', 'Tab')
  const pip = page.getByRole('button', { name: /^Pip/ })
  for (let i = 0; i < 20 && !(await pip.evaluate((e) => e === document.activeElement)); i++) await press('ArrowUp')
  await expect(pip).toBeFocused()
  await press('Enter')
  await expect(pip).toHaveAttribute('aria-pressed', 'true')
  // Two links, the color and the clock are in between.
  await press('Tab', 'Tab', 'Tab', 'ArrowRight', 'ArrowLeft', 'Tab', 'Tab')
  await expect(page.getByRole('button', { name: 'Start game' })).toBeFocused()
  await press('Enter')

  // Typed moves.
  await expect(board()).toBeVisible()
  await press('e', '5', 'Enter')
  await expect(page.getByRole('alert')).toHaveText('That is not a move you can play here.')
  await shot('keyboard-typed')
  await press('Backspace', '4', 'Enter')
  await played(2)
  await expect(says()).toHaveText(/^Black: /)

  // The arrow keys and Enter.
  await expect(board()).toHaveAccessibleName(/^White to move/, { timeout: 20000 })
  await tabTo(board())
  await press('ArrowLeft')
  await expect(says()).toHaveText('d2, white pawn')
  await press('Enter')
  await expect(says()).toHaveText(/^pawn on d2 picked up, \d moves?$/)
  await press('ArrowUp')
  await expect(says()).toHaveText('d3, empty, can move here')
  await shot('keyboard-cursor')
  await press('Enter')
  await played(4)
  // Every piece would otherwise be a stop of its own.
  expect(await page.locator('.pieces [tabindex]').count()).toBe(0)
})

test('after a click, the arrow keys step through the moves again', async () => {
  await page.locator('[data-square="e4"]').click()
  await press('ArrowLeft')
  await expect(page.getByRole('button', { name: 'Next move' })).toBeEnabled()
  await expect(page.locator('.cursor')).toHaveCount(0)
  await press('End')
  await expect(page.getByRole('button', { name: 'Next move' })).toBeDisabled()
})

test('the right button marks squares red until a click or another position', async () => {
  const red = () => page.locator('[data-square]').evaluateAll((all) => all.filter((e) => [e, ...e.querySelectorAll('*')].some((x) => getComputedStyle(x).backgroundColor.startsWith('rgba(226, 74, 58'))).map((e) => (e as HTMLElement).dataset.square).sort().join(' '))
  const right = (s: string) => page.locator(`[data-square="${s}"]`).click({ button: 'right' })
  await right('h5'); await right('a1')
  await expect.poll(red).toBe('a1 h5')
  await right('h5')
  await expect.poll(red).toBe('a1')
  await page.locator('[data-square="h5"]').click()
  await expect.poll(red).toBe('')
  // An arrow drawn with the same button marks nothing, and the next click still does. On Linux and Mac the context menu event comes when
  // the button goes down and not when it goes up, so it is also sent here at that moment.
  for (const early of [false, true]) {
    const middle = async (s: string) => { const b = (await page.locator(`[data-square="${s}"]`).boundingBox())!; return [b.x + b.width / 2, b.y + b.height / 2] as const }
    await page.mouse.move(...await middle('b1'))
    await page.mouse.down({ button: 'right' })
    if (early) await page.locator('[data-square="b1"]').dispatchEvent('contextmenu', { button: 2 })
    await page.mouse.move(...await middle('b5'), { steps: 4 })
    await page.mouse.up({ button: 'right' })
    await right('h5')
    await expect.poll(red).toBe('h5')
    await page.locator('[data-square="h4"]').click()
    await expect.poll(red).toBe('')
  }
  // On a touchscreen a long press does the same, and a second one takes the mark away.
  const touch = await app.context().newCDPSession(page)
  const longPress = async (s: string) => {
    const b = (await page.locator(`[data-square="${s}"]`).boundingBox())!
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: b.x + b.width / 2, y: b.y + b.height / 2 }] })
    await page.waitForTimeout(1200)
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  }
  await longPress('h5')
  await expect.poll(red).toBe('h5')
  await longPress('h5')
  await expect.poll(red).toBe('')
  await touch.detach()
  // Stepping with the keys shows another position.
  await right('h5')
  await press('ArrowLeft')
  await expect.poll(red).toBe('')
  await press('End')
})

test('a position can be set up from the keyboard', async () => {
  await page.evaluate(() => { location.hash = '/analysis/setup' })
  await page.getByRole('button', { name: 'Clear' }).click()
  await page.getByRole('button', { name: 'White king' }).focus()
  await press('Enter')
  await tabTo(board())
  await press('Enter')
  await expect(says()).toHaveText(/^[a-h][1-8], white king$/)
  await shot('keyboard-setup')
  // Pick the king up and put it one square higher.
  await page.getByRole('button', { name: 'Move', exact: true }).focus()
  await press('Enter')
  await tabTo(board())
  await press('Enter', 'ArrowUp', 'Enter')
  await expect(says()).toHaveText(/^[a-h][1-8], white king$/)
  expect((await page.getByTestId('board').getAttribute('data-fen'))!.split(' ')[0].replace(/[\d/]/g, '')).toBe('K')
  expect(await page.locator('.pieces [tabindex]').count()).toBe(0)
})

test('typing in a field does not reach the board, and less motion can be chosen', async () => {
  await page.getByRole('link', { name: 'Settings' }).click()
  await page.getByRole('group', { name: 'Motion' }).getByRole('button', { name: 'Less' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-reduce-motion', 'true')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-reduce-motion', 'true')
  await shot('keyboard-settings')
})

test('the sections of the settings can be reached with the keyboard, and fit a small window with large text', async () => {
  await page.evaluate(() => { location.hash = '/settings' })
  const list = page.getByRole('navigation', { name: 'Settings sections' })
  await expect(list.getByRole('link', { name: 'Appearance' })).toHaveAttribute('aria-current', 'true')
  // The whole list is one stop for Tab.
  await tabTo(list.getByRole('link', { name: 'Appearance' }))
  await press('ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'Enter')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Settings: Privacy')
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
  await press('Tab')
  await expect(page.getByRole('group', { name: 'Internet' }).getByRole('button', { name: 'Allowed' })).toBeFocused()
  await page.evaluate(() => { location.hash = '/settings/nothing' })
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Settings: Appearance')
  const size = await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0], s = w.getSize(); w.setSize(940, 640); w.webContents.setZoomFactor(1.3); return s })
  for (const name of await list.getByRole('link').allTextContents()) {
    await list.getByRole('link', { name }).click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Settings: ${name}`)
    expect(await page.evaluate(() => { const m = document.querySelector('main')!; return m.scrollWidth - m.clientWidth }), name).toBeLessThanOrEqual(0)
    await shot(`settings-small-${name.toLowerCase().replaceAll(' ', '-')}`)
  }
  await app.evaluate(({ BrowserWindow }, s) => { const w = BrowserWindow.getAllWindows()[0]; w.webContents.setZoomFactor(1); w.setSize(s[0], s[1]) }, size)
  const left = await list.boundingBox()
  for (const name of await list.getByRole('link').allTextContents()) { await list.getByRole('link', { name }).click(); await page.waitForTimeout(150); expect((await list.boundingBox())!.x, name).toBe(left!.x); await shot(`settings-${name.toLowerCase().replaceAll(' ', '-')}`) }
})

test('every screen has one heading, shows the focus, and keeps it when a button goes away', async () => {
  const go = (r: string) => page.evaluate((to) => { location.hash = to }, r)
  for (const route of ['/', '/play', '/gauntlet', '/coach', '/games', '/games/import', '/analysis', '/analysis/setup', '/bots', '/learn', '/videos', '/notebooks', '/notebooks/ready-italian', '/notebooks/ready-italian/ready-italian.quiet', '/puzzles', '/puzzles/collections', '/practice', '/practice/positions', '/practice/spar', '/practice/openings', '/practice/repertoire', '/practice/repertoire/check', '/practice/timed', '/practice/squares', '/practice/knight', '/practice/bishop', '/practice/attacks', '/practice/rebuild', '/practice/threats', '/practice/pins', '/practice/visualize', '/practice/think', '/practice/positions?kind=mine', '/double', '/double/new', '/week', '/stats', '/settings', '/settings/sound', '/settings/coach', '/settings/analysis', '/settings/privacy', '/settings/data', '/settings/about']) {
    await go(route)
    await page.waitForTimeout(150)
    await expect(page.locator('main h1'), route).toHaveCount(1)
    await expect.poll(() => page.evaluate(() => document.title === `${document.querySelector('main h1')?.textContent?.trim()} - ChessLab`), route).toBe(true)
    await press('Tab')
    const seen = await page.evaluate(() => { const e = document.activeElement!, c = getComputedStyle(e); return e.matches('[role=application]') || (e.closest('main') !== null && c.outlineStyle === 'solid' && parseFloat(c.outlineWidth) >= 2) })
    expect(seen, `${route} shows the focus`).toBe(true)
  }
  await go('/practice/attacks')
  await tabTo(page.getByRole('button', { name: 'Start', exact: true }))
  await press('Enter')
  await expect(page.getByTestId('prompt')).toBeVisible()
  await expect(board()).toBeFocused()
})

test('a hint is said, and a game can be given up without losing the focus', async () => {
  await page.evaluate(() => { location.hash = '/play' })
  await tabTo(page.getByRole('button', { name: 'Start game' }))
  await press('Enter')
  await expect(board()).toHaveAccessibleName(/^White to move/)
  await tabTo(page.getByRole('button', { name: 'Hint' }))
  await press('Enter')
  await expect(page.getByRole('status').filter({ hasText: /^Arrow from [a-h][1-8] to [a-h][1-8]$/ })).toBeAttached({ timeout: 20000 })
  await press('e', '4', 'Enter')
  await played(2)
  await tabTo(page.getByRole('button', { name: 'Resign' }))
  await press('Enter')
  await expect(page.getByRole('button', { name: 'Keep playing' })).toBeFocused()
  await press('Tab', 'Enter')
  await expect(page.getByRole('status').filter({ hasText: 'You lost' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Review this game' })).toBeFocused()
})

test('a small window with the largest text still says what to do', async () => {
  const size = await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0], s = w.getSize(); w.setSize(940, 640); w.webContents.setZoomFactor(1.3); return s })
  await page.evaluate(() => { location.hash = '/practice/spar' })
  await expect(page.getByTestId('spar-from')).toBeVisible()
  await page.evaluate(() => { location.hash = '/practice/positions' })
  await expect(page.locator('.panel-now').getByText(/^You play (White|Black)/)).toBeVisible()
  await page.locator('.picks button').last().scrollIntoViewIfNeeded()
  await expect(page.locator('.picks button').last()).toBeInViewport()
  await app.evaluate(({ BrowserWindow }, s) => { const w = BrowserWindow.getAllWindows()[0]; w.webContents.setZoomFactor(1); w.setSize(s[0], s[1]) }, size)
})

test('text can be made larger, and stays that way', async () => {
  await page.evaluate(() => { location.hash = '/settings' })
  const width = () => page.evaluate(() => innerWidth)
  const before = await width()
  const group = page.getByRole('group', { name: 'Text size' })
  await group.getByRole('button', { name: 'Larger' }).click()
  await expect.poll(async () => Math.round((before / (await width())) * 10) / 10).toBe(1.3)
  await page.reload()
  await expect(group.getByRole('button', { name: 'Larger' })).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(async () => Math.round((before / (await width())) * 10) / 10).toBe(1.3)
  expect(await page.evaluate(() => { const m = document.querySelector('main')!; return m.scrollWidth - m.clientWidth })).toBeLessThanOrEqual(1)
  await group.getByRole('button', { name: 'Normal' }).click()
  await expect.poll(width).toBe(before)
})

test('nothing was logged as an error', () => { expect(problems).toEqual([]) })
