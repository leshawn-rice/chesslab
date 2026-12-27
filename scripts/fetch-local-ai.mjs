// Downloads the pieces for language models that run inside ChessLab:
//   node scripts/fetch-local-ai.mjs          llama.cpp only (31 MB), bundled with the installer
//   node scripts/fetch-local-ai.mjs --model  also Gemma 4 12B (7 GB), kept in local-ai/ for this PC only
import { createHash } from 'node:crypto'
import { execFile, execFileSync } from 'node:child_process'
import { createReadStream, createWriteStream, existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { promisify } from 'node:util'

const LLAMA = { version: 'b13735', url: 'https://github.com/ggml-org/llama.cpp/releases/download/b13735/llama-b13735-bin-win-vulkan-x64.zip', sha256: '846bee5b71f06f9b371939bba1d1abcda13944891eb5d7abe24ca66ba386514e' }
const MODEL = {
  file: 'local-ai/gemma-4-12b-it-qat-q4_0.gguf',
  url: 'https://huggingface.co/google/gemma-4-12B-it-qat-q4_0-gguf/resolve/29d097773436b69ff9feafd636ab4cf873786537/gemma-4-12b-it-qat-q4_0.gguf',
  sha256: '93567e57a8fe10b23569b9d9ec38cd005deedf71e29477c421a4b83f418a538b'
}

const PARTS = 4
const curl = promisify(execFile).bind(null, `${process.env.SystemRoot}\\System32\\curl.exe`)

/** Uses the curl that comes with Windows, in parallel pieces. Node's own fetch was twenty times slower here. */
async function download({ url, sha256 }, file) {
  console.log(`Downloading ${url}`)
  const head = await fetch(url, { headers: { Range: 'bytes=0-0' } })
  const size = Number(head.headers.get('content-range')?.split('/')[1])
  await head.body?.cancel()
  if (!size) throw new Error(`${head.status} from ${url}`)
  const step = Math.ceil(size / PARTS)
  const parts = Array.from({ length: PARTS }, (_, i) => `${file}.part${i || ''}`)
  await Promise.all(parts.map((part, i) => curl(['-fsSL', '--retry', '5', '-r', `${i * step}-${Math.min(size, (i + 1) * step) - 1}`, '-o', part, url])))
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
if (!existsSync('vendor/llama/llama-server.exe'))
  jobs.push((async () => {
    mkdirSync('vendor/llama', { recursive: true })
    await download(LLAMA, 'vendor/llama.zip')
    execFileSync(`${process.env.SystemRoot}\\System32\\tar.exe`, ['-xf', 'vendor/llama.zip', '-C', 'vendor/llama'])
    rmSync('vendor/llama.zip')
    writeFileSync('vendor/llama/LICENSE-llama.cpp', await (await fetch(`https://raw.githubusercontent.com/ggml-org/llama.cpp/${LLAMA.version}/LICENSE`)).text())
    console.log(`llama.cpp ${LLAMA.version} is in vendor/llama`)
  })())
if (process.argv.includes('--model') && !existsSync(MODEL.file))
  jobs.push((async () => { mkdirSync('local-ai', { recursive: true }); await download(MODEL, MODEL.file); console.log(`The model is in ${MODEL.file}`) })())
await Promise.all(jobs)
