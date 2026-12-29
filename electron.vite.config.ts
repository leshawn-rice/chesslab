import { resolve } from 'node:path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'

const shared = resolve(__dirname, 'src/shared')
const alias = { '@shared': shared }

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    resolve: { alias },
    build: {
      rollupOptions: {
        external: ['node:sqlite'],
        input: { index: resolve(__dirname, 'src/main/index.ts'), 'house-worker': resolve(__dirname, 'src/main/house-worker.ts'), 'voice-worker': resolve(__dirname, 'src/main/voice-worker.ts'), 'maia-worker': resolve(__dirname, 'src/main/maia-worker.ts'), 'stockfish-worker': resolve(__dirname, 'src/main/stockfish-worker.ts') }
      }
    }
  },
  // The sandboxed preload must be one self-contained file.
  preload: { resolve: { alias } },
  renderer: {
    root: resolve(__dirname, 'src/renderer'),
    resolve: { alias },
    plugins: [react()],
    build: { rollupOptions: { input: resolve(__dirname, 'src/renderer/index.html') } },
    server: { port: 5174 }
  }
})
