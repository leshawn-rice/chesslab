import { Chess } from 'chess.js'

/** Short opening lines. Bots follow one while the game matches it, so no two games start alike. */
export const OPENINGS: Array<{ name: string; line: string }> = [
  { name: 'Italian Game', line: 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6' },
  { name: 'Two Knights Defense', line: 'e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Be7 O-O O-O' },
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
  { name: 'Dutch Defense', line: 'd4 f5 g3 Nf6 Bg2 e6 Nf3 Be7 O-O O-O' },
  { name: 'English Opening', line: 'c4 e5 Nc3 Nf6 Nf3 Nc6 g3 Bb4' },
  { name: 'English Opening, Symmetrical', line: 'c4 c5 Nf3 Nf6 Nc3 Nc6 g3 g6 Bg2 Bg7' },
  { name: 'Réti Opening', line: 'Nf3 d5 g3 Nf6 Bg2 e6 O-O Be7 d3 O-O' }
]

const lines = OPENINGS.map((o) => {
  const game = new Chess()
  return { name: o.name, uci: o.line.split(' ').map((san) => game.move(san).lan) }
})

/** A book reply for this move history, or null once the game has left every line. */
export function bookMove(history: string[], names?: string[], random: () => number = Math.random): string | null {
  const fits = lines.filter((l) => l.uci.length > history.length && history.every((m, i) => l.uci[i] === m))
  const favorite = names ? fits.filter((l) => names.some((n) => l.name.startsWith(n))) : []
  const pool = favorite.length ? favorite : fits
  return pool.length ? pool[Math.floor(random() * pool.length)].uci[history.length] : null
}

export function openingName(history: string[]): string | null {
  let best: { name: string; n: number } | null = null
  for (const l of lines) {
    let n = 0
    while (n < l.uci.length && n < history.length && l.uci[n] === history[n]) n++
    // Four matching half-moves is enough to call it by name.
    if (n >= 4 && n > (best?.n ?? 0)) best = { name: l.name, n }
  }
  return best?.name ?? null
}
