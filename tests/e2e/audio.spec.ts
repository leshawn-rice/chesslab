import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { launchApp } from './launch'

test('sounds play, lessons are read aloud, and both can be turned off', async () => {
  test.skip(!existsSync('models/voice/model.onnx'), 'The voices have not been downloaded.')
  const profile = mkdtempSync(join(tmpdir(), 'chesslab-audio-'))
  const env = { ...process.env, CHESSLAB_USER_DATA: profile } as Record<string, string>
  delete env.ELECTRON_RUN_AS_NODE
  const app = await launchApp(env)
  try {
    const page = await app.firstWindow()
    const problems: string[] = []
    page.on('pageerror', (e) => problems.push(e.message))
    // Counts what is played: sounds use the sound card's rate, and the voice uses 24 kHz.
    await page.evaluate(() => {
      const w = window as unknown as { played: { sounds: number; voice: number } }
      w.played = { sounds: 0, voice: 0 }
      const start = AudioBufferSourceNode.prototype.start
      AudioBufferSourceNode.prototype.start = function (...a) { w.played[this.buffer!.sampleRate === 24000 ? 'voice' : 'sounds']++; return start.apply(this, a) }
    })
    const played = () => page.evaluate(() => (window as unknown as { played: { sounds: number; voice: number } }).played)
    const set = (group: string, value: string) => page.getByRole('group', { name: group, exact: true }).getByRole('button', { name: value, exact: true }).click()
    const nav = (name: string) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name, exact: true }).click()
    const part = (name: string) => page.getByRole('navigation', { name: 'Settings sections' }).getByRole('link', { name }).click()
    const openLesson = () => page.evaluate(() => { location.hash = '#/lesson/wm-value' })

    await nav('Settings')
    await part('Sound and voice')
    await set('Read aloud automatically', 'On')
    await openLesson()
    await expect(page.getByRole('button', { name: 'Stop', exact: true })).toBeVisible({ timeout: 20000 })
    await expect.poll(async () => (await played()).voice, { timeout: 20000 }).toBeGreaterThan(0)
    // The words being read are marked on the page, and wait while the voice is paused.
    const marked = () => page.evaluate(() => [...(CSS.highlights.get('spoken') ?? [])].map(String).join())
    await expect.poll(marked).not.toBe('')
    await page.getByRole('button', { name: 'Pause', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Resume', exact: true })).toBeVisible()
    const at = await marked(), parts = (await played()).voice
    await page.waitForTimeout(3000)
    expect(await marked()).toBe(at)
    expect((await played()).voice).toBe(parts)
    await page.getByRole('button', { name: 'Resume', exact: true }).click()
    await expect.poll(marked, { timeout: 20000 }).not.toBe(at)
    await page.getByRole('button', { name: 'Stop', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Listen' })).toBeVisible()

    const before = (await played()).sounds
    await page.getByRole('button', { name: 'Continue' }).click()
    await page.getByRole('button', { name: /Yes, you gain/ }).click()
    await expect.poll(async () => (await played()).sounds).toBe(before + 1)
    await page.getByRole('button', { name: 'Continue' }).click()
    await page.locator('[data-square="c3"]').click()
    await page.locator('[data-square="d5"]').click()
    // The knock of the capture, and the right-answer sound.
    await expect.poll(async () => (await played()).sounds).toBe(before + 3)

    await nav('Settings')
    await part('Sound and voice')
    await set('Sounds', 'Off')
    await set('Voice', 'Off')
    const quiet = await played()
    await openLesson()
    await expect(page.getByRole('button', { name: 'Finish' }).or(page.getByRole('button', { name: 'Continue' }))).toBeVisible()
    await expect(page.getByRole('button', { name: 'Listen' })).toHaveCount(0)
    expect(await played()).toEqual(quiet)
    expect(problems).toEqual([])
  } finally {
    await app.close()
    rmSync(profile, { recursive: true, force: true })
  }
})

test('closing while the voice is preparing speech ends cleanly', async () => {
  test.skip(!existsSync('models/voice/model.onnx'), 'The voices have not been downloaded.')
  const profile = mkdtempSync(join(tmpdir(), 'chesslab-audio-'))
  const env = { ...process.env, CHESSLAB_USER_DATA: profile } as Record<string, string>
  delete env.ELECTRON_RUN_AS_NODE
  try {
    // While the model loads, and while it is reading.
    for (const wait of [150, 2500]) {
      const app = await launchApp(env)
      const page = await app.firstWindow()
      const code = new Promise<number | null>((r) => app.process().once('exit', r))
      await page.evaluate(() => { for (let i = 0; i < 4; i++) void window.chesslab.invoke('voice:say', { text: `Part ${i}. ${'The knight on the rim is dim, so bring it back to the center. '.repeat(4)}`, voice: 'af_heart', speed: 1 }).catch(() => undefined) })
      await page.waitForTimeout(wait)
      const started = Date.now()
      await app.evaluate(({ app }) => app.quit()).catch(() => undefined)
      expect(await code).toBe(0)
      // Only the passage in progress is finished, not all four.
      expect(Date.now() - started).toBeLessThan(9000)
    }
  } finally { rmSync(profile, { recursive: true, force: true }) }
})


test('the coach gets its opening lines ready in spare time, and begins with one that is ready', async () => {
  test.skip(!existsSync('models/voice/model.onnx'), 'The voices have not been downloaded.')
  const profile = mkdtempSync(join(tmpdir(), 'chesslab-audio-'))
  const env = { ...process.env, CHESSLAB_USER_DATA: profile } as Record<string, string>
  delete env.ELECTRON_RUN_AS_NODE
  const app = await launchApp(env)
  try {
    const page = await app.firstWindow()
    const made = () => readdirSync(join(profile, 'voice-lines')).length
    await page.evaluate(() => window.chesslab.invoke('coach:warm', { model: false }))
    await expect.poll(made, { timeout: 30000 }).toBeGreaterThan(1)
    // Looking ahead in a review forgets other work, but not these lines.
    await page.evaluate(() => window.chesslab.invoke('coach:ahead', []))
    const before = made()
    await expect.poll(made, { timeout: 60000 }).toBeGreaterThan(before + 9)
    // One line of each kind is made before the second of any, so some for the best move are ready and some are not.
    const was = { cp: 20, best: 'b2b3' }, now = { cp: 20, best: 'a7a6' }
    const view = { startFen: '4k3/p7/8/8/8/8/1P6/4K3 w - - 0 1', moves: ['b2b3'], color: 'w' as const, playing: false, seed: 15, evals: [was, now] as [typeof was, typeof now] }
    const [one, two] = await page.evaluate(async (v) => [await window.chesslab.invoke('coach:comment', v), await window.chesslab.invoke('coach:comment', v)], view)
    expect(one.verdict).toBe('best')
    expect(two.lead).toBe(one.lead)
    // It was made before, so it comes at once.
    const took = await page.evaluate(async (text) => { const at = performance.now(); await window.chesslab.invoke('voice:say', { text, voice: 'af_heart', speed: 1 }); return performance.now() - at }, one.lead)
    expect(took).toBeLessThan(150)

    // The names of a game's openings are made before the other lines, and the comment begins with the one that was made.
    const game = { startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', moves: ['e2e4', 'c7c5'], color: 'w' as const, playing: false, seed: 3 }
    const count = made()
    await page.evaluate((v) => window.chesslab.invoke('coach:openings', v), game)
    await expect.poll(made, { timeout: 30000 }).toBeGreaterThanOrEqual(count + 2)
    const named = await page.evaluate(async (v) => {
      const { lead } = await window.chesslab.invoke('coach:comment', { ...v, evals: [{ cp: 20, best: 'e7e5' }, { cp: 20, best: 'g1f3' }] })
      const at = performance.now()
      await window.chesslab.invoke('voice:say', { text: lead, voice: 'af_heart', speed: 1 })
      return { lead, took: performance.now() - at }
    }, game)
    expect(named.lead).toContain('the Sicilian Defense')
    expect(named.took).toBeLessThan(150)
  } finally {
    await app.close()
    rmSync(profile, { recursive: true, force: true })
  }
})
