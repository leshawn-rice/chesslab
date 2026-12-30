// Plays every lesson the unit tests can only read: each move, reply and answer, in the real app.
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { launchApp } from './launch'
import { Chess } from 'chess.js'
import { parse } from 'yaml'
import { CourseSchema, readGame } from '../../src/shared/content'

const courses = readdirSync('content/courses').filter((f) => f.endsWith('.yaml') && !f.startsWith('video-')).map((f) => CourseSchema.parse(parse(readFileSync(`content/courses/${f}`, 'utf8'))))
test.describe.configure({ mode: 'parallel' })

for (const course of courses)
  test(`every lesson in ${course.title} can be finished`, async () => {
    test.setTimeout(600000)
    const profile = mkdtempSync(join(tmpdir(), 'chesslab-lessons-'))
    const env = { ...process.env, CHESSLAB_USER_DATA: profile } as Record<string, string>
    delete env.ELECTRON_RUN_AS_NODE
    const app = await launchApp(env)
    try {
      const page = await app.firstWindow()
      const problems: string[] = []
      page.on('pageerror', (e) => problems.push(e.message))
      const fen = () => page.getByTestId('board').getAttribute('data-fen')
      const click = (s: string) => page.locator(`[data-square="${s}"]`).click()
      for (const lesson of course.lessons)
        await test.step(lesson.id, async () => {
          await page.evaluate((id) => { location.hash = `/lesson/${id}` }, lesson.id)
          await expect(page.getByRole('heading', { name: lesson.title, exact: true, level: 1 })).toBeVisible()
          for (const [i, s] of lesson.steps.entries()) {
            const at = `${lesson.id} step ${i + 1}`
            if (s.type === 'game') {
              const { moves, stops } = readGame(s)
              // The first game runs by itself. The others are stepped through, which is quicker.
              const on = page.getByRole('button', { name: lesson === course.lessons[0] ? /^(Start the game|Play on)$/ : 'Next move' })
              const forward = async () => { if (await on.isEnabled({ timeout: 100 }).catch(() => false)) await on.click({ timeout: 1000 }).catch(() => {}); else await page.waitForTimeout(50) }
              const done = page.getByText(`You answered ${stops.length} of ${stops.length} questions at the first try.`)
              for (const q of stops) {
                const asks = page.getByText(q.prompt, { exact: true })
                while (!(await asks.isVisible())) await forward()
                await expect.poll(fen, { message: `${at}, ${q.at}` }).toBe(q.ask === 'why' ? q.played.after : q.played.before)
                if (q.ask === 'move') {
                  await click(q.played.uci.slice(0, 2))
                  await click(q.played.uci.slice(2, 4))
                } else await page.getByRole('button', { name: q.options[q.answer], exact: true }).click()
                await expect(page.getByText('Correct.'), `${at}, ${q.at}`).toBeVisible()
              }
              while (!(await done.isVisible())) await forward()
              await expect.poll(fen).toBe(moves.at(-1)!.after)
            }
            if (s.type === 'choice') await page.getByRole('button', { name: s.options[s.answer], exact: true }).click()
            if (s.type === 'move') {
              const g = new Chess(s.fen)
              for (const [ply, san] of s.line.entries()) {
                // The other side answers by itself, and on a busy computer that can be over before anyone looks.
                if (ply % 2) { g.move(san); continue }
                await expect.poll(fen, { message: `${at} before ${san}` }).toBe(g.fen())
                const m = g.move(san)
                await click(m.from)
                await click(m.to)
                if (m.promotion) await page.getByRole('button', { name: { q: 'Queen', r: 'Rook', b: 'Bishop', n: 'Knight' }[m.promotion as string] }).click()
              }
            }
            if (s.type === 'choice' || s.type === 'move') await expect(page.getByText('Correct.'), at).toBeVisible()
            await page.getByRole('button', { name: s.type === 'play' ? 'Skip' : i === lesson.steps.length - 1 ? 'Finish' : 'Continue', exact: true }).click()
          }
          await expect(page.getByRole('heading', { name: 'Lesson complete' })).toBeVisible()
          if (lesson.playOut) {
            await page.getByRole('button', { name: 'Play it out' }).click()
            await expect(page).toHaveURL(/game\//)
          }
        })
      expect(problems).toEqual([])
    } finally {
      await app.close()
      rmSync(profile, { recursive: true, force: true })
    }
  })

test('a move that is as good as the answer is not marked wrong', async () => {
  const profile = mkdtempSync(join(tmpdir(), 'chesslab-lessons-'))
  const env = { ...process.env, CHESSLAB_USER_DATA: profile } as Record<string, string>
  delete env.ELECTRON_RUN_AS_NODE
  const app = await launchApp(env)
  try {
    const page = await app.firstWindow()
    const play = async (uci: string) => { for (const s of [uci.slice(0, 2), uci.slice(2)]) await page.locator(`[data-square="${s}"]`).click() }
    const step = courses.flatMap((c) => c.lessons).find((l) => l.id === 'mg-minority')!.steps[1]
    if (step.type !== 'move') throw new Error('expected a move')
    const fen = () => page.getByTestId('board').getAttribute('data-fen')
    await page.evaluate(() => { location.hash = '/lesson/mg-minority' })
    await page.getByRole('button', { name: 'Continue', exact: true }).click()
    await expect.poll(fen).toBe(step.fen)
    // One that only Stockfish knows, and one that the lesson lists.
    expect(step.good).toContain('h3')
    for (const san of ['Rac1', 'h3']) {
      const good = new Chess(step.fen).move(san)
      await play(good.from + good.to)
      await expect(page.locator('.note.info')).toContainText(`${san} is a good move too`)
      await expect.poll(fen).toBe(step.fen)
      await expect(page.getByText('Correct.')).toHaveCount(0)
    }
    const bad = new Chess(step.fen).move('Bxh7+')
    await play(bad.from + bad.to)
    await expect(page.locator('.note.bad')).toBeVisible()
  } finally {
    await app.close()
    rmSync(profile, { recursive: true, force: true })
  }
})
