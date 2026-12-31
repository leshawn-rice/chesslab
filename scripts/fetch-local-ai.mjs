// Downloads the pieces for language models that run inside ChessLab:
//   node scripts/fetch-local-ai.mjs          llama.cpp only (31 MB), bundled with the installer
//   node scripts/fetch-local-ai.mjs --model  also Gemma 4 12B (7 GB), kept in local-ai/ for this PC only
import { createHash } from 'node:crypto'
import { execFile, execFileSync } from 'node:child_process'
import { createReadStream, createWriteStream, existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { promisify } from 'node:util'

const VERSION = 'b13735'
const LLAMA = {
  win32: { file: `llama-${VERSION}-bin-win-vulkan-x64.zip`, sha256: '846bee5b71f06f9b371939bba1d1abcda13944891eb5d7abe24ca66ba386514e', program: 'llama-server.exe' },
  linux: { file: `llama-${VERSION}-bin-ubuntu-vulkan-x64.tar.gz`, sha256: '348fb8c0149be6f08a0e48d27cea763629a4440f384faddc5a9a401aba7e3a7b', program: 'llama-server' }
}[process.platform]
const MODEL = {
  file: 'local-ai/gemma-4-12b-it-qat-q4_0.gguf',
  url: 'https://huggingface.co/google/gemma-4-12B-it-qat-q4_0-gguf/resolve/29d097773436b69ff9feafd636ab4cf873786537/gemma-4-12b-it-qat-q4_0.gguf',
  sha256: '93567e57a8fe10b23569b9d9ec38cd005deedf71e29477c421a4b83f418a538b'
}

const PARTS = 4
const windows = process.platform === 'win32'
const curl = promisify(execFile).bind(null, windows ? `${process.env.SystemRoot}\\System32\\curl.exe` : 'curl')

/** Uses the system's curl, in parallel pieces, because Node's own fetch was twenty times slower here. */
async function download({ url, sha256 }, file) {
  console.log(`Downloading ${url}`)
  const head = await fetch(url, { headers: { Range: 'bytes=0-0' } })
  const size = Number(head.headers.get('content-range')?.split('/')[1])
  await head.body?.cancel()
  if (!size) throw new Error(`${head.status} from ${url}`)
  const step = Math.ceil(size / PARTS)
  const parts = Array.from({ length: PARTS }, (_, i) => `${file}.part${i || ''}`)
  await Promise.all(parts.map((part, i) => curl(['-fsSL', '--retry', '5', '--retry-all-errors', '-r', `${i * step}-${Math.min(size, (i + 1) * step) - 1}`, '-o', part, url])))
  for (const part of parts.slice(1)) {
    await pipeline(createReadStream(part), createWriteStream(parts[0], { flags: 'a' }))
    rmSync(part)
  }
  const hash = createHash('sha256')
  await pipeline(createReadStream(`${file}.part`), hash)
  if (hash.digest('hex') !== sha256) throw new Error('The download does not match its published checksum.')
  renameSync(`${file}.part`, file)
}

const jobs = []
if (!existsSync(`vendor/llama/${LLAMA.program}`))
  jobs.push((async () => {
    const license = await fetch(`https://raw.githubusercontent.com/ggml-org/llama.cpp/${VERSION}/LICENSE`)
    const words = await license.text()
    if (!license.ok || !words.includes('MIT License')) throw new Error(`Instead of llama.cpp's license, something else arrived (${license.status}). Try again later.`)
    mkdirSync('vendor/llama', { recursive: true })
    const packed = `vendor/${LLAMA.file}`
    await download({ url: `https://github.com/ggml-org/llama.cpp/releases/download/${VERSION}/${LLAMA.file}`, sha256: LLAMA.sha256 }, packed)
    // The Linux archive has everything in one folder, which is left out here.
    execFileSync(windows ? `${process.env.SystemRoot}\\System32\\tar.exe` : 'tar', ['-xf', packed, '-C', 'vendor/llama', ...(windows ? [] : ['--strip-components=1'])])
    rmSync(packed)
    writeFileSync('vendor/llama/LICENSE-llama.cpp', words)
    console.log(`llama.cpp ${VERSION} is in vendor/llama`)
  })())
if (process.argv.includes('--model') && !existsSync(MODEL.file))
  jobs.push((async () => { mkdirSync('local-ai', { recursive: true }); await download(MODEL, MODEL.file); console.log(`The model is in ${MODEL.file}`) })())
await Promise.all(jobs)
