// Plays the games for measure-bots.mjs, moving just as the app does.
import { createHash } from 'node:crypto'
import { setPriority, constants } from 'node:os'
import { Chess } from 'chess.js'
import { BOOK_FROM, BUILT_IN_BOTS } from '@shared/bots'
import { chooseMove, positionKey, type HouseLevel } from '@shared/engine'
import { GAUNTLET } from '@shared/gauntlet'
import { ownMove, RULES, type HumanLevel, type Repertoire } from '@shared/human'
import { bookMove } from '@shared/openings'
import { CHECKMATE, type Evaluation } from '@shared/review'
import { askFor, samplePolicy } from '@shared/maia'
import { MAIA3_SEEN } from '@shared/maia3'
import { humanMove, maiaPolicy } from '../src/main/maia'
import { UciEngine } from '../src/main/uci'

export interface Player { key: string; id: string; kind: 'house' | 'helper' | 'stockfish' | 'maia' | 'human'; start: number; anchor?: boolean; level?: HouseLevel; openings?: string[]; human?: HumanLevel; own?: Repertoire }
/** A player that only exists to fill the wide gap between Pip and Greta, so that games there are not all one-sided. */
const HELPER: HouseLevel = { depth: 1, quiesce: false, noise: 130, blunder: 0.45, timeMs: 300 }
export const PLAYERS: Player[] = [
  ...BUILT_IN_BOTS.flatMap((b): Player[] => (b.kind === 'house' ? [{ key: `${b.id} ${JSON.stringify([b.level, b.openings])}`, id: b.id, kind: 'house', start: b.rating!, level: b.level, openings: b.openings }] : [])),
  ...[1320, 1450, 1600, 1750, 1900, 2050, 2200].map((elo): Player => ({ key: `stockfish-${elo}`, id: `stockfish-${elo}`, kind: 'stockfish', start: elo, anchor: true })),
  // Set to these ratings, without the correction that the app makes with askFor.
  ...['maia', 'maia3'].flatMap((id) => [1000, 1500, 2000].map((r): Player => ({ key: `${id}-${r}`, id: `${id}-${r}`, kind: 'maia', start: r }))),
  // Maia at the ratings the app offers, asked the way the app asks.
  ...[1200, 1300, 1400, 1500, 1600].map((r): Player => ({ key: `maia3-app-${r}`, id: `maia3-app-${r}`, kind: 'maia', start: askFor(r, MAIA3_SEEN) })),
  { key: `helper ${JSON.stringify([HELPER])}`, id: 'helper', kind: 'helper', start: 0, level: HELPER },
  // The opponents in the gauntlet. Their openings are long, so the key only has a short code for them and the rules.
  ...GAUNTLET.map((b): Player => ({ key: `${b.id} ${JSON.stringify(b.level)} ${createHash('sha256').update(JSON.stringify([RULES, b.own])).digest('hex').slice(0, 8)}`, id: b.id, kind: 'human', start: b.rating, human: b.level, own: b.own })),
  // Levels to try out before a bot gets them: BOTS='[{"key":"try-1","id":"try-1","kind":"house","start":1500,"level":{…}}]'
  ...(JSON.parse(process.env.BOTS ?? '[]') as Player[])
]
const OFF_BOOK: HouseLevel = { depth: 3, quiesce: true, noise: 35, blunder: 0, timeMs: 800 }
const MAX_PLIES = 300

if (process.argv.includes('--play')) {
  setPriority(constants.priority.PRIORITY_LOW)
  // Many players run at once, so each Maia keeps to one thread. Otherwise they take turns on the same threads and slow every bot down.
  const { InferenceSession } = await import('onnxruntime-node'), open = InferenceSession.create.bind(InferenceSession) as (file: string, o?: object) => ReturnType<typeof InferenceSession.create>
  Object.assign(InferenceSession, { create: (file: string) => open(file, { intraOpNumThreads: 1, interOpNumThreads: 1 }) })
  const engine = new UciEngine({ command: process.execPath, args: ['node_modules/stockfish/bin/stockfish-19-lite-single.js'], cwd: process.cwd() })
  process.on('exit', () => engine.stop())
  process.on('disconnect', () => process.exit())
  const start = new Chess().fen()
  // The same seed gives the same choices, apart from Stockfish's own at limited strength and searches that run out of time.
  let state = 0
  const random = () => { state = (state + 0x6d2b79f5) | 0; let t = Math.imul(state ^ (state >>> 15), 1 | state); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }

  // Thinking time is stretched by this when the computer is busy. See crew.mjs.
  let slower = 1, quiet = 0
  const fixedWork = () => {
    const t = performance.now()
    chooseMove('r1bq1rk1/pp2bppp/2n1pn2/2pp4/3P1B2/2PBPN2/PP1N1PPP/R2QK2R w KQ - 0 8', { depth: 4, quiesce: true, noise: 0, blunder: 0, timeMs: 1e9 }, () => 0.5)
    return performance.now() - t
  }
  let timed = 0
  const keepPace = (now = false) => { if (quiet && (now || performance.now() - timed > 5000)) { timed = performance.now(); slower = 0.7 * slower + 0.3 * Math.max(1, fixedWork() / quiet) } }
  process.on('message', (m: { time?: true; quiet?: number }) => {
    if (m.quiet || m.time) for (let i = 0; i < 10; i++) fixedWork()
    if (m.quiet) { quiet = m.quiet; for (let i = 0; i < 10; i++) keepPace(true) }
    if (m.time) process.send!({ took: Math.min(...Array.from({ length: 10 }, fixedWork)) })
  })

  const pick = async (p: Player, game: Chess, moves: string[], seen: string[]): Promise<string> => {
    if (p.kind === 'human') {
      const own = p.own && ownMove(p.own, game.fen(), random)
      if (own) return own
      const g = new Chess(), fens = [g.fen(), ...moves.map((m) => { g.move(m); return g.fen() })]
      return humanMove({ maia3: 'models/maia3-5m.onnx', maia2: '' }, fens, game.moves({ verbose: true }).map((m) => m.lan), p.human!, 4000 * slower, random)
    }
    if (!p.level || p.start >= BOOK_FROM) {
      const book = bookMove(moves, p.openings, random, p.start)
      if (book) return book
    }
    if (p.level) return chooseMove(game.fen(), { ...p.level, timeMs: p.level.timeMs * slower }, random, seen)!
    if (p.kind === 'maia') {
      const three = p.id.startsWith('maia3')
      if (!three && moves.length < 10) return chooseMove(game.fen(), OFF_BOOK, random, seen)!
      const g = new Chess(), fens = [g.fen(), ...moves.map((m) => { g.move(m); return g.fen() })]
      return samplePolicy(await maiaPolicy({ maia3: three ? 'models/maia3-5m.onnx' : '', maia2: 'models/maia2-rapid.onnx' }, fens, game.moves({ verbose: true }).map((m) => m.lan), p.start), random)
    }
    // At these strengths Stockfish settles on its move within the first few depths, so a deeper look only costs time.
    return (await engine.search(start, moves, 'go depth 12', { UCI_LimitStrength: 'true', UCI_Elo: String(p.start) })).best!
  }
  const START = new Chess().fen(), FULL = { UCI_LimitStrength: 'false' }
  const score = async (g: Chess, go: string): Promise<Evaluation> => (g.isCheckmate() ? { cp: g.turn() === 'b' ? CHECKMATE : -CHECKMATE, best: null } : g.isGameOver() ? { cp: 0, best: null } : engine.search(g.fen(), [], go, FULL, 60000, true))
  process.on('message', async (m: { positions?: true; moves: string[]; played: string; who: string[]; look: string; seed: number; before?: Evaluation; after?: Record<string, Evaluation> }) => {
    if (!m.positions) return
    state = m.seed
    keepPace()
    try {
      // One position of a game: what each player would do there, and what those moves and the one that was played are worth.
      const game = new Chess(START), seen: string[] = []
      for (const uci of m.moves) { seen.push(positionKey(game.fen())); game.move(uci) }
      const before = m.before ?? await score(game, m.look), after: Record<string, Evaluation> = m.after ?? {}, chosen: Record<string, string> = {}, ms: Record<string, number> = {}
      for (const key of m.who) { const t = performance.now(); const p = PLAYERS.find((x) => x.key === key)!; chosen[key] = await pick(p, game, m.moves, seen); ms[key] = Math.round(performance.now() - t) }
      for (const uci of new Set([m.played, ...Object.values(chosen)])) {
        if (after[uci]) continue
        const g = new Chess(game.fen())
        g.move(uci)
        after[uci] = await score(g, m.look)
      }
      process.send!({ before, after, chosen, ms, slower })
    } catch (e) { process.send!({ error: String((e as Error).stack) }) }
  })
  process.on('message', async ({ positions, white, black, opening = [], seed = Math.floor(Math.random() * 2 ** 31), review, plies = MAX_PLIES, look = 'go depth 14 movetime 4000' }: { white: string; black: string; positions?: true; opening?: string[]; seed?: number; review?: boolean; plies?: number; look?: string }) => {
    if (positions || !white) return
    state = seed
    keepPace()
    const began = performance.now()
    try {
      const sides = [white, black].map((k) => PLAYERS.find((p) => p.key === k)!)
      const game = new Chess()
      const moves: string[] = []
      const seen: string[] = []
      for (const uci of opening) { seen.push(positionKey(game.fen())); moves.push(game.move(uci).lan) }
      while (!game.isGameOver() && moves.length < plies) {
        const uci = await pick(sides[moves.length % 2], game, moves, seen)
        seen.push(positionKey(game.fen()))
        moves.push(game.move(uci).lan)
      }
      // Looks at each position the way a review in the app does.
      const evals: Evaluation[] = []
      if (review) {
        const again = new Chess()
        for (let i = 0; i <= moves.length; i++) {
          evals.push(again.isCheckmate() ? { cp: again.turn() === 'b' ? CHECKMATE : -CHECKMATE, best: null } : again.isGameOver() ? { cp: 0, best: null } : await engine.search(again.fen(), [], look, { UCI_LimitStrength: 'false' }, 60000, true))
          if (i < moves.length) again.move(moves[i])
        }
      }
      process.send!({ white, black, slower, took: (performance.now() - began) / 1000, ...(opening.length ? { opening, seed } : {}), ...(review ? { moves, evals } : {}), score: game.isCheckmate() ? (game.turn() === 'b' ? 1 : 0) : 0.5 })
    } catch (e) { process.send!({ error: String((e as Error).stack) }) }
  })
}
