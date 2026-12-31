import { _electron } from '@playwright/test'

/**
 * Starts the app from the source, or a finished copy of it (see scripts/testable-copy.mjs). A finished copy keeps its sandbox.
 * Without a folder of its own the app would open the data of whoever runs the tests, so that is refused.
 */
export const launchApp = (env: Record<string, string>) => {
  if (!env.CHESSLAB_USER_DATA) throw new Error('Set CHESSLAB_USER_DATA to an empty folder. Without it, the test would open and change your own ChessLab data.')
  return _electron.launch(process.env.CHESSLAB_EXE ? { executablePath: process.env.CHESSLAB_EXE, env, chromiumSandbox: true } : { args: ['.'], env })
}
