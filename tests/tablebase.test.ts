import { createHash } from 'node:crypto'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { Chess } from 'chess.js'
import { BareBoard } from '../src/main/bare-board'
import { TableDownload, type TableEntry } from '../src/main/table-download'
import { Tablebase } from '../src/main/tablebase'
import { exactResult, inTables, slip } from '../src/shared/tablebase'

const tb = new Tablebase(['content/tablebases'])
describe('exact endgame results', () => {
  it('knows the results of well-known endings', () => {
    const wdl = (fen: string) => tb.wdl(fen)
    expect(wdl('4k3/8/4K3/8/4P3/8/8/8 w - - 0 1')).toBe(2)
    expect(wdl('4k3/8/8/4K3/4P3/8/8/8 b - - 0 1')).toBe(0)
    // Réti's study is a draw although the pawn looks out of reach.
    expect(wdl('7K/8/k1P5/7p/8/8/8/8 w - - 0 1')).toBe(0)
    expect(wdl('8/8/8/3k4/4r3/8/1Q6/3K4 w - - 0 1')).toBe(2)
    // From the documentation of python-chess: lost, with the last capture 53 half-moves away.
    expect([wdl('8/2K5/4B3/3N4/8/8/4k3/8 b - - 0 1'), tb.dtz('8/2K5/4B3/3N4/8/8/4k3/8 b - - 0 1')]).toEqual([-2, -53])
    // A queen against a bishop pawn on the seventh row, with the king far away.
    expect(wdl('8/8/8/5K2/8/1Q6/2p5/1k6 b - - 0 1')).toBe(0)
  })
  it('knows mate, stalemate and what it cannot answer', () => {
    expect(tb.wdl('k7/1Q6/1K6/8/8/8/8/8 b - - 0 1')).toBe(-2)
    expect(tb.wdl('k7/2Q5/1K6/8/8/8/8/8 b - - 0 1')).toBe(0)
    expect(tb.wdl('4k3/8/8/8/8/8/8/4K2R w K - 0 1')).toBeNull()
    expect(tb.wdl('4k3/7R/r7/3KP3/8/8/8/8 b - - 0 1')).toBeNull()
    expect(tb.covers()).toBe(4)
  })
  it('ranks moves: mate first, then the fastest progress, and lost positions by how long they last', () => {
    const r = tb.look('k7/8/1K6/8/8/8/8/2Q5 w - - 0 1')!
    expect(r.moves[0].mate).toBe(true)
    expect(r.moves.find((m) => m.san === 'Qc7')!.wdl).toBe(0)
    const lost = tb.look('8/8/8/4k3/8/8/8/R3K3 b - - 0 1')!
    expect(lost.wdl).toBe(-2)
    expect(lost.moves[0].dtz).toBeLessThanOrEqual(lost.moves.at(-1)!.dtz)
  })
  it('gives a position the value of its best move', () => {
    let seed = 7
    const rand = (n: number) => (seed = (seed * 48271) % 2147483647) % n
    let seen = 0
    while (seen < 250) {
      const pieces = ['Q', 'R', 'B', 'N', 'P', 'p', 'r', 'q', 'n', 'b'], g = new Chess()
      g.clear()
      for (const p of ['K', 'k', pieces[rand(10)], pieces[rand(10)]]) {
        const s = `${'abcdefgh'[rand(8)]}${/p/i.test(p) ? 2 + rand(6) : 1 + rand(8)}` as 'a1'
        g.put({ type: p.toLowerCase() as 'k', color: p < 'a' ? 'w' : 'b' }, s)
      }
      const fen = `${g.fen().split(' ')[0]} ${rand(2) ? 'w' : 'b'} - - 0 1`
      try { g.load(fen) } catch { continue }
      if (g.isAttacked(g.findPiece({ type: 'k', color: g.turn() === 'w' ? 'b' : 'w' })[0], g.turn()) || g.isGameOver()) continue
      const b = BareBoard.from(fen), r = tb.look(fen)!
      expect(b.moves()).toHaveLength(g.moves().length)
      expect(Math.sign(Math.max(...r.moves.map((m) => m.wdl))), fen).toBe(Math.sign(r.wdl))
      seen++
    }
  })
  it('puts results into words', () => {
    expect([exactResult(2, 'b'), exactResult(-2, 'b'), exactResult(0, 'w')]).toEqual(['Black wins', 'White wins', 'Draw'])
    expect([slip(2, 0), slip(2, -2), slip(0, -2), slip(0, 0), slip(1, 0), slip(-2, -2)]).toEqual(['win to draw', 'win to loss', 'draw to loss', 'same', 'same', 'same'])
    expect([inTables('4k3/8/8/8/8/8/8/4K2R w - - 0 1'), inTables('4k3/8/8/8/8/8/8/4K2R w K - 0 1'), inTables(new Chess().fen())]).toEqual([true, false, false])
  })
})

describe('the download', () => {
  const folder = join(mkdtempSync(join(tmpdir(), 'chesslab-tables-')), 'tablebases')
  afterAll(() => rmSync(join(folder, '..'), { recursive: true, force: true }))
  const data: Record<string, string> = { 'KQPvKQ.rtbw': 'first file', 'KQPvKQ.rtbz': 'second' }
  const list = Object.entries(data).map(([n, d]): TableEntry => [n, d.length, createHash('sha256').update(d).digest('hex')])
  const finished = async (d: TableDownload) => { while (d.status().running) await new Promise((r) => setTimeout(r, 5)); return d.status() }

  it('lists every ending with 5 pieces, over a secure address', () => {
    const s = new TableDownload(folder, fetch).status()
    expect(s).toMatchObject({ complete: false, running: false, done: 0, total: 979611840 })
  })
  it('keeps good files, refuses damaged ones and goes on where it stopped', async () => {
    const asked: string[] = []
    let spoil = true
    const d = new TableDownload(folder, async (url) => {
      asked.push(url)
      const name = url.split('/').at(-1)!
      return new Response(spoil && name.endsWith('z') ? 'secomd' : data[name])
    }, 'https://test', list)
    d.start()
    expect(await finished(d)).toMatchObject({ complete: false, done: 10, problem: 'A file arrived damaged, so it was not kept. Try again.' })
    expect(readdirSync(folder)).toEqual(['KQPvKQ.rtbw'])
    spoil = false
    d.start()
    expect(await finished(d)).toMatchObject({ complete: true, done: 16, problem: null })
    expect(asked).toEqual(['https://test/3-4-5-wdl/KQPvKQ.rtbw', 'https://test/3-4-5-dtz/KQPvKQ.rtbz', 'https://test/3-4-5-dtz/KQPvKQ.rtbz'])
    expect(readFileSync(join(folder, 'KQPvKQ.rtbz'), 'utf8')).toBe('second')
  })
  it('gives up on a connection that goes silent', async () => {
    const own = join(folder, 'silent')
    const d = new TableDownload(own, async (_u, init) => new Response(new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('fir')); init.signal!.addEventListener('abort', () => c.error(new Error('lost'))) } })), 'https://test', list, 50)
    d.start()
    expect(await finished(d)).toMatchObject({ complete: false, done: 0, problem: 'The download stopped. Check your internet connection and try again.' })
    rmSync(own, { recursive: true })
  })
  it('can be stopped, and deletes only its own files', async () => {
    writeFileSync(join(folder, 'mine.txt'), 'x')
    const d = new TableDownload(folder, (_u, init) => new Promise((_r, no) => init.signal!.addEventListener('abort', () => no(new Error('stopped')))), 'https://test', [...list, ['KRPvKR.rtbw', 5, 'x']])
    d.start()
    expect(d.status().running).toBe(true)
    d.stop()
    expect(await finished(d)).toMatchObject({ complete: false, problem: null })
    d.remove()
    expect(readdirSync(folder)).toEqual(['mine.txt'])
  })
})
