import { resolve } from 'node:path'
import { _electron } from '@playwright/test'

/**
 * Starts the app from the source, or a finished copy of it (see scripts/testable-copy.mjs). A finished copy keeps its sandbox.
 * Without a folder of its own the app would open the data of whoever runs the tests, so that is refused.
 * `realProfile` allows it on a CI machine, where an update has to find what an older version saved in the usual place.
 */
export const launchApp = (env: Record<string, string>, { realProfile = false } = {}) => {
  if (!env.CHESSLAB_USER_DATA && !(realProfile && process.env.CI)) throw new Error('Set CHESSLAB_USER_DATA to an empty folder. Without it, the test would open and change your own ChessLab data.')
  return _electron.launch(process.env.CHESSLAB_EXE ? { executablePath: process.env.CHESSLAB_EXE, env, chromiumSandbox: true } : { args: [...(process.platform === 'linux' ? ['-r', resolve('tests/e2e/real-password-store.cjs')] : []), '.'], env })
}
