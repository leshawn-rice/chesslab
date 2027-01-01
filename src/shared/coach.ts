import { Chess, type Color, type Move } from 'chess.js'
import { NAMES } from './bots'
import { capital, ideasOf, knownCapture, knownMove, list, nameFor, other, standing, staysTrue, whyBad, type Capture, type Known } from './facts'
import type { WholeGame } from './game-answers'
import { openingName } from './openings'
import { bookPly } from './opening-names'
import { isWeak, labelOf, reviewGame, type Evaluation, type Label, type Verdict } from './review'

/** A position the coach looks at: the moves up to and including the one it talks about. */
export interface CoachView {
  startFen: string
  moves: string[]
  /** The player's side, or null for a game between two other people. */
  color: Color | null
  /** The coach is the opponent in this game. */
  playing: boolean
  /** In reviews the other side is called White or Black. */
  colors?: boolean
  /** The opening the player asked to practice. */
  opening?: string
  /** Stockfish's view before and after the move, when a review already has it. */
  evals?: [Evaluation, Evaluation]
  /** Any whole number, another one for each game, so that the coach does not open its comments the same way in every game. */
  seed?: number
  /** How the comment opens, once that is settled. */
  lead?: string
}
/** A question from before and its answer. */
export interface Earlier { question: string; answer: string; /** How many moves into the game the move was that the answer is about, when it is about one that was played. */ about?: number; /** It was asked at another position. */ elsewhere?: boolean }
export interface CoachQuestionAsked extends CoachView { question: string; /** How many moves into the game the move in question was, when that is known without the words. */ aim?: number; /** In a live game: how many moves into it the move was that the coach commented on last. */ commented?: number; earlier: Earlier[]; /** The whole game with Stockfish's view of it, as far as known. */ game?: WholeGame & { evals: Evaluation[] | null } }
/** What the coach knows about the last move of a view. */
export interface Moment { fenBefore: string; fenAfter: string; san: string; color: Color; verdict: Verdict; /** The word for it, which the coach uses, too. */ label: Label; bestSan: string | null; reply: string | null; over: boolean; opening: string | null; ideas: string[]; /** The move before this one. */ came: Move | null; was: Evaluation; now: Evaluation; /** From the opening being practiced: a note on this move, or the usual moves it passed up. */ book?: { note?: string; left?: string[] } }

export function momentOf(view: CoachView, before: Evaluation, after: Evaluation): Moment {
  const g = new Chess(view.startFen)
  let came: Move | null = null
  for (const m of view.moves.slice(0, -1)) came = g.move(m)
  const fenBefore = g.fen()
  const uci = view.moves.at(-1)!
  const color = g.turn()
  const [r] = reviewGame(fenBefore, [uci], [before, after])
  g.move(uci)
  const reply = after.best && !g.isGameOver() ? new Chess(g.fen()).move(after.best) : null
  const name = openingName(view.moves)
  return {
    fenBefore, fenAfter: g.fen(), san: r.san, color, verdict: r.verdict, label: labelOf(r.verdict, view.moves.length > 0 && bookPly(view.startFen, view.moves) === view.moves.length && !g.isCheckmate(), r.label === 'missed'), bestSan: r.bestSan, reply: reply?.san ?? null, over: g.isGameOver(),
    // Only worth saying when this move is the one that made it that opening.
    opening: name && name !== openingName(view.moves.slice(0, -1)) ? name : null,
    ideas: ideasOf(fenBefore, r.san, view, came), came, was: before, now: after
  }
}

/** Ways to say that a move was one of the bad kinds, with the same word as the label beside it. */
const slips = (what: string) => [
  `That's ${what}.`, `This one is ${what}.`, `That move was ${what}.`, `I would call that ${what}.`, `This is ${what}.`, `That counts as ${what}.`, `This move is ${what}.`,
  `That turns out to be ${what}.`, `Here's ${what}.`, `That one is ${what}.`, `This was ${what}.`, `That move is ${what}.`, `That was ${what}.`
]
/**
 * How a comment opens. It is known before the model writes anything, and the voice gets these lines ready in spare time, so the coach can speak at once.
 * The next sentence may begin with "It", so each line is about the move. Each has to be true of every move with its label, whoever made it:
 * the best move is Stockfish's own choice, a good one can still cost a little, and a book move only follows an opening that has a name.
 * Lists have an odd length, so that someone who hears about every move and someone who hears only about their own both can hear every line, and none again within that many moves.
 */
export const LEADS: Record<Label | 'mate', string[]> = {
  mate: ["That's checkmate.", 'Checkmate, and the game is over.', "And that's checkmate.", 'That move is checkmate.', 'This is checkmate.'],
  best: [
    "That's the best move.", "That's exactly right.", 'This is the best move here.', "That's the move I would pick too.", 'The best move on the board.', "That's the strongest move here.", 'Exactly the right move.',
    "That's the best choice here.", 'I would play that move too.', "Yes, that's the best move.", "That's the top move here.", 'This one is the best move.', "That's what I would play too.", 'This is the strongest option.',
    "Spot on, that's the best move.", "That's the right move here.", "I can't find a better move than that.", 'The best option here.', "That's the engine's first choice.", 'That move is the best one here.', "That's the best one available."
  ],
  good: [
    "That's a good move.", "That's a solid move.", 'I like that move.', "That's a sensible move.", 'This is a good move.', 'This one is a solid move.', "That's a good choice.",
    'A good, solid move.', "That's a reasonable move.", 'This one is a good move.', 'That move makes sense.', "That's a fine move.", 'A solid choice.', "Yes, that's a good move.",
    "That's a decent move.", 'This is a solid move.', "That's a good option here.", 'A sensible choice.', "That's a good one.", 'That move is fine.', "That's a solid option."
  ],
  book: [
    "That's a book move.", "That's a known opening move.", 'This one is a book move.', 'That follows a known opening.', 'This is a book move.', "That's straight from the book.", 'That move is part of a known opening.',
    "Yes, that's a book move.", 'This move follows a known opening.', 'That move is in the book.', "That's a move from a known opening.", 'A book move.', 'That move comes from the book.'
  ],
  inaccuracy: [
    "That's an inaccuracy.", "That's a small inaccuracy.", 'This one is an inaccuracy.', 'A slight inaccuracy there.', 'That move is an inaccuracy.', 'I would call that an inaccuracy.', 'This is a small inaccuracy.',
    'That was an inaccuracy.', "That's a slight inaccuracy.", 'This is an inaccuracy.', 'A small inaccuracy there.', 'That counts as an inaccuracy.', 'This move is a slight inaccuracy.'
  ],
  mistake: slips('a mistake'),
  missed: slips('a missed win'),
  blunder: slips('a blunder')
}
const CHEERS = ['Well done!', 'Nicely done!', 'Congratulations!']
export const STOCK_LINES = [...Object.values(LEADS).flat(), ...CHEERS]
const isMate = (m: Moment) => m.ideas[0] === 'is checkmate'
/** The same view always gets the same line, because a comment is put together in several steps. */
const pick = (of: string[], { seed = 0, moves }: CoachView, ready: (line: string) => boolean = () => true) => {
  const at = (seed + Math.max(0, moves.length - 1)) % of.length
  return [...of.slice(at), ...of.slice(0, at)].find(ready) ?? of[at]
}
/** `ready` tells which lines the voice can say at once. While some are still missing, one of those comes first. */
export const leadOf = (m: Moment, view: CoachView, ready?: (line: string) => boolean): string => view.lead ?? pick(LEADS[isMate(m) ? 'mate' : m.label], view, ready)

/** Models like to repeat the line they were asked to continue from. Works on a half-written answer too. */
export const afterLead = (text: string, lead: string) => (text.startsWith(lead) ? text.slice(lead.length).trimStart() : lead.startsWith(text) ? '' : text)

/** What ChessLab itself says at the end of a comment: who stands better, when a move changed that or was not good. */
export function closing(m: Moment, v: CoachView): string {
  if (m.over) return ''
  const good = !isWeak(m.label)
  const mover = nameFor(m.color, v), now = standing(m.now, v), sign = m.color === 'w' ? 1 : -1
  const before = (m.was.mate !== undefined ? Math.sign(m.was.mate) * 2000 : m.was.cp) * sign
  const out: string[] = []
  // A queen can go and still change little. Without this, the mild verdict looks wrong.
  if (m.verdict === 'inaccuracy' && before <= -180) out.push(`${capital(mover.is)} ${mover.is === 'you' ? 'were' : 'was'} already in trouble before this.`)
  if (!good || now !== standing(m.was, v)) out.push(m.label === 'missed' && now === `${mover.is} ${mover.is === 'you' ? 'are' : mover.is === 'I' ? 'am' : 'is'} winning` ? `${capital(mover.is)} ${mover.is === 'you' ? 'are' : mover.is === 'I' ? 'am' : 'is'} still winning, though.` : `Now ${now}.`)
  return out.join(' ')
}

/** The rest of a comment from the facts alone, for when there is no language model. May be empty. */
export function plainRest(m: Moment, view: CoachView): string {
  const mine = view.color === m.color
  if (isMate(m)) return mine ? pick(CHEERS, view) : ''
  const lines: string[] = []
  const good = !isWeak(m.label)
  if (good && m.ideas.length) lines.push(`It ${list(m.ideas.slice(0, 2))}.`)
  if (good && m.book?.note) lines.push(m.book.note)
  if (m.opening) lines.push(`This is the ${m.opening.replace(/^The /, '')}.`)
  if (!good) lines.push(...whyBad(m, view))
  const end = closing(m, view)
  if (end) lines.push(end)
  if (!lines.length && !m.over) lines.push(`${capital(standing(m.now, view))}.`)
  return leftOpening(m, view) + lines.join(' ')
}

/** Said early in the comment when the player leaves the opening they asked for. */
export const leftOpening = (m: Moment, v: CoachView): string => (m.book?.left && v.opening && m.color === v.color ? `That leaves the ${v.opening}, where ${m.book.left.join(' or ')} is usual here. Let's play on. ` : '')

export type Message = { role: 'system' | 'user'; content: string }
export const VOICE = 'You are a warm, direct chess coach. Use plain American English, no lists, no Markdown and no scores. Write moves and squares the way they are given, such as Nf3 and e4.'

/** Everything a comment may say about a move, in plain sentences. */
export function factsOf(m: Moment, v: CoachView): string[] {
  const good = !isWeak(m.label)
  const mover = nameFor(m.color, v)
  const g = new Chess(m.fenBefore), move = g.move(m.san)
  return [
    `${capital(mover.is)} played ${m.san}, moving ${mover.own} ${NAMES[move.piece]} from ${move.from} to ${move.to}.`,
    ...(good && m.ideas.length ? [`The move ${list(m.ideas)}.`] : []),
    ...(good && m.book?.note ? [m.book.note] : []),
    ...(m.opening ? [`This is the ${m.opening.replace(/^The /, '')}.`] : []),
    // Phrased this way, the model does not mix up whose better move it was.
    ...(good ? [] : whyBad(m, v).map((f) => (m.bestSan && f.startsWith(`${m.bestSan} was better`) ? f.replace(`${m.bestSan} was better: it`, `${capital(mover.is)} should have played ${m.bestSan} instead, because it`).replace(`${m.bestSan} was better`, `${capital(mover.is)} should have played ${m.bestSan} instead`) : f))),
  ]
}

/** Whether there is anything for the model to put into words. For a quiet move there is not. */
export const worthWords = (m: Moment) => !m.over && !(!isWeak(m.label) && !m.ideas.length && !m.book?.note && !m.opening)

export const NO_JUDGING = 'Never say who is winning, who stands better or how good a position is, and do not use the word "position": that is added for you.'

export function commentPrompt(m: Moment, v: CoachView): Message[] {
  const good = !isWeak(m.label)
  const mover = nameFor(m.color, v), you = nameFor(v.color ?? 'w', v), them = nameFor(other(v.color ?? 'w'), v)
  return [
    { role: 'system', content: `${VOICE} You are given true facts about one move. Tell the player the most useful ones in your own words, in ${good ? 'one or two short sentences' : 'two or three short sentences'}. Add no other chess information: no other moves, pieces, squares, plans or reasons, and nothing about who could take what beyond the facts. ${NO_JUDGING} Keep straight who does what: ${v.color === null ? 'call the sides White and Black' : `"${you.is}" is the person you talk to, and "${them.is}" is the other side${v.colors ? ', so never say "your opponent"' : ''}`}. ${capital(mover.is)} made this move, so ${v.color === m.color ? 'say "you played" and "you should have"' : `never say that ${v.color === null ? nameFor(other(m.color), v).is : 'you'} played it or should have played something else`}. Your comment already begins with "${leadOf(m, v)}" Continue from there without repeating it or judging the move again.${good ? '' : ` Say what the move allows, then what ${mover.is} should have played instead and why.`}` },
    { role: 'user', content: `Facts:\n${factsOf(m, v).map((f) => `- ${f}`).join('\n')}` }
  ]
}

/** The moves a comment may name: the one played, the better one, and the best answer. */
export function knownOf(m: Moment): { moves: Known[]; captures: Capture[] } {
  const move = new Chess(m.fenBefore).move(m.san)
  const reply = m.reply ? new Chess(m.fenAfter).move(m.reply) : null
  const best = m.bestSan ? new Chess(m.fenBefore).move(m.bestSan) : null
  const all = [{ move, when: 'played' as const }, { move: reply, when: 'next' as const }, ...(best && best.lan !== move.lan ? [{ move: best, when: 'better' as const }] : [])]
  return {
    moves: all.flatMap(({ move: x, when }) => (x ? [knownMove(x, when)] : [])),
    captures: all.flatMap(({ move: x, when }) => (x?.captured ? [knownCapture(x, when)] : []))
  }
}
/** Whether a comment says only what is known about the move. */
export function staysOnFacts(text: string, m: Moment, v: CoachView): boolean {
  const { moves, captures } = knownOf(m)
  return staysTrue(text, [...factsOf(m, v), leadOf(m, v)], v, { verdict: m.label, mover: m.color, moves, captures })
}
const DIGITS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight']
/** Small models sometimes spell squares out: "on e four", "Qxfthree". Glued together they count only after a piece or a capture, because "done" is a word. "a" is one too, so alone it takes a word like "on" in front and the end of a phrase behind. */
const NUMBER = `(${DIGITS.join('|')})\\b`
const SPELLED = [new RegExp(`\\b((?:[KQRBN][a-h1-8]?x?|[a-h]x)[a-h]) ?${NUMBER}`, 'g'), new RegExp(`(?<!['’])\\b([b-h]) ${NUMBER}`, 'g'), new RegExp(`(?<=\\b(?:on|to|from) )(a) ${NUMBER}(?=[.,;!?]|$)`, 'g')]
export const squaresInDigits = (text: string) => SPELLED.reduce((t, r) => t.replace(r, (_, at: string, n: string) => at + (DIGITS.indexOf(n) + 1)), text)
export const tidy = (reply: string) => squaresInDigits(reply.replace(/<think>[\s\S]*?(<\/think>|$)/g, '').replace(/[*_#`]+(?=\S)|(?<=\S)[*_`]+/g, '').trim())

