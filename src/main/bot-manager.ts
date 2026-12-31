import { Worker } from 'node:worker_threads'
import { Chess } from 'chess.js'
import { coachOpponent, type Bot, type CustomBot } from '@shared/bots'
import { positionKey, type HouseLevel, type Style } from '@shared/engine'
import { planMove, type OpeningChoice } from '@shared/plan'
import { bookMove } from '@shared/openings'
import { CHECKMATE, QUALITIES, type Analysis, type Evaluation, type Quality } from '@shared/review'
import { RANK, UciEngine, type OpenEngine, type Rank, type UciCommand } from './uci'
import { llmMove } from './llm'
import type { HouseTask } from './house-worker'
import { hasMaia3, humanMove, maiaMove, type MaiaFiles } from './maia'
import { ownMove } from '@shared/human'

const START = new Chess().fen()
const FALLBACK: HouseLevel = { depth: 2, quiesce: true, noise: 60, blunder: 0, nodes: 20000, timeMs: 2000 }
/** Maia-2 was trained without the first moves of games and can walk its king out on move two, so our own engine plays those. Maia-3 was trained with them. */
const UNTRAINED = 10
const OFF_BOOK: HouseLevel = { depth: 3, quiesce: true, noise: 35, blunder: 0, nodes: 80000, timeMs: 3000 }

/** A fixed depth, so that the result does not depend on how busy the computer is. The time limit is only for very slow ones. */
const goAt = (q: Quality) => `go depth ${QUALITIES[q].depth} movetime ${QUALITIES[q].ms}`

export class BotManager {
  private stockfish: UciEngine
  private analyst: UciEngine
  /** The analysis board has its own engine, so that a long search does not delay hints or the coach. */
  private explorer: UciEngine
  private exploring: AbortController | null = null
  private engines = new Map<string, UciEngine>()
  private worker: Worker | null = null
  private waiting = new Map<number, { resolve: (uci: string | null) => void; reject: (e: Error) => void }>()
  private nextId = 1
  private closed = false

  constructor(private readonly paths: { stockfish: UciCommand | OpenEngine; maia: MaiaFiles; houseWorker: string; /** The app runs Maia in another process. */ maiaMove?: typeof maiaMove; humanMove?: typeof humanMove }) {
    this.stockfish = new UciEngine(paths.stockfish)
    this.analyst = new UciEngine(paths.stockfish, true)
    this.explorer = new UciEngine(paths.stockfish, true)
  }

  private house(task: HouseTask): Promise<string | null> {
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
      this.worker!.postMessage({ id, task })
    })
  }

  async move(bot: Bot, rating: number | undefined, startFen: string, moves: string[], plan?: { style?: Style; opening?: OpeningChoice }, /** What is left on the bot's clock, in milliseconds. */ left?: number): Promise<{ uci: string; note?: string }> {
    if (bot.kind === 'coach' || bot.kind === 'double') {
      const g = new Chess(startFen)
      for (const m of moves) g.move(m)
      const asked = plan?.opening && planMove(plan.opening, g.fen())
      if (asked) return { uci: asked }
      const as = coachOpponent(rating ?? 1000, plan?.style)
      return this.move(as.bot, as.rating, startFen, moves, undefined, left)
    }
    const game = new Chess(startFen)
    const seen: string[] = [], fens = [game.fen()]
    for (const m of moves) { seen.push(positionKey(game.fen())); game.move(m); fens.push(game.fen()) }
    if (game.isGameOver()) throw new Error('The game is already over.')
    const legal = game.moves({ verbose: true }).map((m) => m.lan)
    const fen = game.fen()

    const usesBook = bot.kind === 'maia' || (bot.kind === 'stockfish' && !bot.full)
    if (usesBook && startFen === START) {
      const book = bookMove(moves, bot.openings, Math.random, rating ?? bot.rating ?? 1500)
      if (book) return { uci: book }
    }

    const own = bot.kind === 'human' && startFen === START ? ownMove(bot.own, fen) : null
    if (own) return { uci: own }

    // With a clock running, no move takes more than a small part of what is left.
    const within = (ms: number) => (left === undefined ? ms : Math.round(Math.min(ms, Math.max(30, left / 40))))
    const engine = (level: HouseLevel) => this.house({ fen, level: { ...level, timeMs: within(level.timeMs) }, seen })
    let uci: string | null = null
    let note: string | undefined
    if (bot.kind === 'house') uci = await this.house({ bot: { name: bot.name, rating: rating ?? bot.rating ?? 1500, openings: bot.openings, level: { ...bot.level, timeMs: within(bot.level.timeMs) } }, moves, startFen })
    else if ((bot.kind === 'maia' || bot.kind === 'human') && startFen === START && moves.length < UNTRAINED && !hasMaia3(this.paths.maia)) uci = await engine(OFF_BOOK)
    else if (bot.kind === 'maia') uci = await (this.paths.maiaMove ?? maiaMove)(this.paths.maia, fens, legal, rating ?? 1500)
    else if (bot.kind === 'human') uci = await (this.paths.humanMove ?? humanMove)(this.paths.maia, fens, legal, bot.level, within(4000))
    else if (bot.kind === 'stockfish') {
      const limits: Record<string, string> = bot.full ? { UCI_LimitStrength: 'false' } : { UCI_LimitStrength: 'true', UCI_Elo: String(Math.min(3190, Math.max(1320, rating ?? 1320))) }
      uci = (await this.stockfish.search(startFen, moves, `go movetime ${within(700)}`, limits)).best
    } else if (bot.kind === 'uci') uci = (await this.custom(bot).search(startFen, moves, `go movetime ${within(bot.moveTimeMs)}`, bot.options, bot.moveTimeMs + 60000)).best
    else {
      uci = await llmMove(bot, game)
      if (!uci) {
        uci = await engine(FALLBACK)
        note = `${bot.name} didn't give a legal move after three tries, so ChessLab chose this one.`
      }
    }
    // Every bot's move is checked against the rules here.
    if (!uci || !legal.includes(uci)) throw new Error(`${bot.name} answered with a move that isn't legal${uci ? ` (${uci})` : ''}.`)
    return { uci, note }
  }

  private custom(bot: Extract<Bot, { kind: 'uci' }>): UciEngine {
    if (this.closed) throw new Error('ChessLab is closing.')
    let e = this.engines.get(bot.id)
    if (!e) this.engines.set(bot.id, (e = new UciEngine({ command: bot.command, args: bot.args })))
    return e
  }

  /** Drops a running engine so that changed settings take effect. */
  forget(id: string): void {
    this.engines.get(id)?.close()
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

  private looks = new Map<string, Promise<Evaluation>>()
  /** The coach's look at a position. Kept for a while, because the next comment starts where this one ended. */
  look(fen: string, quality: Quality = 'normal'): Promise<Evaluation> {
    const g = new Chess(fen)
    if (g.isCheckmate()) return Promise.resolve({ cp: g.turn() === 'b' ? CHECKMATE : -CHECKMATE, best: null })
    if (g.isGameOver()) return Promise.resolve({ cp: 0, best: null })
    // Someone is waiting, so never a deep search.
    const go = goAt(quality === 'fast' ? 'fast' : 'normal'), key = `${go} ${fen}`
    let e = this.looks.get(key)
    if (!e) {
      if (this.looks.size > 400) this.looks.clear()
      e = this.analyst.search(fen, [], go, {}, 60000, true)
      e.catch(() => this.looks.delete(key))
      this.looks.set(key, e)
    }
    return e
  }

  private choices = new Map<string, Promise<Analysis['lines']>>()
  /** The four best moves in a position with their scores. Someone waits for them, so the analysis board makes way. */
  several(fen: string): Promise<Analysis['lines']> {
    let found = this.choices.get(fen)
    if (!found) {
      if (this.choices.size > 100) this.choices.clear()
      let lines: Analysis['lines'] = []
      found = this.explorer.analyze(fen, 4, goAt('normal'), (a) => { lines = a.lines }, new AbortController().signal).then(() => lines)
      found.catch(() => this.choices.delete(fen))
      this.choices.set(fen, found)
    }
    return found
  }

  /** The best of some moves, for "should I move my queen?". */
  async among(fen: string, moves: string[]): Promise<string> {
    return moves.length === 1 ? moves[0] : (await this.analyst.search(fen, [], `go depth 12 movetime 2500 searchmoves ${moves.join(' ')}`, {}, 60000, true)).best ?? moves[0]
  }

  hint(fen: string): Promise<Evaluation> {
    return this.analyst.search(fen, [], 'go movetime 600')
  }

  /** Studies one position with several lines. A new position, or null, ends the one before. */
  async explore(fen: string | null, onInfo: (a: Analysis) => void): Promise<void> {
    this.exploring?.abort()
    this.exploring = null
    if (!fen) return
    const mine = (this.exploring = new AbortController())
    await this.explorer.analyze(fen, 3, 'go depth 30 movetime 25000', onInfo, mine.signal, undefined, RANK.watched)
  }

  /** Restarts a crashed engine and goes on from the same position, up to three times in a review. `rank` may change while the review runs, as when someone opens a game that was being checked in the background. */
  async review(startFen: string, moves: string[], onProgress: (done: number, total: number) => void, quality: Quality = 'normal', rank: () => Rank = () => RANK.watched): Promise<Evaluation[]> {
    const game = new Chess(startFen)
    const out: Evaluation[] = []
    let spare = 3
    const score = async (fen: string): Promise<Evaluation> => {
      for (;;) {
        if (this.closed) throw new Error('ChessLab is closing.')
        try { return await this.analyst.search(fen, [], goAt(quality), {}, 60000, true, rank) } catch (e) { if (!spare--) throw e }
      }
    }
    for (let i = 0; i <= moves.length; i++) {
      if (game.isCheckmate()) out.push({ cp: game.turn() === 'b' ? CHECKMATE : -CHECKMATE, best: null })
      else if (game.isGameOver()) out.push({ cp: 0, best: null })
      else out.push(await score(game.fen()))
      onProgress(i + 1, moves.length + 1)
      if (i < moves.length) game.move(moves[i])
    }
    return out
  }

  close(): void {
    this.closed = true
    for (const e of [this.stockfish, this.analyst, this.explorer, ...this.engines.values()]) e.close()
    void this.worker?.terminate()
  }
}
