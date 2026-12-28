// Measures how well the double's openings predict what players do next, on games from Lichess (CC0, https://database.lichess.org).
// Usage: npx vite-node -c vitest.config.ts scripts/measure-double.ts -- <lichess_db_standard_rated_....pgn.zst> [players]
// For each player it learns from their first games of the month and looks at the 20 games after those. No name is printed or kept.
import { createReadStream } from 'node:fs'
import { createInterface } from 'node:readline'
import { createZstdDecompress } from 'node:zlib'
import { Chess } from 'chess.js'
import { usualMoves } from '../src/shared/book'
import { habitsAt, learn } from '../src/shared/double'
import { START_FEN } from '../src/shared/position'
import type { PlayedGame } from '../src/shared/results'

const LEARN = [10, 25, 50, 100], TEST = 20, PRIOR = [0.5, 1, 2, 4]
const [file, most = '60'] = process.argv.slice(2).filter((a) => !a.includes('measure-double'))
type Raw = { text: string; color: 'w' | 'b'; elo: number }
const all = new Map<string, Raw[]>()
let h: Record<string, string> = {}
for await (const line of createInterface({ input: createReadStream(file).pipe(createZstdDecompress()) })) {
  const tag = /^\[(\w+) "(.*)"\]/.exec(line)
  if (tag) { if (tag[1] === 'Event') h = {}; h[tag[1]] = tag[2] }
  else if (line.startsWith('1. ') && !/bullet/i.test(h.Event))
    for (const [name, color, elo] of [[h.White, 'w', h.WhiteElo], [h.Black, 'b', h.BlackElo]] as const) (all.get(name) ?? all.set(name, []).get(name)!).push({ text: line, color, elo: Number(elo) || 1500 })
}
const need = LEARN.at(-1)! + TEST
const players = [...all.values()].filter((g) => g.length >= need).slice(0, Number(most))
console.log(`${players.length} players with ${need} games`)
const read = ({ text, color }: Raw): PlayedGame => {
  const g = new Chess(), moves: string[] = []
  for (const t of text.replace(/\{[^}]*\}/g, '').split(' ').filter((t) => /^[a-hKQRBNO]/.test(t)).slice(0, 31)) moves.push(g.move(t).lan)
  return { game: { startFen: START_FEN, moves, result: '1-0' } as PlayedGame['game'], color }
}
const sum = new Map<string, number>()
const add = (k: string, v: number) => sum.set(k, (sum.get(k) ?? 0) + v)
for (const raw of players) {
  const games = raw.slice(0, need).map(read), test = games.slice(-TEST), elo = raw[need - 1].elo
  for (const n of LEARN) {
    const known = learn(games.slice(LEARN.at(-1)! - n, LEARN.at(-1)!).reverse())
    for (const { game, color } of test)
      for (let ply = color === 'w' ? 0 : 1; ply < Math.min(20, game.moves.length); ply += 2) {
        const past = game.moves.slice(0, ply), did = game.moves[ply], habits = habitsAt(known, past)
        const book = usualMoves(past, elo), total = book.reduce((a, b) => a + b.share, 0)
        const usual = total ? (book.find((b) => b.uci === did)?.share ?? 0) / total : 0
        const seen = habits.reduce((a, b) => a + b.games, 0), mine = habits.find((x) => x.uci === did)?.games ?? 0
        const key = `${n}`
        add(`${key} all`, 1); add(`${key} book`, usual)
        if (seen) { add(`${key} seen`, 1); add(`${key} top`, Number(habits[0].uci === did)); add(`${key} bookseen`, usual) }
        for (const k of PRIOR) add(`${key} mix${k}`, (mine + k * usual) / (seen + k))
        if (seen === 1) { add(`${key} one`, 1); add(`${key} onehit`, mine); add(`${key} onebook`, usual) }
      }
  }
}
const pc = (a: number, b: number) => `${((100 * a) / b).toFixed(1)}%`
for (const n of LEARN) {
  const v = (k: string) => sum.get(`${n} ${k}`) ?? 0
  console.log(`${n} games: position known ${pc(v('seen'), v('all'))}; there the usual move is right ${pc(v('top'), v('seen'))} (book ${pc(v('bookseen'), v('seen'))}); seen once ${pc(v('onehit'), v('one'))} (book ${pc(v('onebook'), v('one'))}); over the first ten moves book ${pc(v('book'), v('all'))}, ${PRIOR.map((k) => `mix ${k} ${pc(v(`mix${k}`), v('all'))}`).join(', ')}`)
}
