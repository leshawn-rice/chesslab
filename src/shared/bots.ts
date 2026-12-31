import { Chess } from 'chess.js'
import type { Blind, HouseLevel, Style } from './engine'
import type { HumanLevel, Repertoire } from './human'

interface BotBase {
  id: string
  name: string
  blurb: string
  /** One or two characters shown on the bot's badge. */
  badge: string
  /** Approximate rating. Absent when nothing sensible can be said. */
  rating?: number
  /** The player picks a rating in this range before the game. */
  range?: { min: number; max: number; step: number }
  /** Openings this bot likes, by the start of their names in openings.ts. */
  openings?: string[]
}

export type Bot = BotBase &
  (
    | { kind: 'house'; level: HouseLevel }
    | { kind: 'maia' }
    /** An opponent in the gauntlet, see gauntlet.ts. */
    | { kind: 'human'; level: HumanLevel; own: Repertoire }
    | { kind: 'coach' }
    /** Opens as the person does, from their own games, and then plays at a level. */
    | { kind: 'double' }
    | { kind: 'stockfish'; full?: boolean }
    | { kind: 'uci'; command: string; args: string[]; moveTimeMs: number; options: Record<string, string> }
    | { kind: 'llm'; baseUrl: string; model: string; temperature: number }
  )
export type HouseBot = Extract<Bot, { kind: 'house' }> & { rating: number }
export type HumanBot = Extract<Bot, { kind: 'human' }> & { rating: number }
export type CustomBot = Extract<Bot, { kind: 'uci' | 'llm' }>

/** Weaker bots do not know any openings. */
export const BOOK_FROM = 300

/** How strong a double can be. From above Maia's range, Stockfish plays for it. */
export const STRONGEST_DOUBLE = 3000

/** The characters' ratings come from about 74,000 games between them, Maia and Stockfish at set strengths (measure-bots.mjs in scripts).
 * All are within 50 points of what was measured, and the measurements are good to about 30. The report is docs/bot-benchmark.md.
 * They are on Stockfish's scale. Lichess ratings run higher: about the same up to 1000, 100 to 200 more at 1450, and 200 to 400 more from 1750.
 * Measure again after changing a level. */
export const BUILT_IN_BOTS: Bot[] = [
  { id: 'coach', kind: 'coach', name: 'Coach', badge: 'C', range: { min: 400, max: 2200, step: 100 }, blurb: 'Plays at the level you pick and talks about your moves as you go. You can ask questions. Never rated.' },
  { id: 'double', kind: 'double', name: 'Your double', badge: 'Y', range: { min: 400, max: STRONGEST_DOUBLE, step: 100 }, blurb: 'Opens the way you do, mistakes included, and then plays at your level. See your own openings from the other side. Never rated.' },
  { id: 'pip', kind: 'house', name: 'Pip', badge: 'P', rating: 100, blurb: 'Just learned how the pieces move. Pushes pawns and often plays anything.', level: { depth: 2, quiesce: false, noise: 200, blunder: 0.13, misses: { reply: 0.5 }, nodes: 10000, timeMs: 2000, style: 'pawns', taste: 120 } },
  { id: 'greta', kind: 'house', name: 'Greta', badge: 'G', rating: 400, blurb: 'Grabs whatever she can reach and forgets that you get a turn too. Even her openings are about winning a pawn.', openings: ['Scandinavian', 'Scotch Game', "Queen's Gambit Accepted"], level: { depth: 2, quiesce: false, noise: 60, blunder: 0.03, misses: { reply: 0.4 }, nodes: 10000, timeMs: 2000, style: 'grab', taste: 100 } },
  { id: 'tilda', kind: 'house', name: 'Tilda', badge: 'T', rating: 600, blurb: 'Brings her queen out at once and keeps moving it. She overlooks knights and pawns, so use them to chase it while you develop.', openings: ['Wayward Queen', 'Center Game', 'Scandinavian'], level: { depth: 2, quiesce: false, noise: 100, blunder: 0.03, misses: { reply: 0.06, knights: 0.3, pawns: 0.2 }, nodes: 10000, timeMs: 2000, style: 'queen', taste: 100 } },
  { id: 'milo', kind: 'house', name: 'Milo', badge: 'M', rating: 800, blurb: 'Heads straight for your king and loves a check. He is so busy with his own checks that he often misses yours.', openings: ['Italian Game, Knight Attack', "Bishop's Opening", 'French', 'Dutch'], level: { depth: 2, quiesce: false, noise: 70, blunder: 0.01, misses: { reply: 0.03, checks: 0.4 }, nodes: 10000, timeMs: 2000, style: 'attack', taste: 70 } },
  { id: 'rosa', kind: 'house', name: 'Rosa', badge: 'R', rating: 1000, blurb: 'Gives up pawns in the opening to get her pieces out fast. Take them and stay calm: she misses bishops, rooks and queens that strike from far away.', openings: ["King's Gambit", 'Danish Gambit', 'Evans Gambit', 'Latvian Gambit', 'Albin Countergambit'], level: { depth: 2, quiesce: true, noise: 80, blunder: 0.01, misses: { reply: 0.12, lines: 0.45 }, nodes: 20000, timeMs: 2000, style: 'develop', taste: 60 } },
  { id: 'hugo', kind: 'house', name: 'Hugo', badge: 'H', rating: 1250, blurb: 'Loves his knights and hops them toward your king. Look out for forks, and use your bishops: he often loses sight of the long lines.', openings: ['Four Knights', 'Petrov', 'Budapest Gambit'], level: { depth: 2, quiesce: true, noise: 65, blunder: 0, misses: { reply: 0.04, lines: 0.2 }, nodes: 20000, timeMs: 2000, style: 'knights', taste: 60 } },
  { id: 'felix', kind: 'house', name: 'Felix', badge: 'F', rating: 1400, blurb: 'Locks the pawns together and waits behind them. Open the position with a pawn break, because that is what he tends to miss.', openings: ['Stonewall', 'French Defense, Advance', 'Caro-Kann, Advance'], level: { depth: 3, quiesce: true, noise: 55, blunder: 0, misses: { reply: 0.02, pawns: 0.25 }, nodes: 80000, timeMs: 3000, style: 'closed', taste: 60 } },
  { id: 'nadia', kind: 'house', name: 'Nadia', badge: 'N', rating: 1500, blurb: 'Swaps pieces whenever the trade is fair, and rarely gives anything away for free. When she slips, she has missed a piece going backward.', openings: ['Caro-Kann', 'London', 'French Defense, Exchange'], level: { depth: 3, quiesce: true, noise: 25, blunder: 0, misses: { reply: 0.01, back: 0.1 }, nodes: 80000, timeMs: 3000, style: 'trade', taste: 60 } },
  { id: 'iris', kind: 'house', name: 'Iris', badge: 'I', rating: 1700, blurb: 'Loves her bishops, gives them long diagonals and hates to trade them. Block their way with pawns, swap them off, or bother her with a knight.', openings: ['Italian Game, Two Knights', "Bishop's Opening", "King's Indian Defense", "Queen's Indian"], level: { depth: 4, quiesce: true, noise: 20, blunder: 0, misses: { knights: 0.05 }, nodes: 200000, timeMs: 4000, style: 'bishops', taste: 50 } },
  { id: 'dana', kind: 'house', name: 'Dana', badge: 'D', rating: 1850, blurb: 'Wants an open file for every rook and a rook on your second rank. Keep the files closed, or meet her rooks there first.', openings: ['Scotch Game', 'Sicilian Defense, Open', "Queen's Gambit Declined, Exchange"], level: { depth: 4, quiesce: true, noise: 25, blunder: 0, misses: { back: 0.03 }, nodes: 80000, timeMs: 4000, strong: true, style: 'files', taste: 45 } },
  { id: 'otto', kind: 'house', name: 'Otto', badge: 'O', rating: 1900, blurb: 'Tucks his king away, keeps his pieces protected and looks far ahead. You need a plan to beat him, because he rarely falls for tricks.', openings: ["Queen's Gambit Declined", 'Sicilian Defense, Classical'], level: { depth: 5, quiesce: true, noise: 40, blunder: 0, nodes: 150000, timeMs: 5000, strong: true, style: 'defend', taste: 30 } },
  { id: 'vera', kind: 'house', name: 'Vera', badge: 'V', rating: 2000, blurb: 'Takes away your good squares one by one until you run out of moves. Trade pieces to get some room.', openings: ['Ruy Lopez', 'Slav'], level: { depth: 5, quiesce: true, noise: 25, blunder: 0, nodes: 150000, timeMs: 5000, strong: true, style: 'squeeze', taste: 25 } },
  { id: 'soren', kind: 'house', name: 'Soren', badge: 'S', rating: 2150, blurb: 'Puts every piece on its best square and punishes slow moves. The strongest of the characters.', openings: ['Catalan', "King's Indian Defense", 'Sicilian Defense, Open'], level: { depth: 6, quiesce: true, noise: 28, blunder: 0, nodes: 300000, timeMs: 8000, strong: true, style: 'active', taste: 20 } },
  { id: 'maia', kind: 'maia', name: 'Maia', badge: 'Ma', range: { min: 1200, max: 1600, step: 100 }, blurb: 'A neural network trained on human games. Makes the moves, and the mistakes, people make at the rating you pick.' },
  { id: 'stockfish', kind: 'stockfish', name: 'Stockfish', badge: 'SF', range: { min: 1320, max: 3000, step: 20 }, blurb: 'One of the strongest chess engines, held back to the rating you pick.' },
  { id: 'stockfish-full', kind: 'stockfish', full: true, name: 'Stockfish Unleashed', badge: 'SF', rating: 3300, blurb: 'Stockfish at full strength. No person can beat it, but you can see how long you last.' }
]
/** The bots whose games can be shared with ChessLab's developers. The server takes games against these and no others. */
export const SHARED_BOTS: readonly string[] = BUILT_IN_BOTS.filter((b) => b.kind === 'house' || b.kind === 'maia' || b.kind === 'stockfish').map((b) => b.id)

/** The characters, from the weakest to the strongest. */
export const HOUSE_BOTS: HouseBot[] = BUILT_IN_BOTS.filter((b): b is HouseBot => b.kind === 'house').sort((a, b) => a.rating - b.rating)

/** The piece and the color of each portrait. */
export const PORTRAITS: Record<string, { piece: string; hue: string }> = {
  pip: { piece: 'wP', hue: 'green' }, greta: { piece: 'wN', hue: 'orange' }, tilda: { piece: 'bQ', hue: 'pink' }, milo: { piece: 'wB', hue: 'blue' },
  rosa: { piece: 'bP', hue: 'red' }, hugo: { piece: 'bN', hue: 'green' }, felix: { piece: 'wP', hue: 'blue' }, nadia: { piece: 'wR', hue: 'pink' },
  iris: { piece: 'bK', hue: 'orange' }, dana: { piece: 'wR', hue: 'green' }, otto: { piece: 'wQ', hue: 'gold' }, vera: { piece: 'bR', hue: 'blue' }, soren: { piece: 'bB', hue: 'gold' },
  maia: { piece: 'wK', hue: 'red' }
}

/** A bot near a rating: Maia where it can play at that level, one of the characters below and above that, and Stockfish for the strongest. */
export function botNear(bots: Bot[], rating: number): { bot: Bot; rating: number | null } {
  const maia = bots.find((b) => b.id === 'maia')
  if (maia?.range && rating >= maia.range.min && rating <= maia.range.max) return { bot: maia, rating: Math.round(rating / 100) * 100 }
  const stockfish = bots.find((b) => b.id === 'stockfish')
  if (stockfish?.range && rating > 2200) return { bot: stockfish, rating: Math.min(stockfish.range.max, Math.round(rating / 20) * 20) }
  const bot = bots.filter((b) => b.kind === 'house').sort((a, b) => Math.abs(a.rating! - rating) - Math.abs(b.rating! - rating))[0]
  return { bot, rating: bot.rating ?? null }
}

/** A level with a style that was asked for, or with none. */
const styled = ({ style: _own, taste: _much, ...level }: HouseLevel, style?: Style): HouseLevel => ({ ...level, ...(style ? { style, taste: 70 } : {}) })

const MAIA = BUILT_IN_BOTS.find((b) => b.kind === 'maia')!.range!

/** Who chooses the coach's moves at a level. Language models play too badly to do it themselves. */
export function coachOpponent(rating: number, style?: Style): { bot: Bot; rating: number } {
  const base = { id: 'coach', name: 'Coach', badge: 'C', blurb: '' }
  if (!style && rating > MAIA.max) return { bot: { ...base, kind: 'stockfish' }, rating }
  if (!style && rating >= MAIA.min) return { bot: { ...base, kind: 'maia' }, rating }
  // Between two house bots, without either one's habits. A style that was asked for works only here.
  const ladder = BUILT_IN_BOTS.flatMap((b) => (b.kind === 'house' ? [{ at: b.rating!, level: b.level }] : []))
  const i = Math.max(0, ladder.findLastIndex((b) => b.at <= rating))
  const low = ladder[i]
  const high = ladder[i + 1] ?? low
  const t = high === low ? 0 : Math.max(0, (rating - low.at) / (high.at - low.at))
  const mix = (a: number, b: number) => a + (b - a) * t
  // The strongest bots search in another way, so nothing in between is possible: take the nearer one.
  if (low.level.strong !== high.level.strong) return { bot: { ...base, kind: 'house', level: styled((t < 0.5 ? low : high).level, style) }, rating }
  // Both bots' blind spots, each as often as its bot counts here.
  const misses: Partial<Record<Blind, number>> = {}
  for (const [bot, part] of [[low, 1 - t], [high, t]] as const) for (const [what, chance] of Object.entries(bot.level.misses ?? {}) as [Blind, number][]) if (part) misses[what] = (misses[what] ?? 0) + part * chance
  // Search depth and its limits cannot be mixed, so they come from the nearer bot.
  const { depth, quiesce, nodes, timeMs, strong } = (t < 0.5 ? low : high).level
  return { bot: { ...base, kind: 'house', level: styled({ depth, quiesce, ...(nodes ? { nodes } : {}), timeMs, ...(strong ? { strong } : {}), misses, noise: mix(low.level.noise, high.level.noise), blunder: mix(low.level.blunder, high.level.blunder) }, style) }, rating }
}

export const botRating = (bot: Bot, chosen?: number) => (bot.range ? chosen ?? bot.range.min : bot.rating)

/** Stands in for a server address: the llama.cpp that ChessLab runs itself. */
export const LLAMA_CPP = 'llama.cpp'
/** Whether a model runs on this computer, so that nothing typed leaves it. */
export const isLocal = (url: string): boolean => { if (url === LLAMA_CPP) return true; try { return ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname) } catch { return false } }

/** Whether the coach has a language model it may use. */
export const canUseModel = (s: { coachUrl?: string; coachModel?: string; offline?: string }): boolean => !!s.coachUrl && !!s.coachModel && (s.offline !== 'on' || isLocal(s.coachUrl))

const LEGALITY_TRIES = 3

/** Finds the first legal move a language model mentions, in SAN or UCI, preferring its last line. */
export function parseMove(reply: string, legal: Array<{ san: string; uci: string }>): string | null {
  const text = reply.replace(/<think>[\s\S]*?(<\/think>|$)/g, '')
  // Also reads "exd8Q" and "e2-e4", and castling with zeros.
  const bare = (s: string) => s.replace(/0-0-0/g, 'O-O-O').replace(/0-0/g, 'O-O').replace(/[+#!?.,;:=/"'`*()[\]{}]/g, '').replace(/^\d+(?=[a-hKQRBNO])/, '').replace(/^([KQRBN]?)([a-h][1-8])[-x]([a-h][1-8][qrbnQRBN]?)$/, '$2$3')
  const bySan = new Map(legal.map((m) => [bare(m.san), m.uci]))
  const byUci = new Map(legal.map((m) => [m.uci, m.uci]))
  const lines = text.trim().split(/\n+/).reverse()
  for (const line of lines)
    for (const word of line.split(/\s+/).map(bare)) {
      const hit = bySan.get(word) ?? byUci.get(word.toLowerCase())
      if (hit) return hit
    }
  return null
}

export function movePrompt(fen: string, history: string[], legal: Array<{ san: string }>, rejected?: string): Array<{ role: 'system' | 'user'; content: string }> {
  return [
    { role: 'system', content: 'You are playing a game of chess. Think about checks, captures and threats, then choose one move. Answer with only that move, copied exactly from the list of legal moves.' },
    {
      role: 'user',
      content: [
        `You are ${fen.split(' ')[1] === 'w' ? 'White' : 'Black'}.`,
        `Moves so far: ${history.join(' ') || 'none'}`,
        `Position (FEN): ${fen}`,
        `Legal moves: ${legal.map((m) => m.san).join(', ')}`,
        rejected ? `Your last answer, "${rejected.slice(0, 80)}", is not in the list. Choose a move from the list.` : '',
        'Your move:'
      ].filter(Boolean).join('\n')
    }
  ]
}
export { LEGALITY_TRIES }

export const NAMES: Record<string, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' }
const side = (c: string) => (c === 'w' ? 'White' : 'Black')

/** A move in words, with the facts a model tends to get wrong. */
export function inWords(fen: string, san: string): string {
  const g = new Chess(fen)
  const m = g.move(san)
  const facts = [`${side(m.color)} ${NAMES[m.piece]} from ${m.from} to ${m.to}`]
  if (m.captured) facts.push(`it captures a ${NAMES[m.captured]}`)
  if (m.promotion) facts.push(`it becomes a ${NAMES[m.promotion]}`)
  if (g.isCheckmate()) facts.push('it is checkmate')
  else if (g.isCheck()) facts.push('it gives check')
  const takers = g.moves({ verbose: true }).filter((x) => x.to === m.to && x.captured)
  if (takers.length) facts.push(`it can then be captured by the ${takers.map((x) => `${NAMES[x.piece]} on ${x.from}`).join(', ')}`)
  return `${m.san} (${facts.join('; ')})`
}

export function coachPrompt(q: { fen: string; played: string; best: string; evalBefore: string; evalAfter: string; reply?: string }): Array<{ role: 'system' | 'user'; content: string }> {
  const g = new Chess(q.fen)
  const pieces = g.board().flat().filter((p) => p !== null).map((p) => `${side(p.color)} ${NAMES[p.type]} ${p.square}`).join(', ')
  const next = new Chess(q.fen)
  next.move(q.played)
  return [
    { role: 'system', content: 'You are a friendly chess coach for an improving player. A strong engine has already analyzed the position; trust its verdict and the facts given, and do not invent other moves or lines. Explain in at most four short sentences, in plain American English, what the played move missed and what the better move does. Do not mention scores.' },
    {
      role: 'user',
      content: [
        `${side(g.turn())} is to move. Position (FEN): ${q.fen}`,
        `Pieces: ${pieces}`,
        `Played: ${inWords(q.fen, q.played)}. Score after it: ${q.evalAfter}`,
        q.reply ? `The strongest answer to it: ${inWords(next.fen(), q.reply)}` : '',
        q.best ? `Better: ${inWords(q.fen, q.best)}. Score before the move: ${q.evalBefore}` : '',
        "Scores are in pawns; plus is good for White, minus is good for Black."
      ].filter(Boolean).join('\n')
    }
  ]
}
