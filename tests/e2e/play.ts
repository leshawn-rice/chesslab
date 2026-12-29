// What the tests of a busy app have in common: games to review, and moves that keep a game going.
import { expect, type Page } from '@playwright/test'
import { Chess } from 'chess.js'

export const START = new Chess().fen()
export const invoke = <T = any>(page: Page, channel: string, ...args: unknown[]): Promise<T> => page.evaluate(([c, a]) => (window as any).chesslab.invoke(c, ...(a as unknown[])), [channel, args] as const)
export const go = (page: Page, route: string) => page.evaluate((r) => { location.hash = r }, `#${route}`)
export const boardFen = async (page: Page) => (await page.getByTestId('board').getAttribute('data-fen'))!

/** A game of random legal moves, always the same one for a number. */
export function someMoves(seed: number, plies: number): string[] {
  let n = seed * 7919 + 1
  const next = () => (n = (n * 16807) % 2147483647) / 2147483647
  for (;;) {
    const c = new Chess()
    while (c.history().length < plies && !c.isGameOver()) { const all = c.moves({ verbose: true }); c.move(all[Math.floor(next() * all.length)]) }
    if (c.history().length === plies) return c.history({ verbose: true }).map((m) => m.lan)
  }
}
export const finished = (id: string, moves: string[]) => ({
  id, createdAt: '2026-12-01T10:00:00Z', updatedAt: '', botId: 'pip', botName: 'Pip', botRating: 250, playerColor: 'w', startFen: START, moves, result: '0-1', ending: 'You resigned', clock: null, timeLeft: null, assisted: false, evals: null
})

/** Plays one move for White and waits for the answer. Returns how long that took, or null when the game is over. */
export async function playOne(page: Page, patience = 45000): Promise<number | null> {
  const c = new Chess(await boardFen(page))
  const good = c.moves({ verbose: true }).filter((m) => !m.promotion && !new Chess(m.after).isGameOver())
  if (c.turn() !== 'w' || !good.length) return null
  // Captures first, then moves of pawns and pieces in turn, so that games go somewhere.
  const m = good.find((x) => x.captured) ?? good[(c.moveNumber() * 5) % good.length]
  await page.locator(`[data-square="${m.from}"]`).click()
  await page.locator(`[data-square="${m.to}"]`).click()
  const began = Date.now()
  await expect.poll(async () => (await boardFen(page)).split(' ')[0], { timeout: 5000 }).not.toBe(c.fen().split(' ')[0])
  await expect.poll(async () => { const now = new Chess(await boardFen(page)); return now.isGameOver() || now.turn() === 'w' }, { timeout: patience, intervals: [100] }).toBe(true)
  return new Chess(await boardFen(page)).isGameOver() ? null : Date.now() - began
}
export async function startGame(page: Page, bot: string): Promise<void> {
  await go(page, '/play')
  await page.getByRole('button', { name: new RegExp(`^\\S+ ${bot}|^${bot}`) }).first().click()
  await page.getByRole('button', { name: 'White', exact: true }).click()
  await page.getByRole('button', { name: 'Start game' }).click()
  await expect(page.getByTestId('board')).toBeVisible()
}

/** Every score belongs to its own position: the best move is legal there, and so is the line. */
export function checkReview(moves: string[], evals: Array<{ best: string | null; line?: string[] }>): void {
  expect(evals).toHaveLength(moves.length + 1)
  const c = new Chess()
  evals.forEach((e, i) => {
    const x = new Chess(c.fen())
    if (!x.isGameOver()) expect(e.best, `ply ${i}`).toBeTruthy()
    for (const uci of e.line?.length ? e.line : e.best ? [e.best] : []) expect(() => x.move(uci), `ply ${i}: ${uci}`).not.toThrow()
    if (e.best && e.line?.length) expect(e.line[0]).toBe(e.best)
    if (i < moves.length) c.move(moves[i])
  })
}
