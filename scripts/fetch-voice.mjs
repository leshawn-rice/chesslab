// Downloads the coach's voices (328 MB) into models/voice, where the app and the installer find them:
//   node scripts/fetch-voice.mjs
// Kokoro-82M by hexgrad, Apache-2.0, converted to ONNX by onnx-community.
import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'
import { createReadStream, existsSync, mkdirSync, renameSync } from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { pathToFileURL } from 'node:url'
import { promisify } from 'node:util'

const BASE = 'https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/1939ad2a8e416c0acfeecc08a694d14ef25f2231/'
export const FILES = {
  'onnx/model.onnx': '8fbea51ea711f2af382e88c833d9e288c6dc82ce5e98421ea61c058ce21a34cb',
  'voices/af_heart.bin': 'd583ccff3cdca2f7fae535cb998ac07e9fcb90f09737b9a41fa2734ec44a8f0b',
  'voices/af_bella.bin': 'f69d836209b78eb8c66e75e3cda491e26ea838a3674257e9d4e5703cbaf55c8b',
  'voices/am_fenrir.bin': 'c27989f741f7ee34d273a39d8a595cc0837d35f5ced9a29b7cc162614616df43',
  'voices/bf_emma.bin': '669fe0647f9dd04fcab92f1439a40eeb4c8b4ab1f82e4996fe3d918ce4a63b73'
}
const curl = promisify(execFile).bind(null, process.platform === 'win32' ? `${process.env.SystemRoot}\\System32\\curl.exe` : 'curl')

// check-package.mjs imports the list above without downloading anything.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  mkdirSync('models/voice', { recursive: true })
  await Promise.all(Object.entries(FILES).map(async ([name, sha256]) => {
    const file = `models/voice/${name.split('/')[1]}`
    if (existsSync(file)) return
    console.log(`Downloading ${name}`)
    await curl(['-fsSL', '--retry', '5', '--retry-all-errors', '-o', `${file}.part`, BASE + name])
    const hash = createHash('sha256')
    await pipeline(createReadStream(`${file}.part`), hash)
    const got = hash.digest('hex')
    if (got !== sha256) throw new Error(`${name} does not match its checksum (${got}).`)
    renameSync(`${file}.part`, file)
  }))
  console.log('The voices are in models/voice')
}
