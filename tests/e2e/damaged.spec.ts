import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { launchApp } from './launch'

test('damaged data is put aside when the person says so, and ChessLab starts', async () => {
  test.skip(!!process.env.CHESSLAB_EXE, 'A finished ChessLab shows a Windows dialog here, which tests cannot press.')
  const profile = mkdtempSync(join(tmpdir(), 'chesslab-damaged-')), file = join(profile, 'chesslab.sqlite'), junk = 'Not a database. '.repeat(500)
  writeFileSync(file, junk)
  const env = { ...process.env, CHESSLAB_USER_DATA: profile, CHESSLAB_ANSWER: 'Start with empty data' } as Record<string, string>
  delete env.ELECTRON_RUN_AS_NODE
  const app = await launchApp(env)
  try {
    const page = await app.firstWindow()
    await expect(page.getByRole('navigation')).toBeVisible()
    expect(await page.evaluate(() => (window as any).chesslab.invoke('games:list'))).toEqual([])
    const aside = readdirSync(profile).filter((f) => f.startsWith('chesslab-damaged-'))
    expect(aside).toHaveLength(1)
    expect(readFileSync(join(profile, aside[0]), 'utf8')).toBe(junk)
  } finally {
    await app.close()
    rmSync(profile, { recursive: true, force: true })
  }
})
