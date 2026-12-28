import { Chess } from 'chess.js'
import type { HouseLevel, Style } from './engine'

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
  /** Openings this bot likes, by name prefix. */
  openings?: string[]
}

export type Bot = BotBase &
  (
    | { kind: 'house'; level: HouseLevel }
    | { kind: 'maia' }
    | { kind: 'coach' }
    | { kind: 'stockfish'; full?: boolean }
    | { kind: 'uci'; command: string; args: string[]; moveTimeMs: number; options: Record<string, string> }
    | { kind: 'llm'; baseUrl: string; model: string; temperature: number }
  )
export type CustomBot = Extract<Bot, { kind: 'uci' | 'llm' }>

export const BUILT_IN_BOTS: Bot[] = [
  { id: 'coach', kind: 'coach', name: 'Coach', badge: 'C', range: { min: 400, max: 2200, step: 100 }, blurb: 'Plays at the level you pick and talks about your moves as you go. You can ask questions. Never rated.' },
  { id: 'pip', kind: 'house', name: 'Pip', badge: 'P', rating: 250, blurb: 'Just learned how the pieces move. Pushes pawns and often plays anything.', level: { depth: 1, quiesce: false, noise: 200, blunder: 0.66, timeMs: 300, style: 'pawns', taste: 120 } },
  { id: 'greta', kind: 'house', name: 'Greta', badge: 'G', rating: 550, blurb: 'Grabs whatever she can reach and forgets that you get a turn too.', openings: ['Scandinavian', 'Scotch'], level: { depth: 1, quiesce: false, noise: 60, blunder: 0.2, timeMs: 300, style: 'grab', taste: 100 } },
  { id: 'milo', kind: 'house', name: 'Milo', badge: 'M', rating: 850, blurb: 'Heads straight for your king and loves a check. Leaves pieces hanging on the way.', openings: ['Italian', 'French'], level: { depth: 2, quiesce: false, noise: 70, blunder: 0.09, timeMs: 500, style: 'attack', taste: 70 } },
  { id: 'nadia', kind: 'house', name: 'Nadia', badge: 'N', rating: 1150, blurb: 'Swaps pieces whenever the trade is fair, and rarely gives anything away for free.', openings: ['Caro-Kann', 'London'], level: { depth: 3, quiesce: true, noise: 40, blunder: 0.03, timeMs: 800, style: 'trade', taste: 80 } },
  { id: 'otto', kind: 'house', name: 'Otto', badge: 'O', rating: 1450, blurb: 'Tucks his king away, keeps his pieces protected and looks far ahead. Beat him with a plan, not a trick.', openings: ["Queen's Gambit", 'Sicilian'], level: { depth: 6, quiesce: true, noise: 10, blunder: 0, timeMs: 1500, style: 'defend', taste: 30 } },
  { id: 'maia', kind: 'maia', name: 'Maia', badge: 'Ma', range: { min: 1000, max: 2000, step: 100 }, blurb: 'A neural network trained on human games. Makes the moves, and the mistakes, people make at the rating you pick.' },
  { id: 'stockfish', kind: 'stockfish', name: 'Stockfish', badge: 'SF', range: { min: 1320, max: 3000, step: 20 }, blurb: 'The classic engine, held back to the rating you pick.' },
  { id: 'stockfish-full', kind: 'stockfish', full: true, name: 'Stockfish Unleashed', badge: 'SF', rating: 3300, blurb: 'No limits. Nobody beats it, but you can see how long you last.' }
]

/** Who chooses the coach's moves at a level. Language models play too badly to do it themselves. */
export function coachOpponent(rating: number, style?: Style): { bot: Bot; rating: number } {
  const base = { id: 'coach', name: 'Coach', badge: 'C', blurb: '' }
  if (!style && rating > 2000) return { bot: { ...base, kind: 'stockfish' }, rating }
  if (!style && rating >= 1000) return { bot: { ...base, kind: 'maia' }, rating }
  // Between two house bots, with neither one's habits. A style that was asked for works only here.
  const ladder = BUILT_IN_BOTS.flatMap((b) => (b.kind === 'house' ? [{ at: b.rating!, level: b.level }] : []))
  const i = Math.max(0, ladder.findLastIndex((b) => b.at <= rating))
  const low = ladder[i]
  const high = ladder[i + 1] ?? low
  const t = high === low ? 0 : Math.max(0, (rating - low.at) / (high.at - low.at))
  const mix = (a: number, b: number) => a + (b - a) * t
  const { depth, quiesce, timeMs } = low.level
  return { bot: { ...base, kind: 'house', level: { depth, quiesce, timeMs, noise: mix(low.level.noise, high.level.noise), blunder: mix(low.level.blunder, high.level.blunder), ...(style ? { style, taste: 70 } : {}) } }, rating }
}

export const botRating = (bot: Bot, chosen?: number) => (bot.range ? chosen ?? bot.range.min : bot.rating)

/** Stands in for a server address: the llama.cpp that ChessLab runs itself. */
export const LLAMA_CPP = 'llama.cpp'

const LEGALITY_TRIES = 3

/** Finds the first legal move a language model mentions, in SAN or UCI, preferring its last line. */
export function parseMove(reply: string, legal: Array<{ san: string; uci: string }>): string | null {
  const text = reply.replace(/<think>[\s\S]*?(<\/think>|$)/g, '')
  const bare = (s: string) => s.replace(/[+#!?.,;:"'`*()[\]{}]/g, '').replace(/^\d+(?=[a-hKQRBNO])/, '').replace(/0-0-0/g, 'O-O-O').replace(/0-0/g, 'O-O')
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
