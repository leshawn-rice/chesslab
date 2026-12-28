import { Chess, type Color } from 'chess.js'
import { NAMES } from './bots'
import { answerHolds, boardFacts, capital, ideasOf, list, nameFor, other, standing, staysTrue, whyBad } from './facts'
import { openingName } from './openings'
import { reviewGame, type Evaluation, type Verdict } from './review'

/** A position the coach looks at: the moves up to and including the one it talks about. */
export interface CoachView {
  startFen: string
  moves: string[]
  /** The player's side, or null for a game between two other people. */
  color: Color | null
  /** The coach is the opponent in this game. */
  playing: boolean
  /** The opening the player asked to practice. */
  opening?: string
  /** Stockfish's view before and after the move, when a review already has it. */
  evals?: [Evaluation, Evaluation]
}
export interface CoachQuestionAsked extends CoachView { question: string; earlier: Array<{ question: string; answer: string }> }
/** What the coach knows about the last move of a view. */
export interface Moment { fenBefore: string; fenAfter: string; san: string; color: Color; verdict: Verdict; bestSan: string | null; reply: string | null; over: boolean; opening: string | null; ideas: string[]; was: Evaluation; now: Evaluation; /** From the opening being practiced: a note on this move, or the usual moves it passed up. */ book?: { note?: string; left?: string[] } }

export function momentOf(view: CoachView, before: Evaluation, after: Evaluation): Moment {
  const g = new Chess(view.startFen)
  for (const m of view.moves.slice(0, -1)) g.move(m)
  const fenBefore = g.fen()
  const uci = view.moves.at(-1)!
  const color = g.turn()
  const [r] = reviewGame(fenBefore, [uci], [before, after])
  g.move(uci)
  const reply = after.best && !g.isGameOver() ? new Chess(g.fen()).move(after.best) : null
  const name = openingName(view.moves)
  return {
    fenBefore, fenAfter: g.fen(), san: r.san, color, verdict: r.verdict, bestSan: r.bestSan, reply: reply?.san ?? null, over: g.isGameOver(),
    // Only worth saying when this move is the one that made it that opening.
    opening: name && name !== openingName(view.moves.slice(0, -1)) ? name : null,
    ideas: ideasOf(fenBefore, r.san, view), was: before, now: after
  }
}

/** How a comment opens. The verdict is known before the model writes a word, and the voice keeps these lines ready, so the coach can speak at once. */
const LEADS: Record<Verdict | 'mate', string[]> = {
  mate: ["That's checkmate."],
  best: ["That's the best move.", "That's exactly right.", "That's the move I would pick too."],
  good: ["That's a good move.", "That's a solid move.", 'That works well.'],
  // The same word as the label beside it.
  inaccuracy: ["That's an inaccuracy.", "That's a small inaccuracy.", 'This one is an inaccuracy.'],
  mistake: ["That's a mistake.", 'This one is a mistake.', "Unfortunately, that's a mistake."],
  blunder: ["That's a blunder.", 'This one is a blunder.', "Unfortunately, that's a blunder."]
}
export const STOCK_LINES = Object.values(LEADS).flat()
const isMate = (m: Moment) => m.ideas[0] === 'is checkmate'
export function leadOf(m: Moment, view: CoachView): string {
  const of = LEADS[isMate(m) ? 'mate' : m.verdict]
  return of[Math.floor(view.moves.length / 2) % of.length]
}

/** Models like to repeat the line they were asked to continue from. Works on a half-written answer too. */
export const afterLead = (text: string, lead: string) => (text.startsWith(lead) ? text.slice(lead.length).trimStart() : lead.startsWith(text) ? '' : text)

/** The rest of a comment from the facts alone, for when there is no language model. May be empty. */
export function plainRest(m: Moment, view: CoachView): string {
  const mine = view.color === m.color
  if (isMate(m)) return mine ? 'Well done!' : ''
  const lines: string[] = []
  const good = m.verdict === 'best' || m.verdict === 'good'
  if (good && m.ideas.length) lines.push(`It ${list(m.ideas.slice(0, 2))}.`)
  if (good && m.book?.note) lines.push(m.book.note)
  if (m.opening) lines.push(`This is the ${m.opening.replace(/^The /, '')}.`)
  if (!good) lines.push(...whyBad(m, view))
  if (!lines.length) lines.push(`${capital(standing(m.now, view))}.`)
  return leftOpening(m, view) + lines.join(' ')
}

/** Said early in the comment when the player leaves the opening they asked for. */
export const leftOpening = (m: Moment, v: CoachView): string => (m.book?.left && v.opening && m.color === v.color ? `That leaves the ${v.opening}, where ${m.book.left.join(' or ')} is usual here. Let's play on. ` : '')

const sideName = (c: Color) => (c === 'w' ? 'White' : 'Black')
type Message = { role: 'system' | 'user'; content: string }
const VOICE = 'You are a warm, direct chess coach. Use plain American English, no lists, no Markdown and no numbers for scores.'

/** Everything a comment may say about a move, in plain sentences. */
export function factsOf(m: Moment, v: CoachView): string[] {
  const good = m.verdict === 'best' || m.verdict === 'good'
  const mover = nameFor(m.color, v)
  const g = new Chess(m.fenBefore), move = g.move(m.san)
  return [
    `${capital(mover.is)} played ${m.san}, moving ${mover.own} ${NAMES[move.piece]} from ${move.from} to ${move.to}.`,
    ...(good && m.ideas.length ? [`The move ${list(m.ideas)}.`] : []),
    ...(good && m.book?.note ? [m.book.note] : []),
    ...(m.opening ? [`This is the ${m.opening.replace(/^The /, '')}.`] : []),
    // Said this way, the model keeps straight whose better move it was.
    ...(good ? [] : whyBad(m, v).map((f) => (m.bestSan && f.startsWith(`${m.bestSan} was better`) ? f.replace(`${m.bestSan} was better: it`, `${capital(mover.is)} should have played ${m.bestSan} instead, because it`).replace(`${m.bestSan} was better`, `${capital(mover.is)} should have played ${m.bestSan} instead`) : f))),
    `Overall, ${standing(m.now, v)}.`
  ]
}

export function commentPrompt(m: Moment, v: CoachView): Message[] {
  const good = m.verdict === 'best' || m.verdict === 'good'
  const mover = nameFor(m.color, v), you = nameFor(v.color ?? 'w', v), them = nameFor(other(v.color ?? 'w'), v)
  return [
    { role: 'system', content: `${VOICE} You are given true facts about one move. Tell the player the most useful ones in your own words, in ${good ? 'one or two short sentences' : 'two or three short sentences'}. Add no other chess information: no other moves, pieces, squares, plans or reasons, and nothing about who could take what beyond the facts. Keep straight who does what: ${v.color === null ? 'call the sides White and Black' : `"${you.is}" is the person you talk to, and "${them.is}" is the other side`}. ${capital(mover.is)} made this move, so ${v.color === m.color ? 'say "you played" and "you should have"' : `never say that ${v.color === null ? nameFor(other(m.color), v).is : 'you'} played it or should have played something else`}. Your comment already begins with "${leadOf(m, v)}" Continue from there without repeating it or judging the move again.${good ? '' : ` Say what the move allows, then what ${mover.is} should have played instead and why.`}` },
    { role: 'user', content: `Facts:\n${factsOf(m, v).map((f) => `- ${f}`).join('\n')}` }
  ]
}

/** What an answer can rely on: the position now, and the last move. */
export const questionFacts = (q: CoachQuestionAsked, now: Evaluation, last: Moment | null): string[] => {
  const g = new Chess(q.startFen)
  for (const m of q.moves) g.move(m)
  return [...(last ? [...factsOf(last, q).slice(0, -1), `That move was ${last.verdict === 'best' ? 'the best move' : last.verdict === 'inaccuracy' ? 'an inaccuracy' : `a ${last.verdict}${last.verdict === 'good' ? ' move' : ''}`}.`] : []), ...boardFacts(g.fen(), now, q)]
}
export function questionPrompt(q: CoachQuestionAsked, facts: string[]): Message[] {
  const g = new Chess(q.startFen)
  for (const m of q.moves) g.move(m)
  const pieces = (c: Color) => g.board().flat().filter((p) => p && p.color === c).map((p) => `${NAMES[p!.type]} ${p!.square}`).join(', ')
  const mine = q.color ?? 'w'
  return [
    { role: 'system', content: `${VOICE} A strong engine worked out the facts you are given. Trust them, and never invent moves, captures, threats or lines. Answer the player's question in at most four short sentences. If they ask what to play, explain the idea first, and name a move only if they ask for one. If the facts do not answer the question, say what you can from the position, and no more.` },
    { role: 'user', content: [
      q.color ? `The player has the ${sideName(q.color)} pieces; call them "you".${q.playing ? ' You are their opponent in this friendly game, and you teach as you play.' : ` Call ${sideName(other(q.color))} "your opponent".`}` : 'The player is studying a game between two other people. Call the sides White and Black.',
      `Moves so far: ${g.history().slice(-60).join(' ') || 'none'}`,
      `${capital(nameFor(mine, q).has)} pieces: ${pieces(mine)}`,
      `${capital(nameFor(other(mine), q).has)} pieces: ${pieces(other(mine))}`,
      `Facts:\n${facts.map((f) => `- ${f}`).join('\n')}`,
      ...q.earlier.map((e) => `Earlier question: ${e.question}\nYour answer: ${e.answer}`),
      `Question: ${q.question}`
    ].join('\n') }
  ]
}
export function answerIsTrue(text: string, q: CoachQuestionAsked, facts: string[], now: Evaluation): boolean {
  const g = new Chess(q.startFen)
  for (const m of q.moves) g.move(m)
  return answerHolds(text, facts, g.fen(), g.history(), now, q)
}

/** Whether a comment says only what is known about the move. */
export function staysOnFacts(text: string, m: Moment, v: CoachView): boolean {
  const move = new Chess(m.fenBefore).move(m.san)
  const g = new Chess(m.fenAfter)
  const reply = m.reply ? g.move(m.reply) : null
  const best = m.bestSan ? new Chess(m.fenBefore).move(m.bestSan) : null
  const moves = [{ move, when: 'played' as const }, { move: reply, when: 'next' as const }, ...(best && best.lan !== move.lan ? [{ move: best, when: 'better' as const }] : [])]
    .flatMap(({ move: x, when }) => (x ? [{ san: x.san, by: x.color, piece: NAMES[x.piece], took: x.captured, when }] : []))
  return staysTrue(text, [...factsOf(m, v), leadOf(m, v)], v, { verdict: m.verdict, now: m.now, mover: m.color, moves, captures: moves.flatMap((x) => (x.took ? [{ by: x.by, piece: NAMES[x.took], when: x.when }] : [])) })
}
export const tidy = (reply: string) => reply.replace(/<think>[\s\S]*?(<\/think>|$)/g, '').replace(/[*_#`]+(?=\S)|(?<=\S)[*_`]+/g, '').trim()

