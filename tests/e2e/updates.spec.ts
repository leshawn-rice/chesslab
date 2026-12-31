// Looking for a newer version: only when asked, without saying anything about the computer, and with a link instead of a download.
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer, type IncomingHttpHeaders } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { launchApp } from './launch'

test('Settings can look for a newer version', async () => {
  test.skip(!!process.env.CHESSLAB_EXE, 'A finished ChessLab only asks GitHub itself, which tests should leave alone.')
  test.setTimeout(90000)
  const seen: Array<{ url: string; headers: IncomingHttpHeaders }> = []
  let answer = '[{"tag_name":"v0.0.1","body":"Old."}]'
  let silent = false
  const server = createServer((req, res) => { seen.push({ url: req.url!, headers: req.headers }); if (!silent) res.end(answer) })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  const profile = mkdtempSync(join(tmpdir(), 'chesslab-updates-'))
  const env = { ...process.env, CHESSLAB_USER_DATA: profile, CHESSLAB_SITES: `http://127.0.0.1:${(server.address() as AddressInfo).port}` } as Record<string, string>
  delete env.ELECTRON_RUN_AS_NODE
  const app = await launchApp(env)
  try {
    const page = await app.firstWindow()
    const snap = async (n: string) => { if (process.env.CHESSLAB_SHOTS) await page.screenshot({ path: join(process.env.CHESSLAB_SHOTS, `updates-${n}.png`) }) }
    await app.evaluate(({ shell }) => { shell.openExternal = async (url) => { (globalThis as any).opened = url } })
    await page.getByRole('button', { name: 'Skip for now' }).click()
    await page.evaluate(() => { location.hash = '/settings/about' })
    const box = page.getByTestId('updates'), check = box.getByRole('button', { name: 'Check for updates' })
    const mine = await app.evaluate(({ app: a }) => a.getVersion())
    await expect(box.getByText(`You have ChessLab ${mine}`)).toBeVisible()
    expect(seen).toEqual([])

    await check.click()
    await expect(box.getByText('This is the newest version.')).toBeVisible()
    expect(seen.length).toBe(1)
    expect(seen[0].headers['user-agent']).toBe('ChessLab')
    expect(seen[0].headers['accept-language']).toBe('en')
    expect(JSON.stringify(seen[0])).not.toMatch(/electron|chrome|windows|linux|cookie/i)
    expect(JSON.stringify(seen[0])).not.toContain(mine)

    answer = '[{"tag_name":"v99.1.0","html_url":"https://evil.example","body":"Better.\\n\\n- **One** thing\\n- <img src=x onerror=alert(1)>"},{"tag_name":"v99.0.0","body":"Good."}]'
    await check.click()
    await expect(box.getByText('ChessLab 99.1.0 is available')).toBeVisible()
    await expect(box.getByText('Save a backup first')).toBeVisible()
    await expect(box.getByText('One thing')).toBeVisible()
    await expect(box.getByText('<img src=x')).toBeVisible()
    // Saving a backup first does not lose the answer.
    await box.getByRole('link', { name: 'Progress and backup' }).click()
    await expect(page.getByRole('button', { name: 'Save a backup' })).toBeVisible()
    await page.getByRole('link', { name: 'Updates and about' }).click()
    await expect(box.getByText('ChessLab 99.1.0 is available')).toBeVisible()
    await box.scrollIntoViewIfNeeded()
    await snap('newer')
    await box.getByRole('button', { name: 'Open the download page' }).click()
    await expect.poll(() => app.evaluate(() => (globalThis as any).opened)).toBe('https://github.com/leshawn-rice/chesslab/releases/tag/v99.1.0')

    answer = '<html>Please sign in</html>'
    await check.click()
    await expect(box.getByRole('alert')).toContainText('does not understand')
    await snap('odd')
    // Turning the internet off also ends a check that is waiting for its answer.
    silent = true
    await check.click()
    await expect(box.getByRole('button', { name: 'Checking…' })).toBeVisible()
    await expect.poll(() => seen.length).toBe(4)
    const asked = seen.length
    await page.evaluate(() => (window as any).chesslab.invoke('settings:set', 'offline', 'on'))
    await expect(box.getByRole('alert')).toContainText('The check was stopped.')
    await check.click()
    await expect(box.getByRole('alert')).toContainText('Internet is off under Privacy in Settings.')
    expect(seen.length).toBe(asked)
  } finally {
    await app.close()
    server.closeAllConnections()
    server.close()
    rmSync(profile, { recursive: true, force: true })
  }
})
