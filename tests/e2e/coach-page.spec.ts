// The page where a game with the coach is set up: it remembers what was chosen, also after a restart.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Chess } from 'chess.js'
import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { launchApp } from './launch'

test('the coach remembers the color, the style and the level', async () => {
  test.setTimeout(120_000)
  const profile = mkdtempSync(join(tmpdir(), 'chesslab-coach-page-'))
  const env = { ...process.env, CHESSLAB_USER_DATA: profile } as Record<string, string>
  delete env.ELECTRON_RUN_AS_NODE
  const server = createServer((req, res) => {
    req.resume().on('end', () => {
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify(req.url!.endsWith('/models') ? { data: [{ id: 'tiny' }] } : { choices: [{ message: { content: JSON.stringify({ opening: 'Italian Game', exact: true }) } }] }))
    })
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  let app: ElectronApplication | undefined, page: Page
  const shots = process.env.CHESSLAB_SHOTS
  const snap = async (n: string) => { if (shots) { mkdirSync(shots, { recursive: true }); await page.waitForTimeout(400); await page.screenshot({ path: join(shots, `coachpage-${n}.png`) }) } }
  /** Playwright cuts off a zoomed window, so the window takes this picture itself. */
  const snapWindow = async (n: string) => {
    if (!shots) return
    await page.waitForTimeout(400)
    const png = await app!.evaluate(async ({ BrowserWindow }) => (await BrowserWindow.getAllWindows()[0].webContents.capturePage()).toPNG().toString('base64'))
    writeFileSync(join(shots, `coachpage-${n}.png`), Buffer.from(png, 'base64'))
  }
  const open = async () => { app = await launchApp(env); page = await app.firstWindow() }
  const go = (to: string) => page.evaluate((x) => { location.hash = x }, to)
  const color = (name: string) => page.getByRole('group', { name: 'You play' }).getByRole('button', { name })
  const style = () => page.getByLabel('How the coach plays'), level = () => page.getByRole('slider', { name: 'Coach’s level' })
  try {
    await open()
    await page!.getByRole('button', { name: 'Skip for now' }).click()
    await go('/coach')
    await expect(color('White')).toHaveAttribute('aria-pressed', 'true')
    await snap('no-model')
    await color('Black').click()
    await style().selectOption({ label: 'Attack my king' })
    await level().fill('1100')
    await expect(page!.getByText('you have Black. I\'ll play at about 1100, going for your king.')).toBeVisible()
    await app!.close()

    await open()
    await go('/coach')
    await expect(color('Black')).toHaveAttribute('aria-pressed', 'true')
    await expect(style()).toHaveValue('attack')
    await expect(level()).toHaveValue('1100')
    // An opening goes with its own side, and the usual color is back after it.
    const practice = page!.getByRole('combobox', { name: /^Practice/ })
    await practice.selectOption({ label: 'Italian Game' })
    await expect(color('White')).toHaveAttribute('aria-pressed', 'true')
    // The board shows where it leads.
    await expect(page!.locator('[data-square="c4"] [data-piece="wB"]')).toBeVisible()
    await snap('opening')
    await color('Random').click()
    await practice.selectOption({ label: 'A normal game' })
    await expect(color('Black')).toHaveAttribute('aria-pressed', 'true')
    await color('Random').click()
    await practice.selectOption({ label: 'Italian Game' })
    await expect(color('Random')).toHaveAttribute('aria-pressed', 'true')

    // A level that was set by hand can follow the rating again.
    await page!.getByRole('button', { name: /^Match my level/ }).click()
    await expect(page!.getByRole('button', { name: /^Match my level/ })).toHaveCount(0)
    await expect(level()).not.toHaveValue('1100')
    await level().fill('1100')

    // With a model, a request in plain words fills the form, with the usual level and style.
    await page!.evaluate(async ([url, startFen]) => {
      const { invoke } = (window as any).chesslab
      await invoke('settings:set', 'coachUrl', url); await invoke('settings:set', 'coachModel', 'tiny')
      const at = new Date().toISOString()
      await invoke('games:save', { id: 'open', createdAt: at, updatedAt: at, botId: 'coach', botName: 'Coach', botRating: 1100, playerColor: 'w', startFen, moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6'], result: '*', ending: '', clock: null, timeLeft: null, assisted: false, evals: null })
    }, [`http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`, new Chess().fen()])
    await page!.reload()
    await expect(page!.getByLabel('What do you want to practice?')).toBeVisible()
    await expect(color('Random')).toHaveAttribute('aria-pressed', 'true')
    await expect(page!.getByRole('group', { name: 'Suggestions for you' }).getByRole('button')).toHaveCount(2)
    await snap('ready')
    await page!.getByRole('link', { name: 'Resume' }).click()
    await expect(page!.getByTestId('moves')).toContainText('Nc6')
    await go('/coach')
    await page!.getByLabel('What do you want to practice?').fill('I want to practice the Italian Game')
    await page!.getByRole('button', { name: 'Set it up' }).click()
    await expect(page!.getByText('We\'ll play the Italian Game, and your side will be random. I\'ll play at about 1100, going for your king.')).toBeVisible()
    await snap('asked')
    // The largest text in the smallest window still shows the board and the start button.
    await app!.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.setSize(940, 640); w.webContents.setZoomFactor(1.3) })
    await expect(page!.getByRole('button', { name: 'Start game' })).toBeInViewport({ ratio: 1 })
    expect(await page!.locator('.panel-body').evaluate((x) => x.scrollWidth - x.clientWidth)).toBe(0)
    await snapWindow('small')
    await go('/play')
    await page!.getByRole('group', { name: 'Clock' }).getByRole('button', { name: 'Custom' }).click()
    await page!.getByLabel('Seconds per move').scrollIntoViewIfNeeded()
    await expect(page!.getByLabel('Seconds per move')).toBeInViewport({ ratio: 1 })
    await snapWindow('clock')
    await go('/coach')
    await app!.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.setSize(1360, 920); w.webContents.setZoomFactor(1) })
    const mine = page!.getByRole('group', { name: 'Suggestions for you' }).getByRole('button').last()
    await mine.click()
    await expect(mine).toHaveAttribute('aria-pressed', 'true')
    await snap('suggested')
    await page!.getByRole('link', { name: 'Coach settings' }).click()
    await expect(page!.getByText('It stays silent in your games against other bots.')).toBeVisible()
    const speak = page!.getByRole('group', { name: 'Speak comments aloud' })
    await speak.getByRole('button', { name: 'Off' }).click()
    await expect(speak.getByRole('button', { name: 'Off' })).toHaveAttribute('aria-pressed', 'true')
    await snap('settings')
  } finally {
    await app?.close(); server.close()
    rmSync(profile, { recursive: true, force: true, maxRetries: 5 })
  }
})
