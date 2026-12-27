// Runs the voice model on its own thread, so the window and the engines never wait for it.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parentPort, workerData } from 'node:worker_threads'
import * as ort from 'onnxruntime-node'
import { phonemize } from 'phonemizer'
import { toPhonemes } from '@shared/phonemes'
import vocab from '@shared/voice-vocab.json'

export interface SpeechJob { id: number; text: string; voice: string; speed: number }
export const SPEECH_RATE = 24000
const LIMIT = 510
const { dir, threads, stop } = workerData as { dir: string; threads: number; stop: Int32Array }
const ids = vocab as Record<string, number>
const voices = new Map<string, Float32Array>()
let session: Promise<ort.InferenceSession> | null = null

function voice(id: string): Float32Array {
  let v = voices.get(id)
  if (!v) {
    const b = readFileSync(join(dir, `${id}.bin`))
    voices.set(id, (v = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength))))
  }
  return v
}

/** Cuts the silence at both ends and brings every voice to the same loudness. */
function polish(wave: Float32Array): Float32Array {
  let from = 0, to = wave.length
  while (from < to && Math.abs(wave[from]) < 0.01) from++
  while (to > from && Math.abs(wave[to - 1]) < 0.01) to--
  const out = wave.slice(Math.max(0, from - SPEECH_RATE * 0.04), Math.min(wave.length, to + SPEECH_RATE * 0.08))
  let sum = 0, n = 0, peak = 0
  for (const x of out) { const a = Math.abs(x); if (a > 0.02) { sum += x * x; n++ } if (a > peak) peak = a }
  const gain = n ? Math.min(0.14 / Math.sqrt(sum / n), 0.95 / peak) : 1
  const fade = Math.min(out.length >> 1, SPEECH_RATE * 0.01)
  for (let i = 0; i < out.length; i++) out[i] *= gain * Math.min(1, i / fade, (out.length - 1 - i) / fade)
  return out
}

async function speak({ text, voice: id, speed }: SpeechJob): Promise<{ wave: Float32Array; phonemes: string }> {
  const gb = id.startsWith('b')
  const phonemes = await toPhonemes(text, gb, async (words) => (await phonemize(words, gb ? 'en' : 'en-us')).join(' '))
  const tokens = [...phonemes].map((c) => ids[c]).filter((t) => t !== undefined).slice(0, LIMIT)
  if (!tokens.length) return { wave: new Float32Array(0), phonemes }
  session ??= ort.InferenceSession.create(join(dir, 'model.onnx'), { intraOpNumThreads: threads })
  session.catch(() => (session = null))
  const style = voice(id).slice(Math.min(tokens.length, LIMIT - 1) * 256, (Math.min(tokens.length, LIMIT - 1) + 1) * 256)
  const out = await (await session).run({
    input_ids: new ort.Tensor('int64', BigInt64Array.from([0, ...tokens, 0].map(BigInt)), [1, tokens.length + 2]),
    style: new ort.Tensor('float32', style, [1, 256]),
    speed: new ort.Tensor('float32', Float32Array.from([speed]), [1])
  })
  return { wave: polish(Float32Array.from(Object.values(out)[0].data as Float32Array)), phonemes }
}

let queue: Promise<void> = Promise.resolve()
parentPort!.on('message', (job: SpeechJob | 'stop') => {
  queue = queue.then(async () => {
    if (job === 'stop') return parentPort!.close()
    // Set from outside, because a message would wait behind work that is already queued.
    if (Atomics.load(stop, 0)) return
    try {
      const { wave, phonemes } = await speak(job)
      parentPort!.postMessage({ id: job.id, wave, phonemes }, [wave.buffer as ArrayBuffer])
    } catch (e) { parentPort!.postMessage({ id: job.id, error: (e as Error).message }) }
  })
})
