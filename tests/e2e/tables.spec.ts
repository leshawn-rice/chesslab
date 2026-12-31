// Exact endgame results in the real app: in lessons, on the Analysis page, in practice, and the optional download.
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { launchApp } from './launch'

test('exact endgame results', async () => {
  test.setTimeout(150000)
  const asked: string[] = []
  // Answers slowly at first, then refuses, so that nothing is ever really downloaded.
  let slow = true
  const server = createServer((req, res) => { asked.push(req.url!); if (!slow) res.writeHead(503).end() })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  const profile = mkdtempSync(join(tmpdir(), 'chesslab-tables-'))
  const env = { ...process.env, CHESSLAB_USER_DATA: profile, CHESSLAB_SITES: `http://127.0.0.1:${(server.address() as AddressInfo).port}` } as Record<string, string>
  delete env.ELECTRON_RUN_AS_NODE
  const app = await launchApp(env)
  const shot = process.env.CHESSLAB_SHOTS
  try {
    const page = await app.firstWindow()
    const go = (to: string) => page.evaluate((t) => { location.hash = t }, to)
    const click = (s: string) => page.locator(`[data-square="${s}"]`).click()
    const analyze = async (fen: string) => {
      await go('/analysis')
      await page.getByRole('link', { name: 'Set up a position or paste a game' }).click()
      await page.getByLabel('Or paste a FEN or PGN').fill(fen)
      await page.getByRole('button', { name: 'Load it' }).click()
      const analyzeIt = page.getByRole('button', { name: /^Analyze/ })
      if (await analyzeIt.isVisible()) await analyzeIt.click()
    }
    const snap = async (n: string) => { if (shot) await page.screenshot({ path: join(shot, `${n}.png`) }) }

    await go('/lesson/er-against-pawn')
    await page.getByRole('button', { name: 'Continue', exact: true }).click()
    // Not a move the lesson knows about, and it gives the win away.
    await click('f7'); await click('f6')
    await expect(page.getByText('Rf6+ lets your opponent draw.')).toBeVisible()
    await snap('lesson-draws')

    // Many moves win here, and the lesson looks for one of them.
    await go('/lesson/eq-queen-rook')
    await page.getByRole('button', { name: 'Continue', exact: true }).click()
    await expect(page.getByText('it is your move', { exact: false })).toBeVisible()
    await click('a5'); await click('a1')
    await expect(page.getByText('Qa1 also wins. Look for the move this lesson is about.')).toBeVisible()
    await snap('lesson-also-wins')

    await analyze('8/8/8/8/N7/p7/2K5/k7 w - - 0 1')
    const panel = page.getByRole('region', { name: 'Exact result' })
    await expect(panel).toContainText('White wins')
    await snap('analysis')
    await panel.getByRole('button', { name: 'Kb3', exact: true }).click()
    await expect(panel).toContainText('Draw')

    await analyze('8/k7/5R2/3PK3/r7/8/8/8 w - - 0 1')
    await expect(page.getByRole('link', { name: 'download it in Settings' })).toHaveAttribute('href', '#/settings/analysis')

    // Practice: giving the win away is named at once.
    await go('/practice/positions?kind=endgame')
    await page.getByRole('button', { name: 'Walk to a key square' }).click()
    await page.locator('.panel-now .btn.primary').click()
    await expect(page).toHaveURL(/game\//)
    await click('c4'); await click('c5')
    await expect(page.getByText('c5 gave away the win. With best play the game is now a draw.')).toBeVisible()
    await snap('practice')

    await go('/settings/analysis')
    const card = page.locator('section', { has: page.getByRole('heading', { name: 'Endgame tables' }) })
    await card.scrollIntoViewIfNeeded()
    expect(asked).toEqual([])
    // A finished ChessLab only talks to the real server, which tests should leave alone.
    if (process.env.CHESSLAB_EXE) return
    await card.getByRole('button', { name: 'Download' }).click()
    await expect(card.getByRole('button', { name: 'Stop' })).toBeVisible()
    await expect.poll(() => asked.length).toBe(1)
    expect(asked[0]).toMatch(/^\/tables\/3-4-5-(wdl|dtz)\/K\w+vK\w*\.rtb[wz]$/)
    await snap('settings')
    await card.getByRole('button', { name: 'Stop' }).click()
    await expect(card.getByRole('button', { name: 'Download' })).toBeVisible()
    slow = false
    await card.getByRole('button', { name: 'Download' }).click()
    await expect(card.getByRole('alert')).toContainText('The server answered with an error (503)')
  } finally {
    await app.close()
    server.closeAllConnections(); server.close()
    rmSync(profile, { recursive: true, force: true })
  }
})
