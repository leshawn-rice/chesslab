import { EventEmitter } from 'node:events'
import { mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

/** Stands in for the voice's own process. It answers after a moment, and says nothing to lines with "fail". */
const asked: string[] = []
vi.mock('electron', () => ({
  utilityProcess: {
    fork: () => Object.assign(new EventEmitter(), {
      kill() {},
      postMessage(this: EventEmitter, { text }: { text: string }) { asked.push(text); setTimeout(() => this.emit('message', text.includes('fail') ? { error: 'No.' } : { wave: new Float32Array(10).fill(0.1) }), 20) }
    })
  }
}))
const { VoiceEngine } = await import('../src/main/voice')

let dir: string
const started: InstanceType<typeof VoiceEngine>[] = []
beforeEach(() => { asked.length = 0; dir = mkdtempSync(join(tmpdir(), 'chesslab-voice-')); for (const f of ['model.onnx', 'af_heart.bin']) writeFileSync(join(dir, f), '') })
// An engine that goes on would ask for lines during the next test.
afterEach(() => { for (const v of started.splice(0)) v.close(); rmSync(dir, { recursive: true, force: true }) })
const recordings = () => readdirSync(join(dir, 'lines')).filter((f) => f.endsWith('.pcm'))
const engine = () => { const v = new VoiceEngine(dir, '', join(dir, 'lines')); started.push(v); return v }

it('records lines in spare time, also when something more urgent pushes one out', async () => {
  const v = engine(), done = v.stock(['One.', 'Two.', 'Three.'], 'af_heart', 1)
  const pushing = setInterval(() => { v.say(`Now ${asked.length}.`, 'af_heart', 1).catch(() => undefined); v.drop() }, 90)
  setTimeout(() => clearInterval(pushing), 900)
  await done
  for (const line of ['One.', 'Two.', 'Three.']) await vi.waitFor(() => expect(v.has(line, 'af_heart', 1)).toBe(true))
  // What is there already is not made again.
  const before = asked.length
  await v.stock(['One.', 'Two.'], 'af_heart', 1)
  expect(asked.length).toBe(before)
})

it('stops recording when told to, and when the voice does not work', async () => {
  const v = engine(), done = v.stock(['One.', 'Two.', 'Three.'], 'af_heart', 1)
  await vi.waitFor(() => expect(asked).toContain('One.'))
  void v.stock([], '', 1)
  await done
  await engine().stock(['This will fail.', 'Four.'], 'af_heart', 1)
  expect(asked).toEqual(['One.', 'This will fail.'])
  expect(recordings().length).toBe(1)
})

it('deletes the recordings of an older version once, and nothing else', async () => {
  const lines = join(dir, 'lines'), old = `${'a'.repeat(40)}.pcm`
  mkdirSync(lines)
  for (const f of [old, 'notes.txt', 'mine.pcm']) writeFileSync(join(lines, f), 'x')
  const v = engine()
  await vi.waitFor(() => expect(readdirSync(lines).sort()).toEqual(['mine.pcm', 'notes.txt', 'version.txt']))
  await v.stock(['One.'], 'af_heart', 1)
  await vi.waitFor(() => expect(v.has('One.', 'af_heart', 1)).toBe(true))
  engine()
  await new Promise((r) => setTimeout(r, 50))
  expect(v.has('One.', 'af_heart', 1)).toBe(true)
  // A line that is there already counts as used.
  const file = join(lines, recordings().find((f) => f !== 'mine.pcm')!)
  utimesSync(file, new Date(0), new Date(0))
  await v.stock(['One.'], 'af_heart', 1)
  await vi.waitFor(() => expect(statSync(file).mtimeMs).toBeGreaterThan(1e12))
})
