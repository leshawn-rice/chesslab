// A conversation with the coach about 1. e4 d5 2. Nc3 d4 in a review. It once answered three of these questions with the same words.
// With CHESSLAB_MODEL set to a GGUF file, the same is tried with that model, and with questions that only a model understands.
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { expect, test } from '@playwright/test'
import { launchApp } from './launch'

const PGN = '[White "You"]\n[Black "Greta"]\n[Result "1-0"]\n\n1. e4 d5 2. Nc3 d4 3. Nd5 e5 4. d3 Qxd5 5. exd5 Ne7 6. Nf3 c6 7. Nxe5 cxd5 8. Bf4 Bf5 9. Qf3 Bxd3 10. cxd3 Kd8 1-0'

test('the coach follows a conversation about the moves that are meant', async () => {
  const model = process.env.CHESSLAB_MODEL
  test.setTimeout(model ? 900_000 : 90_000)
  const profile = mkdtempSync(join(tmpdir(), 'chesslab-talk-'))
  const env = { ...process.env, CHESSLAB_USER_DATA: profile } as Record<string, string>
  delete env.ELECTRON_RUN_AS_NODE
  const app = await launchApp(env)
  try {
    const page = await app.firstWindow()
    const call = (channel: string, ...args: unknown[]) => page.evaluate(([c, a]) => (window as any).chesslab.invoke(c, ...(a as unknown[])), [channel, args] as const)
    await call('settings:set', 'voiceOn', 'off')
    if (model) {
      await app.evaluate(({ dialog }, file) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] }) }, model)
      await call('ai:pickModel')
      await call('settings:set', 'coachUrl', 'llama.cpp')
      await call('settings:set', 'coachModel', basename(model))
    }
    await call('games:import', [PGN])
    await page.reload()
    await page.getByRole('navigation').getByRole('link', { name: 'My games' }).click()
    await page.getByTestId('game-row').first().getByRole('link', { name: 'Review' }).click()
    await expect(page.getByTestId('accuracy')).toBeVisible({ timeout: 60000 })
    await page.getByTestId('moves').getByRole('button', { name: /^e4/ }).click()
    const side = page.getByRole('button', { name: 'Yes, I played White' })
    await side.click({ timeout: 3000 }).catch(() => undefined)
    const box = page.getByLabel('Ask the coach')
    const ask = async (question: string) => {
      await box.fill(question)
      await page.getByRole('button', { name: 'Send question' }).click()
      const line = page.locator('.coach-line').filter({ has: page.locator('.asked') }).last()
      await expect(line.locator('.asked')).toHaveText(question)
      await expect(line.locator('.dots')).toHaveCount(0, { timeout: 200_000 })
      const said = (await line.locator('p').nth(1).innerText()).trim()
      if (model) console.log(`> ${question}\n${said}\n`)
      return said
    }
    // "Why?" stays with the move that the answer picked, although the board shows an earlier position.
    const worst = /when (?:you|White|Black) played (\S+?)\./.exec(await ask('What was my biggest mistake?'))?.[1]
    expect(worst).toBeTruthy()
    expect(await ask('why?')).toContain(worst)
    await page.getByTestId('moves').getByRole('button', { name: /^d4/ }).click()
    expect(await ask('whats the best move for white here?')).toMatch(/^The best move for (you|White) is N(b1|ce2)\. .*N(b1|ce2) is about as good\.$/)
    const undo = await ask('why undo the last move?')
    expect(undo).toMatch(/dxc3.*Nb1 does undo Nc3/)
    const forward = await ask("Right but why isn't it better to move my knight forward out of danger?")
    for (const move of ['Nd5', 'Nb5', 'Nb1']) expect(forward).toContain(move)
    expect(forward).toMatch(/After Nd5, .*c6/)
    const why = await ask('Why?')
    expect(why).toMatch(/^Here is how Stockfish expects the game to go on\..*After Nd5: /)
    if (process.env.CHESSLAB_SHOTS) await page.screenshot({ path: join(process.env.CHESSLAB_SHOTS, 'conversation.png') })
    expect(await ask('why?')).toMatch(/^That is all I can say for sure/)
    if (model) {
      expect(await ask('ok and why not jump into the middle with it')).toMatch(/Nd5/)
      expect(await ask("couldn't my horse go to the edge instead?")).toMatch(/Na4/)
      expect(await ask('what if I ignore it and push my e pawn')).toMatch(/e5 would be a/)
      expect(await ask('why did they push that pawn?')).toMatch(/d4/)
      await ask('is my knight in danger?')
      await ask('who is winning')
    }
  } finally {
    await app.close()
    rmSync(profile, { recursive: true, force: true })
  }
})

test('the coach answers by itself when its language model fails', async () => {
  let asked = 0
  const server = createServer((_req, res) => { asked++; res.writeHead(500, { 'Content-Type': 'application/json' }); res.end('{"error":"broken"}') })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  const profile = mkdtempSync(join(tmpdir(), 'chesslab-silent-'))
  const env = { ...process.env, CHESSLAB_USER_DATA: profile } as Record<string, string>
  delete env.ELECTRON_RUN_AS_NODE
  const app = await launchApp(env)
  try {
    const page = await app.firstWindow()
    const call = (channel: string, ...args: unknown[]) => page.evaluate(([c, a]) => (window as any).chesslab.invoke(c, ...(a as unknown[])), [channel, args] as const)
    await call('settings:set', 'voiceOn', 'off')
    await call('settings:set', 'coachUrl', `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`)
    await call('settings:set', 'coachModel', 'broken')
    const moves = ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6', 'h5f7']
    const said = await call('coach:ask', { startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', moves: moves.slice(0, 6), color: 'b', playing: false, question: 'Why was my last move bad?', earlier: [] }) as { text: string; by: string; trouble?: string }
    expect(asked).toBeGreaterThan(0)
    expect(said.by).toBe('checked')
    expect(said.text).toMatch(/Nf6/)
    // Beside the answer, so that it is not read aloud.
    expect(said.text).not.toContain('language model')
    expect(said.trouble).toContain('500')
  } finally {
    await app.close()
    server.close()
    rmSync(profile, { recursive: true, force: true })
  }
})
