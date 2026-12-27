// Downloads the coach's voices (329 MB) into models/voice, where the app and the installer find them:
//   node scripts/fetch-voice.mjs
// Kokoro-82M by hexgrad, Apache-2.0, converted to ONNX by onnx-community.
import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'
import { createReadStream, existsSync, mkdirSync, renameSync } from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { promisify } from 'node:util'

const BASE = 'https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/1939ad2a8e416c0acfeecc08a694d14ef25f2231/'
const FILES = {
  'onnx/model.onnx': '8fbea51ea711f2af382e88c833d9e288c6dc82ce5e98421ea61c058ce21a34cb',
  'voices/af_heart.bin': 'd583ccff3cdca2f7fae535cb998ac07e9fcb90f09737b9a41fa2734ec44a8f0b',
  'voices/af_bella.bin': 'f69d836209b78eb8c66e75e3cda491e26ea838a3674257e9d4e5703cbaf55c8b',
  'voices/am_michael.bin': '1d1f21dd8da39c30705cd4c75d039d265e9bc4a2a93ed09bc9e1b1225eb95ba1',
  'voices/am_fenrir.bin': 'c27989f741f7ee34d273a39d8a595cc0837d35f5ced9a29b7cc162614616df43',
  'voices/am_puck.bin': 'fcf73c989033e9233e0b98713eca600c8c74dcc1614b37009d5450ff4a2274a0',
  'voices/bf_emma.bin': '669fe0647f9dd04fcab92f1439a40eeb4c8b4ab1f82e4996fe3d918ce4a63b73',
  'voices/bm_george.bin': 'c4b235a4c1f2cd3b939fed08b899ce9385638b763f7b73a59616c4fc9bd6c9bc'
}
const curl = promisify(execFile).bind(null, `${process.env.SystemRoot}\\System32\\curl.exe`)

mkdirSync('models/voice', { recursive: true })
await Promise.all(Object.entries(FILES).map(async ([name, sha256]) => {
  const file = `models/voice/${name.split('/')[1]}`
  if (existsSync(file)) return
  console.log(`Downloading ${name}`)
  await curl(['-fsSL', '--retry', '5', '-o', `${file}.part`, BASE + name])
  const hash = createHash('sha256')
  await pipeline(createReadStream(`${file}.part`), hash)
  const got = hash.digest('hex')
  if (got !== sha256) throw new Error(`${name} does not match its checksum (${got}).`)
  renameSync(`${file}.part`, file)
}))
console.log('The voices are in models/voice')
