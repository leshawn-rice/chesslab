// Stops the installer from being built without the large files that are not kept in git.
// With --built, checks what went into the finished app instead.
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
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
  // Electron refuses to start when a file in the archive does not match its checksum. That happens when a file changes while it is packed.
  const asar = createRequire(import.meta.url)('@electron/asar'), archive = 'release/win-unpacked/resources/app.asar', wrong = [], stray = []
  const walk = (folder, path) => {
    for (const [name, entry] of Object.entries(folder.files)) {
      const at = path ? join(path, name) : name
      if (entry.files) { walk(entry, at); continue }
      if (/^out[\\/](?!(main|preload|renderer)[\\/])/.test(at)) stray.push(at)
      const data = entry.link ? null : entry.unpacked ? readFileSync(join(`${archive}.unpacked`, at)) : entry.size ? asar.extractFile(archive, at) : null
      if (data && entry.integrity && createHash('sha256').update(data).digest('hex') !== entry.integrity.hash) wrong.push(at)
    }
  }
  walk(asar.getRawHeader(archive).header, '')
  if (wrong.length || stray.length) {
    console.error(`The app is not right, so do not use this installer. ${wrong.length ? `${wrong.length} files were changed while they were packed, starting with ${wrong[0]}. ` : ''}${stray.length ? `It should not contain ${stray.join(' and ')}.` : ''}`)
    process.exit(1)
  }
  process.exit(0)
}

const needed = [
  ...Object.keys(FILES).map((name) => [`models/voice/${name.split('/')[1]}`, 'node scripts/fetch-voice.mjs']),
  ['vendor/llama/llama-server.exe', 'node scripts/fetch-local-ai.mjs'],
  ['models/maia3-5m.onnx', 'scripts/export-maia3.py (see the README)']
]
const missing = needed.filter(([file]) => !existsSync(file) || !statSync(file).size)
if (missing.length) {
  console.error(`The installer was not built, because these files are missing:\n${missing.map(([file, how]) => `  ${file}   get it with: ${how}`).join('\n')}`)
  process.exit(1)
}
