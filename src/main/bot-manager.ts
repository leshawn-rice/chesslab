import { Worker } from 'node:worker_threads'
import { Chess } from 'chess.js'
import type { Bot, CustomBot } from '@shared/bots'
import { positionKey, type HouseLevel } from '@shared/engine'
import { bookMove } from '@shared/openings'
import { CHECKMATE, type Evaluation } from '@shared/review'
import { UciEngine, type UciCommand } from './uci'
import { llmMove } from './llm'
import { maiaMove } from './maia'

const START = new Chess().fen()
const FALLBACK: HouseLevel = { depth: 2, quiesce: true, noise: 60, blunder: 0, timeMs: 500 }

export class BotManager {
  private stockfish: UciEngine
  private analyst: UciEngine
  private engines = new Map<string, UciEngine>()
  private worker: Worker | null = null
  private waiting = new Map<number, { resolve: (uci: string | null) => void; reject: (e: Error) => void }>()
  private nextId = 1

  constructor(private readonly paths: { stockfish: UciCommand; maiaModel: string; houseWorker: string }) {
    this.stockfish = new UciEngine(paths.stockfish)
    this.analyst = new UciEngine(paths.stockfish)
  }

  private house(fen: string, level: HouseLevel, seen: string[]): Promise<string | null> {
    if (!this.worker) {
      const w = new Worker(this.paths.houseWorker)
      const fail = (e: Error) => {
        if (this.worker === w) this.worker = null
        for (const p of this.waiting.values()) p.reject(e)
        this.waiting.clear()
      }
      w.on('message', ({ id, uci }) => { this.waiting.get(id)?.resolve(uci); this.waiting.delete(id) })
      w.on('error', fail)
      w.unref()
      this.worker = w
    }
    const id = this.nextId++
    return new Promise((resolve, reject) => {
      this.waiting.set(id, { resolve, reject })
      this.worker!.postMessage({ id, fen, level, seen })
    })
  }

  async move(bot: Bot, rating: number | undefined, startFen: string, moves: string[]): Promise<{ uci: string; note?: string }> {
    const game = new Chess(startFen)
    const seen: string[] = []
    for (const m of moves) { seen.push(positionKey(game.fen())); game.move(m) }
    if (game.isGameOver()) throw new Error('The game is already over.')
    const legal = game.moves({ verbose: true }).map((m) => m.lan)
    const fen = game.fen()

    // Maia-2 was not trained on the first moves of games, so it needs the book most of all.
    const usesBook = bot.kind === 'maia' || (bot.kind === 'house' && bot.level.blunder < 0.5) || (bot.kind === 'stockfish' && !bot.full)
    if (usesBook && startFen === START) {
      const book = bookMove(moves, bot.openings)
      if (book) return { uci: book }
    }

    let uci: string | null = null
    let note: string | undefined
    if (bot.kind === 'house') uci = await this.house(fen, bot.level, seen)
    else if (bot.kind === 'maia') uci = await maiaMove(this.paths.maiaModel, fen, legal, rating ?? 1500)
    else if (bot.kind === 'stockfish') {
      const limits: Record<string, string> = bot.full ? { UCI_LimitStrength: 'false' } : { UCI_LimitStrength: 'true', UCI_Elo: String(Math.min(3190, Math.max(1320, rating ?? 1320))) }
      uci = (await this.stockfish.search(startFen, moves, 'go movetime 700', limits)).best
    } else if (bot.kind === 'uci') uci = (await this.custom(bot).search(startFen, moves, `go movetime ${bot.moveTimeMs}`, bot.options, bot.moveTimeMs + 60000)).best
    else {
      uci = await llmMove(bot, game)
      if (!uci) {
        uci = await this.house(fen, FALLBACK, seen)
        note = `${bot.name} didn't give a legal move after three tries, so ChessLab chose this one.`
      }
    }
    // Nothing reaches the board without being checked against the rules.
    if (!uci || !legal.includes(uci)) throw new Error(`${bot.name} answered with a move that isn't legal${uci ? ` (${uci})` : ''}.`)
    return { uci, note }
  }

  private custom(bot: Extract<Bot, { kind: 'uci' }>): UciEngine {
    let e = this.engines.get(bot.id)
    if (!e) this.engines.set(bot.id, (e = new UciEngine({ command: bot.command, args: bot.args })))
    return e
  }

  /** Drops a running engine so that changed settings take effect. */
  forget(id: string): void {
    this.engines.get(id)?.stop()
    this.engines.delete(id)
  }

  async test(bot: CustomBot): Promise<string> {
    const started = Date.now()
    const probe = { ...bot, id: '__test__' }
    try {
      const { uci, note } = await this.move(probe, undefined, START, ['e2e4'])
      if (note) return 'Connected, but the model did not give a legal move. You can still play it; ChessLab steps in when that happens.'
      const g = new Chess()
      g.move('e4')
      const name = this.engines.get('__test__')?.name
      return `${name ? `${name} works` : 'It works'}: it answered 1. e4 with ${g.move(uci).san} in ${((Date.now() - started) / 1000).toFixed(1)} seconds.`
    } finally {
      this.forget('__test__')
    }
  }

  hint(fen: string): Promise<Evaluation> {
    return this.analyst.search(fen, [], 'go movetime 600')
  }

  async review(startFen: string, moves: string[], onProgress: (done: number, total: number) => void): Promise<Evaluation[]> {
    const game = new Chess(startFen)
    const out: Evaluation[] = []
    for (let i = 0; i <= moves.length; i++) {
      if (game.isCheckmate()) out.push({ cp: game.turn() === 'b' ? CHECKMATE : -CHECKMATE, best: null })
      else if (game.isGameOver()) out.push({ cp: 0, best: null })
      else out.push(await this.analyst.search(game.fen(), [], 'go depth 14 movetime 400'))
      onProgress(i + 1, moves.length + 1)
      if (i < moves.length) game.move(moves[i])
    }
    return out
  }

  close(): void {
    for (const e of [this.stockfish, this.analyst, ...this.engines.values()]) e.stop()
    void this.worker?.terminate()
  }
}
