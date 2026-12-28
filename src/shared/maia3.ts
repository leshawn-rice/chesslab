// Board encoding for the Maia-3 network, matching tokenize_board and its move list in CSSLab/maia3.
// The network always sees the board from the side that is to move, with up to seven earlier positions.
const PIECES = 'PNBRQK'
const HISTORY = 8
export const MAIA3_MOVES = 64 * 64 + 8 * 8 * 4

const flip = (uci: string) => uci[0] + (9 - Number(uci[1])) + uci[2] + (9 - Number(uci[3])) + uci.slice(4)

/** One row for each square, with the pieces of the last eight positions, oldest first. A short game repeats its first position. */
export function encodeHistory(fens: string[]): Float32Array {
  const seen = fens.slice(-HISTORY)
  while (seen.length < HISTORY) seen.unshift(seen[0])
  const t = new Float32Array(64 * 12 * HISTORY)
  seen.forEach((fen, at) => {
    const [rows, turn] = fen.split(' ')
    rows.split('/').forEach((row, i) => {
      const rank = turn === 'b' ? i : 7 - i
      let file = 0
      for (const c of row) {
        if (c >= '1' && c <= '8') { file += Number(c); continue }
        const own = (c === c.toUpperCase()) === (turn === 'w')
        t[(rank * 8 + file++) * 12 * HISTORY + at * 12 + PIECES.indexOf(c.toUpperCase()) + (own ? 0 : 6)] = 1
      }
    })
  })
  return t
}

/** Where a move stands in the network's answer: from and to square, and promotions after all of those. */
export function maia3Index(uci: string, black: boolean): number {
  const m = black ? flip(uci) : uci, from = m.charCodeAt(0) - 97, to = m.charCodeAt(2) - 97
  return m[4] ? 4096 + (from * 8 + to) * 4 + 'qrbn'.indexOf(m[4]) : ((Number(m[1]) - 1) * 8 + from) * 64 + (Number(m[3]) - 1) * 8 + to
}

/** Like `askFor` of Maia-2. In 458 games, asking for 1000, 1500 and 2000 gave play of about 1280, 1500 and 1600. */
export const MAIA3_SEEN: [number, number][] = [[1280, 1000], [1500, 1500], [1600, 2000]]
