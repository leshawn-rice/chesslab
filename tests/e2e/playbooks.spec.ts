import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { launchApp } from './launch'

test('ready-made playbooks can be read, practiced, copied and hidden, and are never saved', async () => {
  test.setTimeout(120_000)
  const profile = mkdtempSync(join(tmpdir(), 'chesslab-playbooks-'))
  const env = { ...process.env, CHESSLAB_USER_DATA: profile } as Record<string, string>
  delete env.ELECTRON_RUN_AS_NODE
  const app = await launchApp(env)
  try {
    const page = await app.firstWindow()
    const problems: string[] = []
    page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()) })
    page.on('pageerror', (e) => problems.push(e.message))
    const shots = process.env.CHESSLAB_SHOTS
    const snap = async (n: string) => { if (shots) { mkdirSync(shots, { recursive: true }); await page.waitForTimeout(400); await page.screenshot({ path: join(shots, `ready-${n}.png`) }) } }
    const button = (name: string | RegExp) => page.getByRole('button', { name, exact: true })
    const link = (name: string | RegExp) => page.getByRole('link', { name, exact: true })
    const go = (to: string) => page.evaluate((x) => { location.hash = x }, to)
    const move = async (from: string, to: string) => { await page.locator(`[data-square="${from}"]`).click(); await page.locator(`[data-square="${to}"]`).click() }
    const own = () => page.evaluate(() => (window as any).chesslab.invoke('notebooks:list'))
    await button('Skip for now').click()
    await page.evaluate(() => (window as any).chesslab.invoke('settings:set', 'voiceOn', 'off'))
    await page.reload()

    await go('/notebooks')
    await expect(page.getByTestId('ready-playbook')).toHaveCount(13)
    await snap('list')
    await page.getByTestId('ready').scrollIntoViewIfNeeded()
    await page.getByTestId('ready-playbook').last().scrollIntoViewIfNeeded()
    await snap('list-end')
    await link(/^Rook endgames/).click()
    await expect(page.getByTestId('chapter')).toHaveCount(4)
    await expect(button('Build a bridge')).toBeVisible()
    await snap('book')

    // Reading: the line's own moves can be played, others are not added.
    await link('Holding a pawn down').click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Holding a pawn down')
    await move('a2', 'a1')
    await expect(page.getByText('That move is not in this line.', { exact: false })).toBeVisible()
    await move('a2', 'a6')
    await expect(page.getByText('That move is not in this line.', { exact: false })).toHaveCount(0)
    await expect(page.getByTestId('tree').locator('[aria-current="true"]')).toHaveText('Ra6')
    await snap('line')

    // Practice: Black, as the line says, with the coach on the other side.
    await link('Practice this line').click()
    await expect(button('Play Black')).toHaveAttribute('aria-pressed', 'true')
    await move('a2', 'a1')
    await expect(page.getByText('Ra1 is wrong here')).toBeVisible()
    await expect(button('Show me')).toBeEnabled() // the wrong move stays on the board for a moment
    await expect(page.locator('[data-square="a2"] [data-piece]')).toBeVisible()
    await move('a2', 'a6')
    await expect(page.getByText('The rook guards this whole row', { exact: false })).toBeVisible()
    await expect(page.getByText('The pawn takes away the rook', { exact: false })).toBeVisible()
    await snap('practice')
    await button('Show me').click()
    await expect(page.getByText('The line plays Ra1')).toBeVisible()
    await move('a6', 'a1')
    await expect(page.getByText('White threatens checkmate.', { exact: false })).toBeVisible()
    await move('a1', 'd1')
    await expect(page.getByTestId('turn').or(page.getByText('Your move')).first()).toBeVisible()
    await move('d1', 'e1')
    await expect(page.getByText('White threatens checkmate again.', { exact: false })).toBeVisible()
    await move('e1', 'f1')
    await expect(page.getByText('Line complete')).toBeVisible()
    expect(await own()).toEqual([])

    // One line, then a whole playbook, as the person's own.
    await go('/notebooks/ready-traps')
    await link('Checkmate on move six').click()
    await button('Copy to my playbooks').click()
    await button('Add line').click()
    await expect(page.getByText('Added to My playbook.', { exact: false })).toBeVisible()
    await go('/notebooks/ready-italian')
    await button('Make my own copy').click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Italian Game (my copy)')
    await expect(page.getByTestId('chapter')).toHaveCount(4)
    await link('The quiet setup').click()
    await expect(page.getByLabel('Line title')).toHaveValue('The quiet setup')
    expect(await own()).toHaveLength(2)

    await go('/notebooks')
    await button('Hide the ready-made playbooks').click()
    await expect(page.getByTestId('ready-playbook')).toHaveCount(0)
    await page.reload()
    await expect(page.getByTestId('notebook')).toHaveCount(2)
    await expect(page.getByTestId('ready-playbook')).toHaveCount(0)
    await snap('hidden')
    await button('Show the ready-made playbooks').click()
    await expect(page.getByTestId('ready-playbook')).toHaveCount(13)

    // Playing it out starts a game.
    await go('/notebooks/ready-rook-endgames')
    await button('Build a bridge').click()
    await expect(page).toHaveURL(/#\/game\//)
    expect(problems).toEqual([])
  } finally {
    await app.close()
    rmSync(profile, { recursive: true, force: true })
  }
})
