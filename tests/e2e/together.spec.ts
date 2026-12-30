// A game, two reviews and the analysis board at the same time. Nothing may mix up its answers with those of another.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { Chess } from 'chess.js'
import { launchApp } from './launch'
import { boardFen, checkReview, finished, go, invoke, playOne, someMoves, startGame } from './play'

test('a game, reviews and the analysis board work at the same time', async () => {
  test.setTimeout(600000)
  const profile = mkdtempSync(join(tmpdir(), 'chesslab-together-'))
  const env = { ...process.env, CHESSLAB_USER_DATA: profile } as Record<string, string>
  delete env.ELECTRON_RUN_AS_NODE
  const app = await launchApp(env), problems: string[] = []
  try {
    const page = await app.firstWindow()
    page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()) })
    page.on('pageerror', (e) => problems.push(e.message))
    await page.getByRole('button', { name: 'Skip for now' }).click()
    const games = { one: someMoves(1, 60), two: someMoves(2, 50) }
    for (const [id, moves] of Object.entries(games)) await invoke(page, 'games:save', finished(id, moves))
    await page.reload()

    await startGame(page, 'Stockfish')
    const game = page.url().split('#')[1]
    expect(await playOne(page)).not.toBeNull()

    // Both reviews run from here on, while the game goes on and the analysis board looks at other positions.
    await page.evaluate(() => {
      const w = window as any
      w.reviews = {}
      for (const id of ['one', 'two']) w.chesslab.invoke('engine:review', id, { background: id === 'two' }).then((e: unknown) => { w.reviews[id] = e }, (e: Error) => { w.reviews[id] = e.message })
    })
    const done = () => page.evaluate(() => Object.keys((window as any).reviews).length)
    let rounds = 0
    for (; rounds < 3 || (rounds < 40 && (await done()) < 2); rounds++) {
      await go(page, '/analysis')
      await page.getByRole('button', { name: 'New board' }).click()
      for (const [from, to] of [['e2', 'e4'], [['e7', 'e5'], ['c7', 'c5'], ['e7', 'e6']][rounds % 3]]) {
        await page.locator(`[data-square="${from}"]`).click()
        await page.locator(`[data-square="${to}"]`).click()
      }
      // The lines on show belong to this position: the first move of each is one that White can play here.
      const c = new Chess(await boardFen(page))
      expect(c.turn()).toBe('w')
      await expect(page.getByTestId('engine-line').first()).toContainText('2. ', { timeout: 30000 })
      for (const line of await page.getByTestId('engine-line').locator('span').allInnerTexts()) {
        const san = /^2\. (\S+)/.exec(line)?.[1]
        expect(san, line).toBeTruthy()
        expect(c.moves(), line).toContain(san)
      }
      await go(page, game)
      await expect(page.getByTestId('board')).toBeVisible()
      if ((await playOne(page)) === null) break
    }
    // Opening a review that is still running, or just finished, shows it.
    await go(page, '/review/one')
    await expect.poll(done, { timeout: 300000, intervals: [1000] }).toBe(2)
    const reviews = await page.evaluate(() => (window as any).reviews)
    for (const [id, moves] of Object.entries(games)) { expect(Array.isArray(reviews[id]), String(reviews[id])).toBe(true); checkReview(moves, reviews[id]) }
    await expect(page.getByTestId('moves').getByRole('button').first()).toBeVisible()
    console.log(`${rounds} rounds while the reviews ran`)

    // Everything was saved, also the game that was played in between.
    const saved = await invoke<Array<{ id: string; moves: string[]; evals: unknown[] | null }>>(page, 'games:list')
    for (const [id, moves] of Object.entries(games)) expect(saved.find((g) => g.id === id)?.evals).toHaveLength(moves.length + 1)
    const played = saved.find((g) => game.endsWith(g.id))!
    expect(played.moves.length).toBeGreaterThanOrEqual(6)
    const c = new Chess()
    for (const m of played.moves) c.move(m)
    expect(problems).toEqual([])
  } finally {
    await app.close()
    rmSync(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 300 })
  }
})
