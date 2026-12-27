import type { HouseLevel } from './engine'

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
    | { kind: 'stockfish'; full?: boolean }
    | { kind: 'uci'; command: string; args: string[]; moveTimeMs: number; options: Record<string, string> }
    | { kind: 'llm'; baseUrl: string; model: string; temperature: number }
  )
export type CustomBot = Extract<Bot, { kind: 'uci' | 'llm' }>

export const BUILT_IN_BOTS: Bot[] = [
  { id: 'pip', kind: 'house', name: 'Pip', badge: 'P', rating: 250, blurb: 'Just learned how the pieces move. Often plays anything.', level: { depth: 1, quiesce: false, noise: 200, blunder: 0.6, timeMs: 300 } },
  { id: 'greta', kind: 'house', name: 'Greta', badge: 'G', rating: 550, blurb: 'Grabs whatever she can reach and forgets you get a turn too.', openings: ['Scandinavian', 'Scotch'], level: { depth: 1, quiesce: false, noise: 60, blunder: 0.2, timeMs: 300 } },
  { id: 'milo', kind: 'house', name: 'Milo', badge: 'M', rating: 850, blurb: 'Sees your next move, but still leaves pieces hanging now and then.', openings: ['Italian', 'French'], level: { depth: 2, quiesce: false, noise: 70, blunder: 0.09, timeMs: 500 } },
  { id: 'nadia', kind: 'house', name: 'Nadia', badge: 'N', rating: 1150, blurb: 'Careful with trades and rarely gives anything away for free.', openings: ['Caro-Kann', 'London'], level: { depth: 3, quiesce: true, noise: 40, blunder: 0.03, timeMs: 800 } },
  { id: 'otto', kind: 'house', name: 'Otto', badge: 'O', rating: 1450, blurb: 'Looks as far ahead as he can. Beat him with a plan, not a trick.', openings: ["Queen's Gambit", 'Sicilian'], level: { depth: 6, quiesce: true, noise: 10, blunder: 0, timeMs: 1500 } },
  { id: 'maia', kind: 'maia', name: 'Maia', badge: 'Ma', range: { min: 1000, max: 2000, step: 100 }, blurb: 'A neural network trained on human games. Makes the moves, and the mistakes, people make at the rating you pick.' },
  { id: 'stockfish', kind: 'stockfish', name: 'Stockfish', badge: 'SF', range: { min: 1320, max: 3000, step: 20 }, blurb: 'The classic engine, held back to the rating you pick.' },
  { id: 'stockfish-full', kind: 'stockfish', full: true, name: 'Stockfish Unleashed', badge: 'SF', rating: 3300, blurb: 'No limits. Nobody beats it, but you can see how long you last.' }
]

export const botRating = (bot: Bot, chosen?: number) => (bot.range ? chosen ?? bot.range.min : bot.rating)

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
