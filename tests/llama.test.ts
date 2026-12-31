// Starting and stopping llama.cpp. A script stands in for it.
import { resolve } from 'node:path'
import { expect, it } from 'vitest'
import { LlamaServer } from '../src/main/llama'

it('starts nothing when it was stopped while it looked for a free port', async () => {
  const server = new LlamaServer(process.execPath)
  const inside = server as unknown as { proc: unknown; running: unknown }
  const start = server.connect(resolve('package.json'))
  server.stop()
  await expect(start).rejects.toThrow('was stopped while it was starting')
  expect([inside.proc, inside.running]).toEqual([null, null])
})
