// Keeps the app open and busy for a while, and checks that it neither grows nor slows down. Runs only when asked: CHESSLAB_LONG=<minutes>.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { launchApp } from './launch'
import { checkReview, finished, go, invoke, playOne, someMoves, startGame } from './play'

const minutes = Number(process.env.CHESSLAB_LONG ?? 0)
const ROUTES = ['/', '/learn', '/puzzles', '/practice', '/practice/threats', '/games', '/stats', '/notebooks', '/bots', '/settings']
const middle = (all: number[]) => [...all].sort((a, b) => a - b)[Math.floor(all.length / 2)]

test('the app stays quick and small through a long session', async () => {
  test.skip(!minutes, 'only when CHESSLAB_LONG says for how many minutes')
  test.setTimeout((minutes + 25) * 60000)
  const profile = mkdtempSync(join(tmpdir(), 'chesslab-long-'))
  const env = { ...process.env, CHESSLAB_USER_DATA: profile } as Record<string, string>
  delete env.ELECTRON_RUN_AS_NODE
  const app = await launchApp(env), problems: string[] = []
  try {
    const page = await app.firstWindow()
    page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()) })
    page.on('pageerror', (e) => problems.push(e.message))
    await page.getByRole('button', { name: 'Skip for now' }).click()
    const seen: Array<{ mb: number; processes: number; nodes: number; answer: number }> = []
    const until = Date.now() + minutes * 60000
    // Four rounds to load everything, and eight at the start and at the end to compare: two for each opponent.
    for (let round = 0; Date.now() < until || round < 20; round++) {
      const answers: number[] = []
      await startGame(page, ['Pip', 'Otto', 'Maia', 'Stockfish'][round % 4])
      for (let i = 0; i < 8; i++) { const ms = await playOne(page); if (ms === null) break; answers.push(ms) }
      await page.getByRole('button', { name: 'Resign' }).click({ timeout: 2000 }).then(() => page.getByRole('button', { name: 'Yes, resign' }).click(), () => undefined)
      // A review from start to end, always of the same length.
      const id = `long-${round}`, moves = someMoves(round + 10, 30)
      await invoke(page, 'games:save', finished(id, moves))
      checkReview(moves, await invoke(page, 'engine:review', id))
      await go(page, '/analysis')
      await expect(page.getByTestId('engine-line').first()).toBeVisible({ timeout: 30000 })
      for (const r of ROUTES) { await go(page, r); await expect(page.locator('h1').first()).toBeVisible() }
      // Games are removed again, so that only what the app forgets to free can add up.
      for (const g of await invoke<Array<{ id: string }>>(page, 'games:list')) await invoke(page, 'games:delete', g.id)
      await page.waitForTimeout(500)
      const now = await app.evaluate(({ app: a }) => { const all = a.getAppMetrics(); return { mb: Math.round(all.reduce((n, p) => n + p.memory.workingSetSize, 0) / 1024), processes: all.length } })
      seen.push({ ...now, nodes: await page.evaluate(() => document.querySelectorAll('*').length), answer: middle(answers) })
      console.log(`round ${round + 1}: ${now.mb} MB, ${now.processes} processes, answers in about ${middle(answers)} ms`)
    }
    // The first rounds load the engines and networks, one kind of opponent in each.
    const early = seen.slice(4, 12), late = seen.slice(-8)
    const mid = (part: typeof seen, k: 'mb' | 'nodes' | 'answer') => middle(part.map((s) => s[k]))
    // Memory can take 15 rounds to reach its level, so the second quarter is compared with the last one.
    const quarter = Math.floor(seen.length / 4)
    expect(mid(seen.slice(-quarter), 'mb'), 'memory in MB').toBeLessThan(mid(seen.slice(Math.max(8, quarter), 2 * quarter), 'mb') + 75)
    expect(Math.max(...late.map((s) => s.processes)), 'processes').toBeLessThanOrEqual(Math.max(...early.map((s) => s.processes)) + 1)
    expect(mid(late, 'nodes'), 'parts of the page').toBeLessThan(mid(early, 'nodes') * 1.2 + 50)
    expect(mid(late, 'answer'), 'time for an answer in ms').toBeLessThan(mid(early, 'answer') * 2 + 1500)
    expect(problems).toEqual([])
  } finally {
    await app.close()
    rmSync(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 300 })
  }
})
