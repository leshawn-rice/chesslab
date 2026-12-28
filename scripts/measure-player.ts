// Plays the games for measure-bots.mjs, moving just as the app does.
import { setPriority, constants } from 'node:os'
import { Chess } from 'chess.js'
import { BUILT_IN_BOTS } from '@shared/bots'
import { chooseMove, positionKey, type HouseLevel } from '@shared/engine'
import { bookMove } from '@shared/openings'
import { CHECKMATE, type Evaluation } from '@shared/review'
import { samplePolicy } from '@shared/maia'
import { maiaPolicy } from '../src/main/maia'
import { UciEngine } from '../src/main/uci'

export interface Player { key: string; id: string; kind: 'house' | 'stockfish' | 'maia'; start: number; anchor?: boolean; level?: HouseLevel; openings?: string[] }
export const PLAYERS: Player[] = [
  ...BUILT_IN_BOTS.flatMap((b): Player[] => (b.kind === 'house' ? [{ key: `${b.id} ${JSON.stringify([b.level, b.openings])}`, id: b.id, kind: 'house', start: b.rating!, level: b.level, openings: b.openings }] : [])),
  ...[1320, 1450, 1600, 1750, 1900, 2050, 2200].map((elo): Player => ({ key: `stockfish-${elo}`, id: `stockfish-${elo}`, kind: 'stockfish', start: elo, anchor: true })),
  // Set to these ratings, without the correction that the app makes with askFor.
  ...['maia', 'maia3'].flatMap((id) => [1000, 1500, 2000].map((r): Player => ({ key: `${id}-${r}`, id: `${id}-${r}`, kind: 'maia', start: r }))),
  // Levels to try out before a bot gets them: BOTS='[{"key":"try-1","id":"try-1","kind":"house","start":1500,"level":{…}}]'
  ...(JSON.parse(process.env.BOTS ?? '[]') as Player[])
]
const OFF_BOOK: HouseLevel = { depth: 3, quiesce: true, noise: 35, blunder: 0, timeMs: 800 }
const MAX_PLIES = 300

if (process.argv.includes('--play')) {
  setPriority(constants.priority.PRIORITY_LOW)
  const engine = new UciEngine({ command: process.execPath, args: ['node_modules/stockfish/bin/stockfish-19-lite-single.js'], cwd: process.cwd() })
  process.on('exit', () => engine.stop())
  process.on('disconnect', () => process.exit())
  const start = new Chess().fen()

  const pick = async (p: Player, game: Chess, moves: string[], seen: string[]): Promise<string> => {
    if (p.kind !== 'house' || p.level!.blunder < 0.5) {
      const book = bookMove(moves, p.openings, Math.random, p.start)
      if (book) return book
    }
    if (p.kind === 'house') return chooseMove(game.fen(), p.level!, Math.random, seen)!
    if (p.kind === 'maia') {
      const three = p.id.startsWith('maia3')
      if (!three && moves.length < 10) return chooseMove(game.fen(), OFF_BOOK, Math.random, seen)!
      const g = new Chess(), fens = [g.fen(), ...moves.map((m) => { g.move(m); return g.fen() })]
      return samplePolicy(await maiaPolicy({ maia3: three ? 'models/maia3-5m.onnx' : '', maia2: 'models/maia2-rapid.onnx' }, fens, game.moves({ verbose: true }).map((m) => m.lan), p.start))
    }
    // At these strengths Stockfish settles on its move within the first few depths, so a deeper look only costs time.
    return (await engine.search(start, moves, 'go depth 12', { UCI_LimitStrength: 'true', UCI_Elo: String(p.start) })).best!
  }
  process.on('message', async ({ white, black, review, plies = MAX_PLIES, look = 'go depth 14 movetime 4000' }: { white: string; black: string; review?: boolean; plies?: number; look?: string }) => {
    try {
      const sides = [white, black].map((k) => PLAYERS.find((p) => p.key === k)!)
      const game = new Chess()
      const moves: string[] = []
      const seen: string[] = []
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
      process.send!({ white, black, ...(review ? { moves, evals } : {}), score: game.isCheckmate() ? (game.turn() === 'b' ? 1 : 0) : 0.5 })
    } catch (e) { process.send!({ error: String((e as Error).stack) }) }
  })
}
