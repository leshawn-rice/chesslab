// The puzzle library: what puzzles can be chosen by, how they are stored, and what is said about one once it is over.
import { Chess } from 'chess.js'
import type { Puzzle } from './api'
import { gainOf, ideasOf, list, passed, takes, threatOn } from './facts'
import { NAMES } from './bots'
import { CHECKMATE, type Evaluation } from './review'
import { lineWins } from './weakness'

/** Openings with puzzles of their own: the name shown, and how Lichess writes the family. */
export const PUZZLE_OPENINGS: Record<string, [name: string, tag: string]> = {
  italian: ['Italian Game', 'Italian_Game'], ruylopez: ['Ruy Lopez', 'Ruy_Lopez'], scotch: ['Scotch Game', 'Scotch_Game'], fourknights: ['Four Knights Game', 'Four_Knights_Game'],
  petrov: ["Petrov's Defense", 'Russian_Game'], philidor: ['Philidor Defense', 'Philidor_Defense'], vienna: ['Vienna Game', 'Vienna_Game'], bishops: ["Bishop's Opening", 'Bishops_Opening'],
  kingsgambit: ["King's Gambit Accepted", 'Kings_Gambit_Accepted'], sicilian: ['Sicilian Defense', 'Sicilian_Defense'], french: ['French Defense', 'French_Defense'], carokann: ['Caro-Kann Defense', 'Caro-Kann_Defense'],
  scandinavian: ['Scandinavian Defense', 'Scandinavian_Defense'], pirc: ['Pirc Defense', 'Pirc_Defense'], modern: ['Modern Defense', 'Modern_Defense'], alekhine: ['Alekhine Defense', 'Alekhine_Defense'],
  queenspawn: ["Queen's Pawn Game and London", 'Queens_Pawn_Game'], qgd: ["Queen's Gambit Declined", 'Queens_Gambit_Declined'], qga: ["Queen's Gambit Accepted", 'Queens_Gambit_Accepted'], slav: ['Slav Defense', 'Slav_Defense'],
  kingsindian: ["King's Indian Defense", 'Kings_Indian_Defense'], nimzoindian: ['Nimzo-Indian Defense', 'Nimzo-Indian_Defense'], benoni: ['Benoni Defense', 'Benoni_Defense'], dutch: ['Dutch Defense', 'Dutch_Defense'], english: ['English Opening', 'English_Opening']
}

/** One puzzle in a line: id, position, moves, rating, themes and opening. None of these has a comma in it. */
export const writePuzzle = (p: Puzzle) => [p.id, p.fen, p.moves.join(' '), p.rating, p.themes.join(' '), p.opening ?? ''].join(',')
export const readPuzzles = (text: string): Puzzle[] => text.split('\n').filter(Boolean).map((l) => {
  const [id, fen, moves, rating, themes, opening] = l.trimEnd().split(',')
  return { id, fen, moves: moves.split(' '), rating: Number(rating), themes: themes ? themes.split(' ') : [], ...(opening ? { opening } : {}) }
})

/** What to choose puzzles by. Everything that is set has to match. */
export interface PuzzleChoice { theme?: string; opening?: string; level?: 'easier' | 'harder'; /** Three moves or more to find. */ long?: boolean; collection?: string }
/** Puzzles the person put together. */
export interface Collection { id: string; name: string; puzzles: string[] }
export type CollectionChange = { do: 'create'; id: string; name: string; puzzle?: string } | { do: 'delete'; id: string } | { do: 'add' | 'remove'; id: string; puzzle: string }
/** How many puzzles there are and how many of them were tried, for each ready-made collection and opening. */
export interface Library { all: number; collections: Record<string, { all: number; seen: number }>; openings: Record<string, { all: number; seen: number }> }
/** How far from the person's rating the easier and harder puzzles are. */
export const STEP = 250
export const fits = (p: Puzzle, c: PuzzleChoice, inCollection?: ReadonlySet<string>) =>
  (!c.theme || p.themes.includes(c.theme)) && (!c.opening || p.opening === c.opening) && (!c.long || p.moves.length >= 6) && (!c.collection || !!inCollection?.has(p.id))

/** Ready-made collections. Each is a choice with a reason to make it. */
export const COLLECTIONS: { id: string; name: string; about: string; choice: PuzzleChoice }[] = [
  { id: 'safe', name: 'Protect your pieces', about: 'Something of yours can be taken. Find the one move that keeps everything.', choice: { theme: 'keepSafe' } },
  { id: 'defend', name: 'Defend with one move', about: 'You are under pressure, and only one move holds.', choice: { theme: 'defensiveMove' } },
  { id: 'save', name: 'Save the game', about: 'You are losing. One move still gets you back to an even game.', choice: { theme: 'equality' } },
  { id: 'free', name: 'Take what is free', about: 'Your opponent has left something unprotected.', choice: { theme: 'hangingPiece' } },
  { id: 'fork', name: 'Two at once', about: 'Forks, where one move attacks two things.', choice: { theme: 'fork' } },
  { id: 'ahead', name: 'Think three moves ahead', about: 'Longer solutions. Work out the whole line before you touch a piece.', choice: { long: true } },
  { id: 'quiet', name: 'Quiet but strong', about: 'The best move is not a check or a capture.', choice: { theme: 'quietMove' } },
  { id: 'mate2', name: 'Checkmate in two', about: 'Find the first move, and see how it ends.', choice: { theme: 'mateIn2' } }
]

/**
 * Whether the move does nothing but keep a piece that would be lost: the opponent could win at least a knight's worth, afterwards
 * they cannot, and the line wins nothing itself. `line` starts with the move.
 */
export function savesPiece(fen: string, line: string[]): boolean {
  // The quick question first. Most puzzles win something, if only with their last move.
  if (Math.abs(lineWins(fen, line, true)) >= 2) return false
  const before = passed(fen)
  if (!before) return false
  const lost = threatOn(before)
  if (!lost || gainOf(before.fen(), lost) < 2) return false
  const g = new Chess(fen)
  const m = g.move(line[0])
  if (m.captured || m.promotion || g.isCheck()) return false
  const next = threatOn(g)
  return (!next || gainOf(g.fen(), next) < 1)
}

/**
 * Whether another move in a puzzle is as good as the solution. When the solution mates, the other move has to mate just as soon.
 * `solution` and `other` are the engine's views after those moves. When a puzzle is about winning and the engine does not see that the
 * solution wins, as in some pawn endgames, it cannot say that another move is as good either.
 */
export function asGood(p: Puzzle, ply: number, solution: Evaluation, other: Evaluation): boolean {
  const end = new Chess(p.fen)
  for (const m of p.moves) end.move(m)
  const mine = p.fen.split(' ')[1] === 'w' ? -1 : 1
  const mates = other.mate !== undefined && other.mate * mine > 0
  if (end.isCheckmate()) return mates && Math.abs(other.mate!) <= (p.moves.length - ply - 1) / 2
  if (mates) return true
  if (!p.themes.some((t) => ['equality', 'keepSafe', 'defensiveMove'].includes(t)) && score(solution) * mine < 150) return false
  return (score(solution) - score(other)) * mine < 50
}
const score = (e: Evaluation) => (e.mate !== undefined ? Math.sign(e.mate) * CHECKMATE : e.cp)

/** What each theme means, for after the puzzle. */
export const MEANING: Record<string, string> = {
  hangingPiece: 'A piece that nothing protects can simply be taken.', fork: 'A fork attacks two things at once, and only one can be saved.', pin: 'A pinned piece cannot move without losing what is behind it.',
  skewer: 'In a skewer the more valuable piece has to move, and the one behind it falls.', discoveredAttack: 'Moving one piece opens the line of another behind it.', discoveredCheck: 'When a piece moves away and uncovers a check, it is free to take something or make a threat.',
  doubleCheck: 'Against a double check the king has to move.', attackingF2F7: 'At the start only the king guards f2 and f7, so attacks often begin there.', enPassant: 'A pawn that moved two squares can be taken as if it had moved one, but only right away.',
  trappedPiece: 'A piece with no safe square can be attacked and won.', capturingDefender: 'Take the piece that protects, and what it protected is free.', deflection: 'Force a piece away from the job it is doing.',
  attraction: 'Lure a piece, often the king, to a worse square.', sacrifice: 'Giving something up is fine when you get back more.', intermezzo: 'Before the expected move, play a stronger threat first.', clearance: 'Move your own piece out of the way to use the line or square.',
  interference: 'Put a piece between two that protect each other.', xRayAttack: 'A piece can attack or protect through another one.', quietMove: 'The strongest move is not always a check or a capture.',
  defensiveMove: 'Before you attack, see what your opponent threatens.', keepSafe: 'Before every move, look for what your opponent could take.', equality: 'Even in a bad position there may be one move that holds.',
  zugzwang: 'Every move makes things worse, and passing is not allowed.', backRankMate: 'A king behind its own pawns has no way off the back rank.', smotheredMate: 'A king shut in by its own pieces can be mated by a knight.',
  promotion: 'A pawn close to the last rank is worth a great deal.', underPromotion: 'Sometimes a knight or a rook is better than a new queen.'
}

/** What happened in a puzzle, in plain sentences: the problem, the first move, and what it leads to. */
export function explain(p: Puzzle): string {
  const start = new Chess(p.fen)
  const came = start.move(p.moves[0]), fen = start.fen(), color = start.turn(), line = p.moves.slice(1)
  const v = { color, playing: false }
  const first = new Chess(fen).move(line[0])
  const out: string[] = []
  const threat = passed(fen), lost = threat && threatOn(threat)
  if ((p.themes.includes('keepSafe') || p.themes.includes('defensiveMove')) && lost && gainOf(threat.fen(), lost) >= 2) out.push(`Your opponent was about to play ${lost.san}, ${takes(threat.fen(), lost, v, 'taking')}.`)
  const ideas = ideasOf(fen, first.san, v, came).slice(0, 2)
  if (ideas.length) out.push(`${first.san} ${list(ideas)}.`)
  const end = new Chess(fen)
  for (const m of line) end.move(m)
  const sans = end.history()
  if (sans.length > 1) out.push(`The line goes ${sans.join(' ')}${end.isCheckmate() ? ', and that is checkmate' : ''}.`)
  // Counted over the whole line, so that a piece given up on the way is included.
  const won = end.isCheckmate() ? 0 : worth(end, color) - worth(new Chess(fen), color)
  if (won >= 1) out.push(`In the end you are ${wonWords(won)} better off than before.`)
  // What the puzzle is mostly about. In one that ends in checkmate, a fork or a loose piece on the way is not the point.
  const about = end.isCheckmate() ? ['smotheredMate', 'backRankMate', 'doubleCheck', 'attraction', 'deflection', 'sacrifice', 'quietMove'] : ['keepSafe', 'equality', 'defensiveMove', ...Object.keys(MEANING).filter((t) => t !== 'sacrifice' && t !== 'quietMove'), 'sacrifice', 'quietMove']
  const theme = about.find((t) => p.themes.includes(t))
  if (theme) out.push(MEANING[theme])
  return out.join(' ')
}
const WORTH: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }
/** Material lead for one side, in pawns. */
const worth = (g: Chess, color: 'w' | 'b') => g.board().flat().reduce((n, x) => (x ? n + (x.color === color ? 1 : -1) * WORTH[x.type] : n), 0)
const wonWords = (n: number) => (n === 1 ? `a ${NAMES.p}` : n === 2 ? 'two pawns' : n === 3 ? 'a piece' : n === 5 ? `a ${NAMES.r}` : n === 9 ? `a ${NAMES.q}` : `${n} points of material`)
