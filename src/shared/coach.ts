import { Chess, type Color, type PieceSymbol } from 'chess.js'
import { inWords, NAMES } from './bots'
import { openingName } from './openings'
import { CHECKMATE, reviewGame, type Evaluation, type Verdict } from './review'

/** A position the coach looks at: the moves up to and including the one it talks about. */
export interface CoachView {
  /** A game under review. Its saved analysis is used, so that the coach and the review agree. */
  game?: string
  startFen: string
  moves: string[]
  /** The player's side, or null for a game between two other people. */
  color: Color | null
  /** The coach is the opponent in this game. */
  playing: boolean
  /** The opening the player asked to practice. */
  opening?: string
}
export interface CoachQuestionAsked extends CoachView { question: string; earlier: Array<{ question: string; answer: string }> }
/** What the coach knows about the last move of a view. */
export interface Moment { fenBefore: string; fenAfter: string; san: string; color: Color; verdict: Verdict; bestSan: string | null; reply: string | null; over: boolean; opening: string | null; ideas: string[]; replyTakes: string | null; mateFor: Color | null; /** From the opening being practiced: a note on this move, or the usual moves it passed up. */ book?: { note?: string; left?: string[] } }

const WORTH: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }
const flip = (c: Color): Color => (c === 'w' ? 'b' : 'w')
const sideName = (c: Color) => (c === 'w' ? 'White' : 'Black')

/** What a move plainly does, worked out from the rules, so that nothing has to be guessed. */
export function ideasOf(fen: string, san: string): string[] {
  const g = new Chess(fen)
  const m = g.move(san)
  if (g.isCheckmate()) return ['is checkmate']
  const out: string[] = []
  if (m.isKingsideCastle() || m.isQueensideCastle()) out.push('gets the king to safety')
  if (m.captured) out.push(`takes the ${NAMES[m.captured]} on ${m.to}`)
  if (m.promotion) out.push(`makes a new ${NAMES[m.promotion]}`)
  if (g.isCheck()) out.push('gives check')
  const foe = flip(m.color)
  const targets = g.board().flat().filter((p) => p && p.color === foe && p.type !== 'k' && g.attackers(p.square, m.color).includes(m.to)
    && (WORTH[p.type] > WORTH[m.promotion ?? m.piece] || !g.attackers(p.square, foe).length))
  if (targets.length) out.push(`attacks the ${targets.map((p) => `${NAMES[p!.type]} on ${p!.square}`).join(' and the ')}`)
  if ((m.piece === 'n' || m.piece === 'b') && m.from[1] === (m.color === 'w' ? '1' : '8') && m.to[1] !== m.from[1]) out.push(`brings a ${NAMES[m.piece]} into the game`)
  if (m.piece === 'p' && ['d4', 'e4', 'd5', 'e5'].includes(m.to)) out.push('takes space in the center')
  return out
}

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
    ideas: ideasOf(fenBefore, r.san), replyTakes: reply?.captured ? `${NAMES[reply.captured]} on ${reply.to}` : null,
    mateFor: after.mate ? (after.mate > 0 ? 'w' : 'b') : null
  }
}

const list = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`)
const opener: Record<Verdict, string[]> = {
  best: ['is the move I would pick too', 'is the best move here', 'is exactly right'],
  good: ['is a good move', 'is a sound move', 'works well'],
  inaccuracy: ['is playable, but not the best', 'lets a little slip'],
  mistake: ['is a mistake', 'gives something away'],
  blunder: ['is a serious mistake', 'is a blunder']
}

/** A short comment from the facts alone. It is shown at once, and stays when there is no language model. */
export function plainComment(m: Moment, view: CoachView): string {
  const mine = view.color === m.color
  if (m.ideas[0] === 'is checkmate') return mine ? `${m.san} is checkmate. Well done!` : `${m.san} is checkmate.`
  const lines: string[] = []
  const pick = opener[m.verdict][view.moves.length % opener[m.verdict].length]
  const good = m.verdict === 'best' || m.verdict === 'good'
  lines.push(`${m.san} ${pick}${good && m.ideas.length ? `. It ${list(m.ideas.slice(0, 2))}` : ''}.`)
  if (good && m.book?.note) lines.push(m.book.note)
  if (m.opening) lines.push(`This is the ${m.opening.replace(/^The /, '')}.`)
  if (!good) {
    if (m.mateFor && m.mateFor !== m.color) lines.push(`It lets ${view.color === null || !mine ? sideName(m.mateFor) : 'your opponent'} force checkmate.`)
    else if (m.reply && m.replyTakes) lines.push(`It allows ${m.reply}, taking the ${m.replyTakes}.`)
    if (m.bestSan) {
      const why = ideasOf(m.fenBefore, m.bestSan)
      lines.push(`${m.bestSan} was better${why.length ? `, because it ${list(why.slice(0, 2))}` : ''}.`)
    }
  }
  return lines.join(' ')
}

/** Said before the comment when the player leaves the opening they asked for. */
export const leftOpening = (m: Moment, v: CoachView): string => (m.book?.left && v.opening && m.color === v.color ? `That leaves the ${v.opening}, where ${m.book.left.join(' or ')} is usual here. Let's play on. ` : '')

/** An engine score in words. */
export function standing(e: Evaluation): string {
  if (Math.abs(e.cp) === CHECKMATE) return `${e.cp > 0 ? 'White' : 'Black'} has won by checkmate`
  if (e.mate !== undefined) return `${e.mate > 0 ? 'White' : 'Black'} can force checkmate`
  const lead = Math.abs(e.cp)
  const who = e.cp > 0 ? 'White' : 'Black'
  return lead < 60 ? 'the position is about equal' : lead < 180 ? `${who} is a little better` : lead < 450 ? `${who} is clearly better` : `${who} is winning`
}

type Message = { role: 'system' | 'user'; content: string }
const VOICE = 'You are a warm, direct chess coach. Use plain American English, no lists, no Markdown and no numbers for scores. A strong engine has analyzed the position. Trust the facts given, and never invent moves, captures, threats or lines.'
const roles = (v: CoachView, mover: Color) => v.color === null ? `The move was made by ${sideName(mover)}.`
  : `The player you coach has the ${sideName(v.color)} pieces. ${v.playing ? 'You are their opponent in this friendly game, and you teach as you play.' : ''} ${mover === v.color ? 'They made this move; call them "you".' : v.playing ? 'You made this move.' : 'Their opponent made this move.'}`

export function commentPrompt(m: Moment, v: CoachView, after: Evaluation): Message[] {
  const good = m.verdict === 'best' || m.verdict === 'good'
  return [
    { role: 'system', content: `${VOICE} Comment on one move in one or two short sentences. ${good ? 'Say what the move does, using only what is listed under "What it does" and "Why the opening plays it". If nothing is listed, just say it is fine.' : 'Say what the move missed and why the better move helps.'} Do not say what to play next.` },
    { role: 'user', content: [
      roles(v, m.color),
      `Move played: ${inWords(m.fenBefore, m.san)}. Verdict: ${m.verdict === 'best' ? 'the best move' : m.verdict === 'good' ? 'a good move' : `${m.verdict === 'inaccuracy' ? 'an' : 'a'} ${m.verdict}`}.`,
      m.ideas.length ? `What it does: it ${list(m.ideas)}.` : '',
      m.book?.note ? `Why the opening plays it: ${m.book.note}` : '',
      m.opening ? `The opening is now the ${m.opening}.` : '',
      !good && m.bestSan ? `Better was: ${inWords(m.fenBefore, m.bestSan)}.` : '',
      !good && m.reply ? `Strongest answer to the move played: ${inWords(m.fenAfter, m.reply)}.` : '',
      `Now ${standing(after)}.`
    ].filter(Boolean).join('\n') }
  ]
}

export function questionPrompt(q: CoachQuestionAsked, now: Evaluation): Message[] {
  const g = new Chess(q.startFen)
  for (const m of q.moves) g.move(m)
  const pieces = g.board().flat().filter((p) => p !== null).map((p) => `${sideName(p.color)} ${NAMES[p.type]} ${p.square}`).join(', ')
  const best = now.best && !g.isGameOver() ? new Chess(g.fen()).move(now.best).san : null
  return [
    { role: 'system', content: `${VOICE} Answer the player's question in at most four short sentences. If they ask what to play, explain the idea first, and name a move only if they ask for one.` },
    { role: 'user', content: [
      q.color ? `The player has the ${sideName(q.color)} pieces.${q.playing ? ' You are their opponent in this friendly game, and you teach as you play.' : ''}` : 'The player is studying a game between two other people.',
      `Moves so far: ${g.history().slice(-60).join(' ') || 'none'}`,
      `Pieces: ${pieces}`,
      g.isGameOver() ? 'The game is over.' : `${sideName(g.turn())} is to move, and ${standing(now)}.`,
      best ? `The engine's best move now: ${inWords(g.fen(), best)}. It ${list(ideasOf(g.fen(), best)) || 'improves the position'}.` : '',
      ...q.earlier.map((e) => `Earlier question: ${e.question}\nYour answer: ${e.answer}`),
      `Question: ${q.question}`
    ].filter(Boolean).join('\n') }
  ]
}

const MOVE = /\b(?:O-O(?:-O)?|[KQRBN][a-h]?[1-8]?x?[a-h][1-8]|[a-h]x[a-h][1-8])/g
/** Whether a comment names only moves the coach was told about. */
export function staysOnFacts(text: string, m: Moment): boolean {
  const known = [m.san, m.bestSan, m.reply].map((s) => s?.replace(/[+#]|=.*/g, ''))
  return (text.match(MOVE) ?? []).every((s) => known.includes(s))
}
export const tidy = (reply: string) => reply.replace(/<think>[\s\S]*?(<\/think>|$)/g, '').replace(/[*_#`]+(?=\S)|(?<=\S)[*_`]+/g, '').trim()

