// The coach's own model: which computers it suits, and a download that survives pauses, lost connections and restarts.
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { COACH_MODELS, fitOf, ownCard, recommended, readDevices, timeLeft, whyWeak, type Computer } from '../src/shared/coach-model'
import { CoachModelSetup } from '../src/main/coach-model'
import { ModelDownload } from '../src/main/model-download'

const [e4b, big] = COACH_MODELS
const computer = (card: string | null, gb: number, threads = 8): Computer => ({ cards: card ? readDevices(`Available devices:\n  Vulkan0: ${card}\n`) : [], memory: gb * 2 ** 30, threads })

describe('what suits a computer', () => {
  it('reads the graphics cards', () => {
    expect(readDevices('Available devices:\r\n  Vulkan0: NVIDIA GeForce RTX 3060 (12329 MiB, 11542 MiB free)\r\n  Vulkan1: AMD Radeon(TM) Graphics (8000 MiB, 7000 MiB free)\r\n')).toEqual([
      { name: 'NVIDIA GeForce RTX 3060', total: 12329, free: 11542 }, { name: 'AMD Radeon(TM) Graphics', total: 8000, free: 7000 }
    ])
    expect(readDevices('Available devices:\n')).toEqual([])
  })
  it('does not count graphics that are part of the processor', () => {
    for (const n of ['Intel(R) UHD Graphics 770', 'Intel(R) Arc(TM) Graphics', 'AMD Radeon(TM) Graphics', 'AMD Radeon 780M Graphics (RADV PHOENIX)', 'AMD Radeon(TM) Vega 8 Graphics', 'AMD Radeon(TM) Vega 8 Mobile Graphics', 'AMD Radeon(TM) R7 Graphics', 'AMD Radeon R5 Graphics', 'AMD Radeon(TM) 890M', 'Qualcomm(R) Adreno(TM) X1-85 GPU', 'llvmpipe (LLVM 19.1.1, 256 bits)'])
      expect(ownCard(computer(`${n} (16000 MiB, 15000 MiB free)`, 32)), n).toBeNull()
    for (const n of ['NVIDIA GeForce GTX 1650', 'AMD Radeon RX 7600M XT', 'AMD Radeon RX 6600 (RADV NAVI23)', 'Intel(R) Arc(TM) A770 Graphics', 'Intel(R) Arc(TM) B580 Graphics', 'Intel(R) Arc(TM) Pro A60 Graphics', 'Intel(R) Arc(TM) A370M Graphics', 'NVIDIA GeForce GTX 960M', 'AMD Radeon R7 200 Series', 'AMD Radeon RX Vega'])
      expect(ownCard(computer(`${n} (4096 MiB, 4000 MiB free)`, 16))?.name, n).toBe(n)
  })
  it('says how well a model would run', () => {
    const fits = (card: string | null, gb: number, threads?: number) => [fitOf(e4b, computer(card, gb, threads)), fitOf(big, computer(card, gb, threads))]
    expect(fits('NVIDIA GeForce RTX 3060 (12329 MiB, 11542 MiB free)', 32)).toEqual(['fast', 'fast'])
    expect(fits('NVIDIA GeForce GTX 1650 (4096 MiB, 3500 MiB free)', 8)).toEqual(['fast', 'weak'])
    expect(fits('NVIDIA GeForce GTX 1050 (2048 MiB, 1900 MiB free)', 8)).toEqual(['weak', 'weak'])
    expect(fits('NVIDIA GeForce RTX 4060 (8188 MiB, 7300 MiB free)', 16)).toEqual(['fast', 'weak'])
    const pick = (card: string | null) => recommended(COACH_MODELS, computer(card, 16)).id
    expect([pick('NVIDIA GeForce RTX 3060 (12329 MiB, 900 MiB free)'), pick('NVIDIA GeForce RTX 4060 (8188 MiB, 7300 MiB free)'), pick(null)]).toEqual(['12b', 'e4b', 'e4b'])
    expect(fits(null, 16)).toEqual(['slow', 'weak'])
    expect(fits(null, 8)).toEqual(['weak', 'weak'])
    expect(fits(null, 16, 2)).toEqual(['weak', 'weak'])
  })
  it('names the reason that applies when a computer is too weak', () => {
    expect(whyWeak(computer('NVIDIA GeForce GTX 1650 (4096 MiB, 3500 MiB free)', 6))).toBe('Its NVIDIA GeForce GTX 1650 would do, but it also needs 8 GB of main memory, and there are 6 GB.')
    expect(whyWeak(computer(null, 10, 2))).not.toContain('12 GB')
    expect(whyWeak(computer(null, 16, 2))).toContain('at least 4 things at once. This one can do 2, and there is no separate graphics card')
    expect(whyWeak(computer('NVIDIA GeForce GTX 1050 (2048 MiB, 1900 MiB free)', 8))).toContain('This computer has 8 GB of main memory and the graphics card NVIDIA GeForce GTX 1050 with 2 GB.')
  })
  it('offers only checked files from a fixed version', () => {
    for (const m of COACH_MODELS) { expect(m.url).toMatch(/^https:\/\/huggingface\.co\/google\/[\w.-]+\/resolve\/[0-9a-f]{40}\/[\w.-]+\.gguf$/); expect(m.sha256).toMatch(/^[0-9a-f]{64}$/) }
    expect(timeLeft(5e9, 1e7)).toBe('about 9 minutes')
  })
})

describe('the download', () => {
  const data = Buffer.alloc(300_000, 'chess is fun. ')
  const folder = mkdtempSync(join(tmpdir(), 'chesslab-model-'))
  const asked: (string | undefined)[] = []
  let server: Server, url = '', how: 'ok' | 'cut' | 'stall' | 'gone' | 'whole' | 'wrong' | 'long' | 'page' | 'shifted' = 'ok'
  beforeAll(async () => {
    server = createServer((req, res) => {
      asked.push(req.headers.range)
      if (how === 'gone') return void res.writeHead(404).end()
      const from = how === 'whole' ? 0 : Number(/bytes=(\d+)-/.exec(req.headers.range ?? '')?.[1] ?? 0)
      if (how === 'page') return void res.writeHead(200, { 'Content-Length': 20 }).end('Please sign in here.')
      const rest = data.subarray(from)
      res.writeHead(from ? 206 : 200, { 'Content-Length': how === 'long' ? rest.length + 10 : rest.length, ...(from ? { 'Content-Range': `bytes ${how === 'shifted' ? 0 : from}-${data.length - 1}/${data.length}` } : {}) })
      if (how === 'cut' || how === 'stall') { const mode = how; res.write(rest.subarray(0, 100_000), () => mode === 'cut' && setTimeout(() => res.destroy(), 20)); return }
      res.end(how === 'wrong' ? Buffer.alloc(rest.length, 'x') : how === 'long' ? Buffer.concat([rest, Buffer.alloc(10)]) : rest)
    })
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/m.gguf`
  })
  afterAll(() => { server.closeAllConnections(); server.close(); rmSync(folder, { recursive: true, force: true }) })
  afterEach(async () => { how = 'ok'; asked.length = 0; await make().remove(file()) })
  const file = () => ({ file: 'm.gguf', bytes: data.length, sha256: createHash('sha256').update(data).digest('hex'), url })
  const make = (silence = 5000) => new ModelDownload(folder, fetch, [5, 5], silence)
  const until = async (ok: () => boolean) => { while (!ok()) await new Promise((r) => setTimeout(r, 5)) }

  it('resumes by itself after a lost connection', async () => {
    how = 'cut'
    const d = make()
    const run = d.run(file(), () => undefined)
    expect(await run).toBe(true)
    // How much arrives before a cut depends on how busy the computer is, so only the order is certain.
    const starts = asked.map((r) => (r ? Number(/^bytes=(\d+)-$/.exec(r)![1]) : 0))
    expect(starts.length).toBeGreaterThanOrEqual(3)
    expect(starts.every((x, i) => !i || x > starts[i - 1])).toBe(true)
    expect(readFileSync(join(folder, 'm.gguf')).equals(data)).toBe(true)
  })
  it('pauses, and goes on after a restart', async () => {
    how = 'stall'
    const d = make()
    const run = d.run(file(), () => undefined)
    await until(() => d.done === 100_000)
    d.pause()
    expect(await run).toBe(false)
    expect(d.has(file())).toBe(false)
    how = 'ok'
    const later = make()
    expect(later.begun(file())).toBe(100_000)
    expect(await later.run(file(), () => undefined)).toBe(true)
    expect(asked.at(-1)).toBe('bytes=100000-')
    expect(later.has(file())).toBe(true)
  })
  it('resumes when the connection stalls', async () => {
    how = 'stall'
    const d = make(60)
    const run = d.run(file(), () => undefined)
    await until(() => asked.length === 2)
    how = 'ok'
    expect(await run).toBe(true)
  })
  it('starts over when the server cannot go on in the middle', async () => {
    writeFileSync(join(folder, 'm.gguf.part'), data.subarray(0, 50_000))
    how = 'whole'
    expect(await make().run(file(), () => undefined)).toBe(true)
  })
  it('keeps what is here when a sign-in page or the wrong part arrives', async () => {
    writeFileSync(join(folder, 'm.gguf.part'), data.subarray(0, 50_000))
    for (const bad of ['page', 'shifted'] as const) {
      how = bad
      await expect(make().run(file(), () => undefined)).rejects.toThrow('Something other than the model arrived')
      expect(make().begun(file())).toBe(50_000)
    }
    how = 'ok'
    expect(await make().run(file(), () => undefined)).toBe(true)
  })
  it('keeps no damaged or wrong file, and says when a file is gone', async () => {
    how = 'wrong'
    await expect(make().run(file(), () => undefined)).rejects.toThrow('arrived damaged')
    how = 'long'
    await expect(make().run(file(), () => undefined)).rejects.toThrow('Something other than the model arrived')
    how = 'gone'
    await expect(make().run(file(), () => undefined)).rejects.toThrow('no longer has this file (404)')
    expect(existsSync(join(folder, 'm.gguf'))).toBe(false)
  })

  it('never mixes how things were with how they are now', async () => {
    const model = { ...file(), id: 'e4b', name: 'Test', card: 0 }
    let here = false, on: string | undefined
    const download = { has: () => here, begun: () => 0, running: false, done: 0, speed: null } as unknown as ModelDownload
    const setup = new CoachModelSetup({
      program: join(folder, 'missing'), folder, download, busy: () => {}, forbidden: () => null, inUse: () => on, tryOut: async () => null, alone: () => undefined, setAlone: () => {}, turnOn: () => {}, turnOff: async () => {}
    }, [model])
    await setup.status()
    const asked = setup.status()
    // The file arrives and is turned on while the disk is looked at.
    await Promise.resolve(); await Promise.resolve()
    here = true; on = model.file
    expect(await asked).toMatchObject({ state: 'ready', on: true, done: model.bytes })
  })
  it('sets the coach up from start to finish', async () => {
    const model = { ...file(), id: 'e4b', name: 'Test', card: 0 }
    let on: string | undefined, no: string | null = 'Internet is off.', how: 'crash' | 'nonsense' | 'slow' | 'fine' = 'crash', alone: boolean | undefined
    const awake: boolean[] = []
    const setup = new CoachModelSetup({
      program: join(folder, 'missing'), folder, download: make(), busy: (b) => awake.push(b), forbidden: () => no, inUse: () => on,
      tryOut: async () => { if (how === 'crash') throw new Error('It crashed.'); if (how === 'slow') throw new Error('The model took too long to answer.'); return how === 'fine' ? { text: 'Hello.', seconds: 2 } : null },
      alone: () => alone, setAlone: (b) => { alone = b },
      turnOn: (f) => { on = f }, turnOff: async () => { on = undefined }
    }, [model])
    const settled = async () => { for (;;) { const s = await setup.status(); if (!['downloading', 'checking', 'testing'].includes(s.state)) return s; await new Promise((r) => setTimeout(r, 5)) } }
    expect(await setup.status()).toMatchObject({ state: 'none', done: 0, on: false })
    await expect(setup.start('e4b')).rejects.toThrow('Internet is off.')
    await expect(setup.start('other')).rejects.toThrow('does not know')
    no = null
    await setup.start('e4b')
    // The file is fine, so only the test is left to do again.
    expect(await settled()).toMatchObject({ state: 'ready', on: false, problem: expect.stringMatching(/The file itself is fine\..* The coach does not use it\.$/) })
    how = 'nonsense'
    await setup.start('e4b')
    expect(await settled()).toMatchObject({ state: 'ready', on: false, test: null, problem: expect.stringContaining('nothing it said made enough sense') })
    expect(await setup.status()).toMatchObject({ tryAlone: true })
    how = 'slow'
    await setup.start('e4b')
    expect(await settled()).toMatchObject({ on: false, tryAlone: false, problem: expect.stringContaining('too slow') })
    // Damaged after it arrived: right size, wrong content.
    how = 'crash'
    writeFileSync(join(folder, 'm.gguf'), Buffer.alloc(data.length))
    await setup.start('e4b')
    expect(await settled()).toMatchObject({ state: 'none', problem: expect.stringContaining('damaged, so it was deleted') })
    how = 'fine'
    await setup.start('e4b', true)
    expect(await settled()).toMatchObject({ state: 'ready', on: true, alone: true })
    // The card fails, so the coach goes on without it.
    for (const bad of ['crash', 'nonsense', 'slow'] as const) {
      how = bad
      await setup.start('e4b', false)
      expect(await settled(), bad).toMatchObject({ on: true, alone: true, tryAlone: false, problem: expect.stringContaining('The coach goes on without the graphics card.') })
    }
    how = 'fine'
    await setup.start('e4b', false)
    expect(await settled()).toMatchObject({ on: true, alone: false, problem: null })
    no = 'Internet is off.'
    asked.length = 0
    await setup.start('e4b')
    expect(await settled()).toMatchObject({ state: 'ready', on: true, problem: null, test: { text: 'Hello.' } })
    expect(asked).toEqual([])
    expect(awake.length).toBe(20)
    expect(awake.at(-1)).toBe(false)
    expect(Object.keys(setup.files())).toEqual(['m.gguf'])
    await setup.remove()
    expect(await setup.status()).toMatchObject({ state: 'none', on: false, alone: false })
    expect(alone).toBeUndefined()
  })
  it('leaves the graphics card alone when its driver cannot even be asked', async () => {
    let alone: boolean | undefined
    // Node does not know --list-devices and ends with an error, like llama.cpp with a broken driver.
    const setup = new CoachModelSetup({
      program: process.execPath, folder, download: make(), busy: () => undefined, forbidden: () => null, inUse: () => undefined,
      tryOut: async () => null, alone: () => alone, setAlone: (b) => { alone = b }, turnOn: () => undefined, turnOff: async () => undefined
    }, [{ ...file(), id: 'e4b', name: 'Test', card: 0 }])
    expect((await setup.status()).computer.unsure).toBe(true)
    await setup.start('e4b')
    expect(alone).toBe(true)
    await until(() => make().has(file()))
  })
})
