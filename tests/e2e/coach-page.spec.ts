// The page where a game with the coach is set up: it remembers what was chosen, also after a restart.
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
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
    await practice.selectOption({ label: 'A normal game' })
    await expect(color('Black')).toHaveAttribute('aria-pressed', 'true')
    await color('Random').click()
    await practice.selectOption({ label: 'Italian Game' })
    await expect(color('Random')).toHaveAttribute('aria-pressed', 'true')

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
    await snap('ready')
    await page!.getByLabel('What do you want to practice?').fill('I want to practice the Italian Game')
    await page!.getByRole('button', { name: 'Set it up' }).click()
    await expect(page!.getByText('We\'ll play the Italian Game, and your side will be random. I\'ll play at about 1100, going for your king.')).toBeVisible()
    await snap('asked')
  } finally {
    await app?.close(); server.close()
    rmSync(profile, { recursive: true, force: true, maxRetries: 5 })
  }
})
