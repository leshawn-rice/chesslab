// Turns one of the app's TypeScript files into a module that Node can run, for the scripts that measure and check things.
import { basename, dirname, join, resolve } from 'node:path'
import { build } from 'vite'

const root = resolve(import.meta.dirname, '..')
export const bundle = (from, to) => build({
  root,
  configFile: false,
  logLevel: 'error',
  publicDir: false,
  resolve: { alias: { '@shared': join(root, 'src/shared') } },
  // Packages stay outside and are loaded from node_modules.
  build: { ssr: resolve(root, from), outDir: resolve(root, dirname(to)), emptyOutDir: false, minify: false, target: 'node24', rolldownOptions: { output: { entryFileNames: basename(to), codeSplitting: false } } }
})
