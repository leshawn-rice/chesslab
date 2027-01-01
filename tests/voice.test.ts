import { EventEmitter } from 'node:events'
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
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
beforeEach(() => { asked.length = 0; dir = mkdtempSync(join(tmpdir(), 'chesslab-voice-')); for (const f of ['model.onnx', 'af_heart.bin']) writeFileSync(join(dir, f), '') })
afterEach(() => rmSync(dir, { recursive: true, force: true }))
const engine = () => new VoiceEngine(dir, '', join(dir, 'lines'))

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
  expect(readdirSync(join(dir, 'lines')).length).toBe(1)
})
