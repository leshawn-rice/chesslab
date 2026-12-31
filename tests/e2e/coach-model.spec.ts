// The coach's own model: offered on Home, downloaded with a pause and a restart, tried out and turned on.
// With CHESSLAB_MODEL set to Gemma 4 E4B, the whole way is tried with the real file. Otherwise a small file stands in, which fails the test at the end.
import { createHash } from 'node:crypto'
import { closeSync, createReadStream, mkdtempSync, openSync, readSync, rmSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { expect, test } from '@playwright/test'
import { launchApp } from './launch'

test('the coach gets a model with one button', async () => {
  test.skip(!!process.env.CHESSLAB_EXE, 'A finished ChessLab downloads the real model, which is several GB.')
  test.setTimeout(400000)
  const real = process.env.CHESSLAB_MODEL
  const small = Buffer.alloc(3_000_000, 'not a model ')
  const size = real ? statSync(real).size : small.length
  const sha256 = real ? '676c35070db6dbe52f93e9c864ee0fba4eddea94b9c875d9cb10daff453fbaee' : createHash('sha256').update(small).digest('hex')
  const firstPart = Buffer.alloc(1_000_000)
  if (real) { const f = openSync(real, 'r'); readSync(f, firstPart, 0, firstPart.length, 0); closeSync(f) }
  let stall = true
  const asked: (string | undefined)[] = []
  const server = createServer((req, res) => {
    asked.push(req.headers.range)
    const from = Number(/bytes=(\d+)-/.exec(req.headers.range ?? '')?.[1] ?? 0)
    res.writeHead(from ? 206 : 200, { 'Content-Length': size - from, ...(from ? { 'Content-Range': `bytes ${from}-${size - 1}/${size}` } : {}) })
    if (stall) return void res.write(real ? firstPart : small.subarray(0, 1_000_000))
    if (real) createReadStream(real, { start: from }).pipe(res)
    else res.end(small.subarray(from))
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  const profile = mkdtempSync(join(tmpdir(), 'chesslab-coach-'))
  const file = real ? basename(real) : 'small.gguf'
  const env = { ...process.env, CHESSLAB_USER_DATA: profile, CHESSLAB_SITES: url, CHESSLAB_MODELS: JSON.stringify([{ id: 'e4b', name: 'Gemma 4 E4B', file, bytes: size, sha256, card: 0, url: `${url}/${file}` }]) } as Record<string, string>
  delete env.ELECTRON_RUN_AS_NODE
  const shot = process.env.CHESSLAB_SHOTS
  let app = await launchApp(env)
  try {
    let page = await app.firstWindow()
    const snap = async (n: string) => { if (shot) await page.screenshot({ path: join(shot, `coach-${n}.png`) }) }
    await page.getByRole('button', { name: 'Skip for now' }).click()
    let box = page.getByTestId('easy-coach')
    await expect(box.getByRole('heading', { name: 'Let the coach talk with you' })).toBeVisible({ timeout: 20000 })
    await snap('home')
    // Nothing goes online before the button.
    expect(asked).toEqual([])
    await box.getByRole('button', { name: 'Set up the coach' }).click()
    await expect(box.getByRole('progressbar', { name: 'Download' })).toHaveAttribute('value', '1000000')
    await snap('downloading')
    await box.getByRole('button', { name: 'Pause' }).click()
    await expect(box.getByText(', paused')).toBeVisible()
    await app.close()

    app = await launchApp(env)
    page = await app.firstWindow()
    box = page.getByTestId('easy-coach')
    await expect(box.getByText(', paused')).toBeVisible({ timeout: 20000 })
    await snap('paused')
    stall = false
    await page.evaluate(() => { location.hash = '/settings/coach' })
    await box.getByRole('button', { name: 'Go on' }).click()
    if (!real) {
      await expect(box.getByRole('alert')).toContainText('The model did not start on this computer. The file itself is fine.', { timeout: 60000 })
      await snap('failed')
    } else {
      await expect(box.getByText('It works.')).toBeVisible({ timeout: 300000 })
      await expect(page.getByText('Stop using it')).toBeVisible()
      await snap('works')
      await box.getByRole('button', { name: 'Stop using it' }).click()
      await expect(box.getByRole('button', { name: 'Turn it on' })).toBeVisible()
      await box.getByRole('button', { name: 'Turn it on' }).click()
      await expect(box.getByText('It works.')).toBeVisible({ timeout: 120000 })
      // The way out for a graphics card that cannot do it, which is only offered after a failure.
      await box.getByRole('button', { name: 'Stop using it' }).click()
      await page.evaluate(() => (window as any).chesslab.invoke('model:setup', 'start', 'e4b', true))
      await expect.poll(() => page.evaluate(async () => { const s = await (window as any).chesslab.invoke('model:status'); return s.on && s.alone && s.state === 'ready' && !!s.test }), { timeout: 200000 }).toBe(true)
      await page.reload()
      await expect(box.getByRole('button', { name: 'Use the graphics card again' })).toBeVisible()
      await snap('alone')
      await box.getByRole('button', { name: 'Use the graphics card again' }).click()
      await expect(box.getByRole('button', { name: 'Stop using it' })).toBeVisible({ timeout: 120000 })
      await expect(box.getByRole('button', { name: 'Use the graphics card again' })).toHaveCount(0)
    }
    expect(asked).toEqual([undefined, 'bytes=1000000-'])
    await box.getByRole('button', { name: 'Delete the model' }).click()
    await box.getByRole('button', { name: 'Delete', exact: true }).click()
    await expect(box.getByRole('button', { name: 'Set up the coach' })).toBeVisible()
    await page.evaluate(() => { location.hash = '/coach' })
    await page.getByRole('link', { name: 'Set up the coach' }).click()
    await expect(box.getByRole('button', { name: 'Set up the coach' })).toBeVisible()
    await snap('page')
    // Turned down once, it does not come back on Home.
    await page.evaluate(() => { location.hash = '/' })
    await box.getByRole('button', { name: 'No, thanks' }).click()
    await expect(box).toHaveCount(0)
  } finally {
    await app.close()
    server.closeAllConnections()
    server.close()
    rmSync(profile, { recursive: true, force: true })
  }
})
