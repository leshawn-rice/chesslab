// Stops the installer from being built without the large files that are not kept in git.
import { existsSync, statSync } from 'node:fs'
import { FILES } from './fetch-voice.mjs'

const needed = [
  ...Object.keys(FILES).map((name) => [`models/voice/${name.split('/')[1]}`, 'node scripts/fetch-voice.mjs']),
  ['vendor/llama/llama-server.exe', 'node scripts/fetch-local-ai.mjs'],
  ['models/maia2-rapid.onnx', 'scripts/export-maia.py (see the README)']
]
const missing = needed.filter(([file]) => !existsSync(file) || !statSync(file).size)
if (missing.length) {
  console.error(`The installer was not built, because these files are missing:\n${missing.map(([file, how]) => `  ${file}   get it with: ${how}`).join('\n')}`)
  process.exit(1)
}
