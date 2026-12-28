// Stops the installer from being built without the large files that are not kept in git.
// With --built, checks what went into the finished app instead.
import { existsSync, readdirSync, statSync } from 'node:fs'
import { FILES } from './fetch-voice.mjs'

if (process.argv.includes('--built')) {
  const root = 'release/win-unpacked/resources/app.asar.unpacked/node_modules/onnxruntime-node/bin'
  const files = readdirSync(root, { recursive: true }).map((f) => String(f).split(/[\\/]/).at(-1))
  // The first two run networks on graphics cards. ChessLab uses the processor, and the terms of DirectML do not fit the AGPL.
  const extra = files.filter((f) => /^(directml|dxcompiler)/i.test(f)), gone = ['onnxruntime.dll', 'onnxruntime_binding.node'].filter((f) => !files.includes(f))
  if (extra.length || gone.length) {
    console.error(`The app is not right. ${extra.length ? `It should not contain ${extra.join(' and ')}. ` : ''}${gone.length ? `It is missing ${gone.join(' and ')}.` : ''}`)
    process.exit(1)
  }
  process.exit(0)
}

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
