import { _electron } from '@playwright/test'

/** Starts the app from the source, or a finished copy of it (see scripts/testable-copy.mjs). */
export const launchApp = (env: Record<string, string>) => _electron.launch(process.env.CHESSLAB_EXE ? { executablePath: process.env.CHESSLAB_EXE, env } : { args: ['.'], env })
