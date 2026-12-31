// Sharing games: nowhere suggested, off until the word is typed, and nothing sent but what was shown.
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer, type IncomingHttpHeaders } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, test, type Page } from '@playwright/test'
import { launchApp } from './launch'

const MOVES = 'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 d2d3 f8c5 e1g1 d7d6 c2c3 c8g4 h2h3 g4h5 g2g4 h5g6 b2b4 c5b6 a2a4 a7a5'.split(' ')
const save = (page: Page, id: string) => page.evaluate(([id, moves]) => (window as any).chesslab.invoke('games:save', {
  id, createdAt: new Date().toISOString(), updatedAt: '', botId: 'milo', botName: 'Milo', botRating: 800, playerColor: 'w', startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  moves, evals: null, result: '1-0', ending: 'Milo resigned', clock: { minutes: 10, increment: 0 }, timeLeft: [1, 2], assisted: false
}), [id, MOVES] as const)

test('games are shared only after typing the word, and exactly as shown', async () => {
  test.setTimeout(90000)
  const seen: Array<{ method?: string; url?: string; headers: IncomingHttpHeaders; body: string }> = []
  const server = createServer((req, res) => { let body = ''; req.on('data', (d) => { body += d }).on('end', () => { seen.push({ method: req.method, url: req.url, headers: req.headers, body }); res.statusCode = 202; res.end() }) })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  const profile = mkdtempSync(join(tmpdir(), 'chesslab-share-'))
  const env = { ...process.env, CHESSLAB_USER_DATA: profile, CHESSLAB_SITES: `http://127.0.0.1:${(server.address() as AddressInfo).port}` } as Record<string, string>
  delete env.ELECTRON_RUN_AS_NODE
  let app = await launchApp(env)
  try {
    let page = await app.firstWindow()
    const snap = async (n: string) => { if (process.env.CHESSLAB_SHOTS) await page.screenshot({ path: join(process.env.CHESSLAB_SHOTS, `share-${n}.png`) }) }
    await page.getByRole('button', { name: 'Skip for now' }).click()
    await page.evaluate(() => { location.hash = '/settings/privacy' })
    await page.getByText('What ChessLab sends, and when').click()
    await expect(page.getByText('is off, and stays off unless you turn it on')).toBeVisible()
    await page.getByRole('link', { name: 'What it would send' }).click()

    const box = page.getByTestId('share'), field = box.getByLabel('type SHARE'), button = box.getByRole('button', { name: 'Share my games' })
    await expect(box.getByRole('heading', { name: 'Sharing is off' })).toBeVisible()
    await expect(box.getByText('deleted within 12 months of arriving')).toBeVisible()
    await expect(box.getByTestId('share-text')).toContainText('"bot":"milo"')
    await snap('off')
    await field.fill('yes')
    await expect(button).toBeDisabled()
    await field.fill('share')
    await button.scrollIntoViewIfNeeded()
    await snap('word')
    await button.click()
    await expect(box.getByRole('heading', { name: 'Sharing is on' })).toBeVisible()

    await save(page, 'one')
    await save(page, 'two')
    await page.evaluate(() => { location.hash = '/settings' })
    await page.evaluate(() => { location.hash = '/settings/share' })
    await expect(box.getByTestId('share-waiting')).toHaveCount(2)
    await box.getByRole('button', { name: /^Do not send/ }).first().click()
    await expect(box.getByTestId('share-waiting')).toHaveCount(1)
    await box.getByText('Show what is sent').click()
    const shown = await box.getByTestId('share-text').textContent()
    expect(shown).not.toMatch(/"(one|two)"|20\d\d-/)
    await box.getByText('Waiting to be sent').scrollIntoViewIfNeeded()
    await snap('waiting')
    expect(seen).toEqual([])

    // A day later.
    await app.close()
    const db = new DatabaseSync(join(profile, 'chesslab.sqlite'))
    db.exec("UPDATE shared SET at = '2020-01-01T00:00:00.000Z' WHERE state = 'waiting'")
    db.close()
    app = await launchApp(env)
    page = await app.firstWindow()
    await save(page, 'three')
    await expect.poll(() => seen.length).toBe(1)
    expect(seen[0]).toMatchObject({ method: 'POST', url: '/v1/games', body: `[${shown}]` })
    expect(seen[0].headers['user-agent']).toBe('ChessLab')
    // The server needs the length, and takes a request with an origin for one from a website.
    expect(seen[0].headers['content-length']).toBe(String(Buffer.byteLength(seen[0].body)))
    expect(seen[0].headers).not.toHaveProperty('origin')
    expect(JSON.stringify(seen[0].headers)).not.toMatch(/electron|chrome|windows|linux|cookie/i)
    await page.evaluate(() => { location.hash = '/settings/share' })
    await expect(page.getByText('1 game has been sent since you turned it on.')).toBeVisible()
    await page.getByRole('button', { name: 'Turn off' }).click()
    await expect(page.getByRole('heading', { name: 'Sharing is off' })).toBeVisible()
    await snap('off-again')
  } finally {
    await app.close()
    server.closeAllConnections()
    server.close()
    rmSync(profile, { recursive: true, force: true })
  }
})

test('the app as it is released names the real server, and puts no game on the list by itself', async () => {
  const profile = mkdtempSync(join(tmpdir(), 'chesslab-share-'))
  const env = { ...process.env, CHESSLAB_USER_DATA: profile } as Record<string, string>
  delete env.ELECTRON_RUN_AS_NODE
  delete env.CHESSLAB_SITES
  const app = await launchApp(env)
  try {
    const page = await app.firstWindow()
    await page.getByRole('button', { name: 'Skip for now' }).click()
    await save(page, 'one')
    await page.evaluate(() => { location.hash = '/settings/share' })
    await expect(page.getByRole('heading', { name: 'Sharing is off' })).toBeVisible()
    await expect(page.getByText('api.freechesslab.com')).toBeVisible()
    // Nothing is turned on in this test, because the server is real.
    expect(await page.evaluate(() => (window as any).chesslab.invoke('share:status'))).toMatchObject({ on: false, asksAgain: false, waiting: [], sent: 0 })
    const db = new DatabaseSync(join(profile, 'chesslab.sqlite'))
    expect(db.prepare('SELECT count(*) n FROM shared').get()).toEqual({ n: 0 })
    db.close()
  } finally {
    await app.close()
    rmSync(profile, { recursive: true, force: true })
  }
})
