import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: { alias: { '@shared': resolve(__dirname, 'src/shared') } },
  // Stockfish's answers are what counts. How long they take depends on what else the computer is doing.
  test: { include: ['tests/*.test.ts'], environment: 'node', testTimeout: 120_000 }
})
