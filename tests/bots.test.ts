import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Chess } from 'chess.js'
import { parseMove, type Bot, type CustomBot } from '@shared/bots'
import { accuracyOf, reviewGame, turningPoint } from '@shared/review'
import { BotManager } from '../src/main/bot-manager'
import { chat, listModels, llmAccess, llmMove } from '../src/main/llm'

const START = new Chess().fen()
const js = resolve('node_modules/stockfish/bin/stockfish-19-lite-single.js')
const manager = new BotManager({ stockfish: { command: process.execPath, args: [js] }, maia: { maia3: 'missing.onnx', maia2: 'missing.onnx' }, houseWorker: '' })
const uci: CustomBot = { id: 'custom-sf', kind: 'uci', name: 'My engine', badge: 'E', blurb: '', command: process.execPath, args: [js], moveTimeMs: 100, options: { 'Skill Level': '3' } }

let server: Server
let replies: string[] = []
let prompts: string[] = []
let auth: (string | undefined)[] = []
let refuse = false
let url = ''
beforeAll(async () => {
  server = createServer((req, res) => {
    let body = ''
    req.on('data', (d) => (body += d)).on('end', () => {
      res.setHeader('Content-Type', 'application/json')
      auth.push(req.headers.authorization)
      if (refuse && body.includes('temperature')) { res.statusCode = 400; return res.end('{"error":"temperature is not supported"}') }
      if (refuse && !body) { res.statusCode = 401; return res.end('{}') }
      if (req.url === '/v1/models') return res.end(JSON.stringify({ data: [{ id: 'b' }, { id: 'a' }] }))
      prompts.push(body)
      res.end(JSON.stringify({ choices: [{ message: { content: replies.shift() ?? '' } }] }))
    })
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`
})
afterAll(() => { server.close(); manager.close() })

describe('language-model bots', () => {
  const legal = new Chess().moves({ verbose: true }).map((m) => ({ san: m.san, uci: m.lan }))
  it.each([['Nf3', 'g1f3'], ['1.e4', 'e2e4'], ['**e2e4**', 'e2e4'], ['<think>maybe d4</think>\nI play Nc3!', 'b1c3'], ['Consider e4 or d4.\nd4', 'd2d4'], ['Ke2', null], ['', null]])('reads %j', (text, want) => expect(parseMove(text, legal)).toBe(want))
  it('lists models from a local server', async () => expect(await listModels(url)).toEqual(['a', 'b']))
  it('retries an illegal move, telling the model why', async () => {
    replies = ['Qh5', 'e4']
    prompts = []
    expect(await llmMove({ baseUrl: url, model: 'a', temperature: 0 }, new Chess())).toBe('e2e4')
    expect(prompts[1]).toContain('Qh5')
  })
  it('gives up after three tries', async () => {
    replies = ['x', 'y', 'z', 'e4']
    expect(await llmMove({ baseUrl: url, model: 'a', temperature: 0 }, new Chess())).toBeNull()
    // With the internet off, only models on this computer are asked.
    llmAccess.offline = () => true
    expect(await llmMove({ baseUrl: url, model: 'a', temperature: 0 }, new Chess())).toBe('e2e4')
    for (const far of ['https://models.example/v1', 'http://192.168.1.5:11434/v1', 'http://localhost.example/v1']) await expect(listModels(far)).rejects.toThrow('Internet is off')
    llmAccess.offline = () => false
  })
  it('explains when no server is running', async () => {
    await expect(listModels('http://127.0.0.1:9/v1')).rejects.toThrow(/running/)
    await expect(listModels('file:///c:/x')).rejects.toThrow(/http/)
  })
})

describe('a model server that sends too much', () => {
  // Sends 64 KB again and again until nobody is reading any more, or 60 MB.
  const flood = async (status: number, type: string, line: string, ask: (url: string) => Promise<unknown>) => {
    let sent = 0
    const part = line.repeat(Math.ceil(65536 / line.length))
    const s = createServer((req, res) => {
      req.resume()
      res.writeHead(status, { 'Content-Type': type })
      const more = () => { while (!res.destroyed && sent < 60e6) { sent += part.length; if (!res.write(part)) { res.once('drain', more); return } } res.end() }
      more()
    })
    await new Promise<void>((r) => s.listen(0, '127.0.0.1', r))
    try { await expect(ask(`http://127.0.0.1:${(s.address() as AddressInfo).port}/v1`)).rejects.toThrow('far more than ChessLab expected') } finally { s.closeAllConnections(); s.close() }
    expect(sent).toBeLessThan(50e6)
  }
  it('is cut off, whether it answers, lists models or reports an error', async () => {
    await flood(200, 'application/json', ' ', (u) => chat(u, 'a', [], 0))
    await flood(200, 'application/json', ' ', listModels)
    await flood(500, 'text/plain', 'x', listModels)
  })
  it('is cut off while it streams', async () => {
    await flood(200, 'text/event-stream', 'data: {"choices":[{"delta":{"content":"a"}}]}\n', (u) => chat(u, 'a', [], 0, 60000, undefined, () => {}))
    await flood(200, 'text/event-stream', 'x', (u) => chat(u, 'a', [], 0, 60000, undefined, () => {}))
  })
})

describe('API keys', () => {
  afterAll(() => { llmAccess.key = () => undefined; refuse = false })
  it('sends the key to its own service and nowhere else', async () => {
    llmAccess.key = (origin) => (origin === new URL(url).origin ? 'test-key' : undefined)
    auth = []
    await chat(url, 'a', [], 0)
    await listModels(url)
    expect(auth).toEqual(['Bearer test-key', 'Bearer test-key'])
    llmAccess.key = () => undefined
    auth = []
    await listModels(url)
    expect(auth).toEqual([undefined])
  })
  it('never sends a key without encryption', async () => {
    llmAccess.key = () => 'test-key'
    await expect(listModels('http://example.com/v1')).rejects.toThrow(/https/)
  })
  it('retries without a temperature when a model refuses it, and explains a bad key', async () => {
    refuse = true
    replies = ['hello']
    expect(await chat(url, 'a', [], 0.3)).toBe('hello')
    await expect(listModels(url)).rejects.toThrow(/did not accept the API key/)
  })
})

describe('engines', () => {
  it('runs a custom UCI engine and reports its name', async () => expect(await manager.test(uci)).toMatch(/Stockfish.*works/))
  it('reports a program that is not a chess engine', async () => {
    await expect(manager.test({ ...uci, args: ['-e', 'process.exit(0)'] } as CustomBot)).rejects.toThrow(/stopped/)
    await expect(manager.test({ ...uci, command: 'C:/no/such.exe' } as CustomBot)).rejects.toThrow(/start/)
  })
  it('plays limited Stockfish as Black after leaving the book', async () => {
    const bot: Bot = { id: 's', kind: 'stockfish', name: 'S', badge: 'S', blurb: '', range: { min: 1320, max: 3000, step: 20 } }
    const g = new Chess()
    g.move('a3')
    const { uci: m } = await manager.move(bot, 1320, START, ['a2a3'])
    expect(() => g.move(m)).not.toThrow()
  })
  it('scores from White\'s side whoever is to move', async () => {
    expect((await manager.hint('4k3/8/8/8/8/8/8/Q3K3 b - - 0 1')).cp).toBeGreaterThan(300)
    expect((await manager.hint('7k/8/5K2/8/8/8/8/6Q1 w - - 0 1'))).toMatchObject({ mate: 1, best: 'g1g7' })
  })
  it('reviews a game and finds the blunder', async () => {
    const g = new Chess()
    for (const m of ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6', 'Qxf7#']) g.move(m)
    const moves = g.history({ verbose: true }).map((m) => m.lan)
    const seen: number[] = []
    const evals = await manager.review(START, moves, (d) => seen.push(d))
    const r = reviewGame(START, moves, evals)
    expect(seen.at(-1)).toBe(8)
    expect(r[5]).toMatchObject({ san: 'Nf6', verdict: 'blunder' })
    expect(r[5].practice).toBeTruthy()
    expect(r[6].verdict).toBe('best')
    const turn = turningPoint(r, evals)!
    expect(turn).toMatchObject({ ply: 5, white: false })
    expect(turn.to).toBeLessThan(turn.from)
    expect(turningPoint(r.slice(0, 1), evals.slice(0, 2))).toBeNull()
    expect(accuracyOf(r.filter((m) => m.ply % 2 === 0))!).toBeGreaterThan(accuracyOf(r.filter((m) => m.ply % 2 === 1))!)
  })
})
