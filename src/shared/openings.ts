import { Chess } from 'chess.js'
import { pickUsual, usualMoves } from './book'

/** Short opening lines. Bots with favorite openings and the coach follow these. */
export const OPENINGS: Array<{ name: string; line: string }> = [
  { name: 'Italian Game', line: 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6' },
  { name: 'Italian Game, Two Knights', line: 'e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Be7 O-O O-O' },
  { name: 'Ruy Lopez', line: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7' },
  { name: 'Scotch Game', line: 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nc3 Bb4' },
  { name: 'Four Knights Game', line: 'e4 e5 Nf3 Nc6 Nc3 Nf6 Bb5 Bb4 O-O O-O' },
  { name: 'Petrov Defense', line: 'e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 d4 d5' },
  { name: 'Vienna Game', line: 'e4 e5 Nc3 Nf6 Bc4 Nc6 d3 Bb4' },
  { name: 'Sicilian Defense, Open', line: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6' },
  { name: 'Sicilian Defense, Classical', line: 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 d6' },
  { name: 'Sicilian Defense, Alapin', line: 'e4 c5 c3 Nf6 e5 Nd5 d4 cxd4 Nf3 Nc6' },
  { name: 'French Defense', line: 'e4 e6 d4 d5 Nc3 Nf6 Bg5 Be7' },
  { name: 'French Defense, Exchange', line: 'e4 e6 d4 d5 exd5 exd5 Nf3 Nf6 Bd3 Bd6' },
  { name: 'Caro-Kann Defense', line: 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6' },
  { name: 'Caro-Kann, Advance', line: 'e4 c6 d4 d5 e5 Bf5 Nf3 e6 Be2 c5' },
  { name: 'Scandinavian Defense', line: 'e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6 Nf3 c6' },
  { name: 'Pirc Defense', line: 'e4 d6 d4 Nf6 Nc3 g6 Nf3 Bg7 Be2 O-O' },
  { name: "Queen's Gambit Declined", line: 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O' },
  { name: 'Slav Defense', line: 'd4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5' },
  { name: "Queen's Gambit Accepted", line: 'd4 d5 c4 dxc4 Nf3 Nf6 e3 e6 Bxc4 c5' },
  { name: 'London System', line: 'd4 d5 Bf4 Nf6 e3 e6 Nf3 Bd6 Bg3 O-O' },
  { name: "King's Indian Defense", line: 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O' },
  { name: 'Nimzo-Indian Defense', line: 'd4 Nf6 c4 e6 Nc3 Bb4 e3 O-O Bd3 d5' },
  { name: "Queen's Indian Defense", line: 'd4 Nf6 c4 e6 Nf3 b6 g3 Bb7 Bg2 Be7' },
  { name: 'Catalan Opening', line: 'd4 Nf6 c4 e6 g3 d5 Bg2 Be7 Nf3 O-O' },
  { name: 'Grünfeld Defense', line: 'd4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4 Nxc3' },
  { name: 'Modern Benoni', line: 'd4 Nf6 c4 c5 d5 e6 Nc3 exd5 cxd5 d6' },
  { name: "King's Indian Attack", line: 'Nf3 Nf6 g3 g6 Bg2 Bg7 O-O O-O d3 d6' },
  { name: 'Modern Defense', line: 'e4 g6 d4 Bg7 Nc3 d6 Nf3 a6' },
  { name: 'Dutch Defense', line: 'd4 f5 g3 Nf6 Bg2 e6 Nf3 Be7 O-O O-O' },
  { name: 'English Opening', line: 'c4 e5 Nc3 Nf6 Nf3 Nc6 g3 Bb4' },
  { name: 'English Opening, Symmetrical', line: 'c4 c5 Nf3 Nf6 Nc3 Nc6 g3 g6 Bg2 Bg7' },
  { name: 'Réti Opening', line: 'Nf3 d5 g3 Nf6 Bg2 e6 O-O Be7 d3 O-O' }
]

/** More lines for the bots with favorite openings. The coach has its own list in plan.ts and does not name openings by these. */
export const BOT_OPENINGS: Array<{ name: string; line: string }> = [
  { name: 'Wayward Queen Attack', line: 'e4 e5 Qh5 Nc6 Bc4 g6 Qf3 Nf6 Ne2 Bg7' },
  { name: 'Center Game', line: 'e4 e5 d4 exd4 Qxd4 Nc6 Qe3 Nf6 Nc3 Be7' },
  { name: 'Italian Game, Knight Attack', line: 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5 Bb5 c6 dxc6 bxc6' },
  { name: "Bishop's Opening", line: 'e4 e5 Bc4 Nf6 d3 Nc6 Nf3 Be7' },
  { name: "King's Gambit", line: 'e4 e5 f4 exf4 Nf3 g5 Bc4 Bg7 O-O d6' },
  { name: "King's Gambit, Declined", line: 'e4 e5 f4 Bc5 Nf3 d6 c3 Nf6' },
  { name: 'Danish Gambit', line: 'e4 e5 d4 exd4 c3 dxc3 Bc4 cxb2 Bxb2 d5' },
  { name: 'Evans Gambit', line: 'e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4 c3 Ba5 d4 exd4 O-O' },
  { name: 'Latvian Gambit', line: 'e4 e5 Nf3 f5 Nxe5 Qf6 d4 d6 Nc4 fxe4' },
  { name: 'Albin Countergambit', line: 'd4 d5 c4 e5 dxe5 d4 Nf3 Nc6' },
  { name: 'Budapest Gambit', line: 'd4 Nf6 c4 e5 dxe5 Ng4 Nf3 Nc6 e3 Ngxe5' },
  { name: 'Stonewall Attack', line: 'd4 d5 e3 Nf6 Bd3 e6 f4 c5 c3 Nc6 Nf3 Bd6' },
  { name: 'Stonewall Dutch', line: 'd4 f5 g3 Nf6 Bg2 e6 Nf3 d5 O-O Bd6 c4 c6' },
  { name: 'French Defense, Advance', line: 'e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Qb6' },
  { name: "Queen's Gambit Declined, Exchange", line: 'd4 d5 c4 e6 Nc3 Nf6 cxd5 exd5 Bg5 Be7 e3 O-O' }
]

const lines = [...OPENINGS, ...BOT_OPENINGS].map((o) => {
  const game = new Chess()
  return { name: o.name, uci: o.line.split(' ').map((san) => game.move(san).lan) }
})

/** A book reply for this move history, or null once the game has left the book. Without a favorite opening, it is what people of that rating play. */
export function bookMove(history: string[], names?: string[], random: () => number = Math.random, rating = 1500): string | null {
  const fits = lines.filter((l) => l.uci.length > history.length && history.every((m, i) => l.uci[i] === m))
  const favorite = names ? fits.filter((l) => names.some((n) => l.name.toLowerCase().startsWith(n.toLowerCase()))) : []
  const usual = favorite.length ? null : pickUsual(usualMoves(history, rating), random)
  if (usual) return usual
  // A line of somebody else's is only for a bot that likes it.
  const pool = favorite.length ? favorite : fits.filter((l) => lines.indexOf(l) < OPENINGS.length)
  return pool.length ? pool[Math.floor(random() * pool.length)].uci[history.length] : null
}

export function openingName(history: string[]): string | null {
  const scored = lines.slice(0, OPENINGS.length).map((l) => {
    let n = 0
    while (n < l.uci.length && n < history.length && l.uci[n] === history[n]) n++
    return { name: l.name, n }
  })
  const n = Math.max(...scored.map((s) => s.n))
  const best = scored.filter((s) => s.n === n).map((s) => s.name)
  if (n < 2) return null
  if (best.length === 1) return n >= 4 || history.length < 4 ? best[0] : null
  // Several lines still fit: name what they share, or nothing.
  const families = new Set(best.map((b) => b.split(/,| Defense| Game| Accepted| Declined/)[0]))
  return families.size === 1 ? best[0].split(/,| Accepted| Declined/)[0] : null
}
