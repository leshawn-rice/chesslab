// Answers to the player's questions. ChessLab picks the facts and states the verdict and the score itself.
// The model only rephrases the rest, under the same checks as its comments.
import { Chess, type Color, type Move } from 'chess.js'
import { NAMES } from './bots'
import { factsOf, knownOf, NO_JUDGING, VOICE, type CoachQuestionAsked, type Message, type Moment } from './coach'
import { boardFacts, capital, dangerFacts, knownMove, nameFor, other, owned, sansIn, squaresIn, standing, staysTrue, type Capture, type Known } from './facts'
import { aboutChess, asksName } from './general'
import type { Evaluation } from './review'

type Topic = 'move' | 'danger' | 'next' | 'standing'
const HARSH = /\b(bad|mistake|blunder|inaccura\w*|wrong|terrible|awful|poor|lose|lost)\b/i
const KIND = /\b(good|great|best|strong|brilliant|right|correct)\b/i

/** What a question is about. Nothing means it is not about this game. */
export function topicsOf(question: string): Topic[] {
  const has = (r: RegExp) => r.test(question)
  const out: Topic[] = []
  if (has(/\bwho\b.*\b(winning|ahead|better|losing)\b|\bhow (am i|are we|are they|is (white|black)) doing\b|\bhow do (i|we) stand\b|\b(am i|are you|is (white|black|he|she|it)|are they|are we) (still |now |really )?(winning|losing|lost|ahead|behind|better|worse|equal|even|ok|okay)\b|\b(score|evaluation|advantage|chances)\b|\bcan (i|we|you|they) (still )?(win|save|hold|draw|lose)( (this|it|the game|from here|now|here))?\s*(\?|$)|\b(do|will|did|would) (i|we|you|they) (still )?(win|lose)( (this|it|the game))?\s*(\?|$)|\bis (it|this|the game|my position|the position) (all |already |just )?(over|lost|won|winning|losing|hopeless|a draw|drawn|equal|even|good|bad|ok|okay|fine)\b|\bhow (much|far|many points) (am i|are you|are we|are they|is \w+) (up|down|ahead|behind|winning|losing)|\b(am i|are you) (up|down)\b|\bshould i (resign|give up)\b|\b(how much|count|up|down|ahead|behind)\b.*\bmaterial\b|\bmaterial (count|balance|score)\b|\bmore (pieces|pawns|material|points)\b|\b(in|in big|in serious) trouble\b|\bam i doing\b|\bdoing (ok|okay|well|good|fine|badly)\b|who['’]?s (winning|ahead|better|losing)|\bhow('s| is) (it|my position|the game|this)( going| looking)?/i)) out.push('standing')
  if (!has(/\bwhy did\b/i) && has(/\b(take|takes|capture|safe|danger|hang\w*|threat\w*|attack(ed|ing|s)?|win a|win the|protect\w*|defend\w*|undefended|lose my|trap\w*|free)\b/i)) out.push('danger')
  if (has(/\bwhy\b|\bwhat (just )?happened|\b(bad|mistake|blunder|inaccura\w*|wrong|miss(ed)?|should (i|you|they|he|she|white|black) have|last move|that move|this move|my move|your move|their move)\b|\b(was|is) (that|this|[a-h][1-8])\b|\bwas it\b|what did|\bdid (i|you|they|he|she|white|black|my opponent) (make|play|blunder)|what does (that|this|it)|the point of|explain/i) || /\b(was|is) [KQRBN]x?[a-h1-8]\w*\b/.test(question)) out.push('move')
  if (has(/\bwhat (should|do|can|could|would|shall) (i|we|white|black|you) (do|play|move|try|focus|aim|think|look)|\b(best|next) (move|step|idea)\b|\b(plan|strategy|idea here|focus|goal|aim)\b|what (now|next)|where should|which (move|piece)|(should|shall) (i|we)\b(?! have)|\b(good|strong|better) (move|plan|idea)\b|\b(suggest|recommend)|\bany (ideas|tips|advice|suggestions)\b|\bmy options\b|\bhint\b|\bhelp me\b|how (do|should|can) i (continue|go on|proceed|improve|win|attack)/i) && !has(/should (i|you|they|he|she|white|black) have/i)) out.push('next')
  // "Why can they not take my knight?" is about the knight, and "was that a good move?" about the move, not the next one.
  if (out.includes('danger') && out.includes('move') && !has(/\b(was|did|were|have|move|happened)\b/i)) out.splice(out.indexOf('move'), 1)
  if (out.includes('next') && out.includes('move') && !has(/\b(now|next|plan|should i|can i)\b|\bis the best\b/i)) out.splice(out.indexOf('next'), 1)
  if (out.includes('next') && out.includes('move') && has(/\b(is the best|next)\b/i) && !has(/\b(was|did|that|last)\b/i)) out.splice(out.indexOf('move'), 1)
  return out
}

/** Words of chess, explained here because models get some of them backwards. */
const WORDS: Array<[RegExp, string]> = [
  [/fork|double attack/, 'A fork is one piece attacking two or more things at once. Only one of them can move away, so the other is often lost.'],
  [/skewer/, 'A skewer is an attack along a line on a valuable piece with another piece behind it. When the front piece moves away, the one behind it can be taken.'],
  [/discover/, 'A discovered attack happens when a piece moves out of the way and opens a line for the piece behind it. Both pieces can then make a threat at once.'],
  [/\bpin/, 'A pin is an attack along a line on a piece that shields something more valuable behind it. If the king is behind it, the pinned piece may not leave that line at all.'],
  [/en passant/, 'En passant is a special pawn capture. When a pawn moves two squares and lands beside an enemy pawn, that pawn may take it as if it had moved only one square, but only on the very next move.'],
  [/stalemate/, 'Stalemate is when the player to move has no legal move and is not in check. The game is then a draw.'],
  [/\b(what|whats|mean|means|explain|define|work|works)\b.*checkmate|^\W*checkmate\W*$/, 'Checkmate is when a king is in check and there is no way out of it. That ends the game.'],
  [/castl/, 'Castling moves the king two squares toward a rook, and the rook jumps to its other side. Neither may have moved before, nothing may stand between them, and the king may not be in check, cross an attacked square or land on one. It is usually good to castle early, before the center opens.'],
  [/promot/, 'A pawn that reaches the far end of the board becomes a queen, rook, bishop or knight. A queen is nearly always the best choice.'],
  [/zugzwang/, 'Zugzwang is when any move makes things worse, but you still have to move. It mostly comes up in endgames.'],
  [/tempo/, 'A tempo is one turn. You gain a tempo when your move forces a reply, so that you get something useful done for free.'],
  [/\b(an?|the|does|is|word|explain|define) gambit\b|\bgambits\b|^\W*gambit\W*$/, 'A gambit is an opening that offers material, usually a pawn, for faster development or space.'],
  [/outpost/, 'An outpost is a square that enemy pawns can no longer attack, guarded by a pawn of your own. Knights are very strong there.'],
  [/passed pawn/, 'A passed pawn has no enemy pawns in front of it on its own file or the files beside it, so only pieces can stop it from promoting.'],
  [/open file/, 'An open file is a column with no pawns on it. Rooks work best there.'],
  [/develop/, 'Developing means bringing your knights and bishops out from the back row early, so that they can take part in the game.'],
  [/how (?:do|does|can|should) (?:an? |the |my )?knights? (?:move|go|jump|take|capture|attack|work)/, 'A knight moves two squares in one direction and one to the side, and it jumps over other pieces. It reaches the most squares near the center.'],
  [/how (?:do|does|can|should) (?:an? |the |my )?bishops? (?:move|go|jump|take|capture|attack|work)/, 'A bishop moves any distance diagonally and stays on its own color of square. It likes long diagonals without pawns in the way.'],
  [/how (?:do|does|can|should) (?:an? |the |my )?rooks? (?:move|go|jump|take|capture|attack|work)/, 'A rook moves any distance along rows and columns. It works best on columns without pawns, and later on the row where the enemy pawns started.'],
  [/how (?:do|does|can|should) (?:an? |the |my )?queens? (?:move|go|jump|take|capture|attack|work)/, 'A queen moves any distance in a straight line, along rows, columns and diagonals. Do not bring it out too early, because weaker pieces can chase it around.'],
  [/how (?:do|does|can|should) (?:an? |the |my )?kings? (?:move|go|jump|take|capture|attack|work)/, 'A king moves one square in any direction and may never step into check. Keep it safe behind pawns early on, and bring it out in the endgame.'],
  [/how (?:do|does|can|should) (?:an? |the |my )?pawns? (?:move|go|jump|take|capture|attack|work)/, 'A pawn moves one square forward, or two from where it started, and it takes one square diagonally forward.']
]
export const wordFor = (question: string) => (/^\W*((is|are|was|were) there|was|were|did|do i|have i)\b/i.test(question) || /\b(this|that|here|my|their|now)\b.*\?/i.test(question) && !/how (do|does|can|should)|when/i.test(question) ? undefined : WORDS.find(([r]) => r.test(question.toLowerCase()))?.[1])

/** How many moves into the game the move in question was. In a game with the coach, "that" is the player's own move, because the comments are about those. */
export function askedAbout(q: CoachQuestionAsked): number {
  if (q.aim) return q.aim
  const g = new Chess(q.startFen)
  const played = q.moves.map((m) => g.move(m))
  const plain = (s: string) => s.replace(/[+#?!]/g, '')
  // The g5 in Ng5 is not the pawn move g5.
  const sans = sansIn(q.question)
  const named = [...sans, ...squaresIn(sans.reduce((s, x) => s.replaceAll(x, ' '), q.question))].map(plain)
  for (let i = played.length - 1; i >= 0; i--) if (named.some((n) => plain(played[i].san) === n)) return i + 1
  const latest = (c: Color) => { for (let i = played.length - 1; i >= 0; i--) if (played[i].color === c) return i + 1; return 0 }
  if (/\blast move\b/i.test(q.question) && !/\b(my|your|their|opponent['’]s) last move\b/i.test(q.question)) return played.length
  if (q.color) {
    if (/\b(did|have) you\b/i.test(q.question)) return latest(other(q.color))
    if (/\b(my(?! opponent)|did i|do i|was i|i)\b.*\b(move|play(ed)?|wrong|mistake|blunder|miss(ed)?|have)\b|\b(move|mistake) (of mine|i made)\b/i.test(q.question)) return latest(q.color)
    if (/\b(their|they|opponent|he|she|(?:did|do|have) you|you|your)\b.*\b(move|play(ed)?|wrong|mistake|blunder|miss(ed)?|do)\b/i.test(q.question)) return latest(other(q.color))
    if (q.playing) return latest(q.color)
  }
  return played.length
}

export interface Answer {
  /** Said by ChessLab itself. */
  start: string
  /** What the model may put into words, and what is said when it cannot. Empty when the start says it all. */
  facts: string[]
  /** What can be taken, said by ChessLab itself after the rest. */
  danger: string
  /** Not about this game, such as "what is a fork?". */
  general: boolean
  about: { verdict: Moment['verdict']; mover: Color; moves: Known[]; captures: Capture[]; turn: Color } | null
}

/** Collects what is known that answers the question. `last` is the move in question, and `now` is the position on the board. */
export function answerFor(q: CoachQuestionAsked, now: Evaluation, last: Moment | null): Answer {
  const g = new Chess(q.startFen)
  const played: Move[] = q.moves.map((m) => g.move(m))
  // "How long should I study?" and "why is it called a rook?" have nothing to do with the next move.
  const topics = asksName(q.question) || (aboutChess(q.question) && /^\W*how (long|often)\b/i.test(q.question)) ? [] : topicsOf(q.question)
  const spots = squaresIn(q.question)
  if (!topics.length && !wordFor(q.question) && (spots.length || sansIn(q.question).length)) topics.push('move')
  if (!topics.length) return { start: wordFor(q.question) ?? '', danger: '', facts: [], general: true, about: null }
  const start: string[] = [], facts: string[] = []
  let danger = ''
  const board = boardFacts(g.fen(), now, q, played.at(-1))
  if (topics.includes('move') && last) {
    const mover = nameFor(last.color, q), good = last.verdict === 'best' || last.verdict === 'good'
    const verdict = last.verdict === 'best' ? 'the best move' : last.verdict === 'good' ? 'a good move' : last.verdict === 'inaccuracy' ? 'an inaccuracy' : `a ${last.verdict}`
    const wrong = (good ? HARSH : KIND).test(q.question) || (q.color !== null && last.color !== q.color && /\bmy (last )?(move|[a-h][1-8]|[KQRBN]x?[a-h1-8])/.test(q.question))
    start.push(`${wrong ? `Actually, ${mover.is}` : capital(mover.is)} played ${last.san}, and it was ${verdict}.`)
    // The first fact only says which move it was.
    facts.push(...factsOf(last, q).slice(1))
  }
  if (topics.includes('standing')) start.push(g.isGameOver() ? board.turn : `Right now, ${standing(now, q)}.`)
  if (topics.includes('next')) facts.push(board.turn, ...(board.best ? [board.best] : []))
  if (topics.includes('danger')) {
    // Said by ChessLab alone, because models mix up who can take what.
    const low = q.question.toLowerCase(), kinds = Object.entries(NAMES).filter(([, n]) => new RegExp(`\\b${n}s?\\b`).test(low)).map(([t]) => t)
    const mine = /\bmy\b/.test(low), theirs = /\b(their|your|his|her|opponent['’]s)\b/.test(low), side = q.color && mine !== theirs ? (mine ? q.color : other(q.color)) : null
    // In "can my knight take their queen?" the piece that takes is not the one in danger.
    const aim = /\b(?:take|takes|capture|win)\b(.*)/.exec(low)?.[1]
    const aimed = aim ? kinds.filter((t) => aim.includes(NAMES[t as keyof typeof NAMES])) : [], wanted = aimed.length ? aimed : aim && kinds.length ? [] : kinds
    const narrow = spots.length > 0 || wanted.length > 0
    danger = g.isGameOver() ? board.turn : dangerFacts(g.fen(), q, (p) => (spots.length ? spots.includes(p.square) : wanted.includes(p.type) && (!side || p.color === side)), narrow, played.at(-1))
  }
  const of = last ? knownOf(last) : { moves: [], captures: [] }
  return {
    start: start.join(' '), danger, facts: [...new Set(facts)], general: false,
    about: { verdict: last?.verdict ?? 'good', mover: last?.color ?? other(g.turn()), turn: g.turn(), moves: [...of.moves, ...board.moves, ...played.filter((m) => sansIn(q.question).includes(m.san) || spots.includes(m.san)).map((m) => knownMove(m, 'played'))], captures: [...of.captures, ...board.captures] }
  }
}

export function answerPrompt(q: CoachQuestionAsked, a: Answer): Message[] {
  if (a.general) return [
    { role: 'system', content: `${VOICE} Answer a general question about chess in at most three short sentences. Talk about chess in general and never about the player's own game: name no squares and no moves, say "a knight" or "the king" and never "your knight", and do not say who is winning. If the question is not about chess, say that you can only help with chess.` },
    { role: 'user', content: q.question }
  ]
  const you = nameFor(q.color ?? 'w', q), them = nameFor(other(q.color ?? 'w'), q)
  return [
    { role: 'system', content: `${VOICE} You are given true facts from a chess game. Answer the player's question with the facts that answer it, in your own words, in one to three short sentences. Add no other chess information: no other moves, pieces, squares, plans or reasons. ${NO_JUDGING} Keep straight who does what: ${q.color === null ? 'call the sides White and Black' : `"${you.is}" is the person you talk to, and "${them.is}" is the other side${q.colors ? ', so never say "your opponent"' : ''}`}. If the question assumes something the facts contradict, follow the facts.${a.start ? ` Your answer already begins with "${a.start}" Continue from there without repeating it or judging the move again.` : ''}` },
    { role: 'user', content: `Facts:\n${a.facts.map((f) => `- ${f}`).join('\n')}\n\nQuestion: ${q.question}` }
  ]
}

/** Whether the model's words can be shown. */
export function answerHolds(text: string, q: CoachQuestionAsked, a: Answer): boolean {
  if (a.general) return !/\b(you|your opponent|white|black|they)(?:['’]re| are| is) (?:\w+ )?(winning|losing|ahead|behind|better|worse)\b/i.test(text) && !squaresIn(text).length && !sansIn(text).length && !owned(text, q).length && !/\b(you|your opponent|they|white|black|i) (?:just )?(played|moved|left|lost|missed|took|captured|won)\b/i.test(text)
  return staysTrue(text, [...a.facts, a.start], q, a.about!)
}


export const NO_ANSWER = 'I have no checked answer to that. I can tell you about a move, what is under attack, who stands better, or what to play next.'
/** The answer without a model. Never empty: without any facts, as before the first move, it says so. */
export const plainAnswer = (a: Answer): string => (a.general ? a.start : [a.start, ...a.facts, a.danger].filter(Boolean).join(' ')) || NO_ANSWER

/** Whether there is nothing left for the model to say. */
export const settled = (a: Answer): boolean => (a.general ? !!a.start : !a.facts.length)
/** The model's words with what ChessLab says itself around them. */
export const whole = (a: Answer, text: string): string => [a.start, text, a.danger].filter(Boolean).join(' ')
