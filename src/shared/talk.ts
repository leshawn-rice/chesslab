// What a question to the coach is about when it does not name the moves itself: "why not move my knight forward?", or only "why?" after an
// answer. Simple cases are read here. For the rest a language model picks from the legal moves, and only those count.
// The answer is put together here from Stockfish's look at each of these moves, so the model decides what is compared but not what is said.
import { Chess, type Color, type Move, type PieceSymbol } from 'chess.js'
import { NAMES } from './bots'
import { momentOf, type CoachQuestionAsked, type Message, type Moment } from './coach'
import { read } from './choices'
import { askedAbout, topicsOf } from './answers'
import { capital, ideasOf, list, nameFor, other, passed, sansIn, standing, squaresIn, threatOn, whyBad } from './facts'
import { aboutChess } from './general'
import { called as calledAs, isWeak, winChance, type Evaluation } from './review'

export interface Meant {
  /** Moves that can be played now, which the question is about. */
  moves: string[]
  /** How many moves into the game the move in question was. */
  aim?: number
  /** The question with what came before put into it. */
  question?: string
}
export interface Looks { look: (fen: string) => Promise<Evaluation>; among: (fen: string, moves: string[]) => Promise<string>; several?: (fen: string) => Promise<Array<{ cp: number; mate?: number; moves: string[] }>> }

const bare = (san: string) => san.replace(/[+#]/g, '')
const PIECES = Object.fromEntries(Object.entries(NAMES).map(([k, v]) => [v, k])) as Record<string, PieceSymbol>
/** "Why?", "but why not", "how come?" */
const ONLY_WHY = /^\W*(?:(?:ok|okay|but|and|so|yes|yeah|right|hmm|well|no|sure)\W+)*(?:why(?: (?:not|so|though|is that|is it|is that so))?|how come|how so|because\W*why|(?:can you |please )?explain(?: (?:that|it|why|more|further))?|what do you mean|tell me (?:more|why)|go on|i do(?:n't| not) (?:get|understand)(?: (?:it|that|why))?)\W*$/i
// A direction counts only close behind a word for moving. "Can I win my knight back?" and "when I am ahead" are about something else.
const GO = '\\b(?:mov(?:e|es|ing)|go(?:es|ing)?|bring(?:ing)?|put(?:ting)?|jump(?:ing)?|push(?:ing)?|step(?:ping)?|play(?:ing)?|send(?:ing)?|pull(?:ing)?|hop(?:ping)?|run(?:ning)?|com(?:e|ing))\\b(?:\\W+(?!(?:am|is|are|was|when|if|while)\\b)[\\w\']+){0,5}?\\W+'
const FORWARD = new RegExp(`${GO}(?:forwards?|ahead|up the board|further up)\\b|\\badvanc(?:e|ing) (?:my|the|a|with)\\b`, 'i')
const BACK = new RegExp(`${GO}(?:backwards?|back(?! (?:rank|row)))\\b|\\bretreat(?:ing)?\\b`, 'i')
const NOT_A_MOVE = /\b(?:wins?|winning|gets?|getting|gains?|gaining|takes?|taking|com(?:e|ing) back|trad(?:e|es|ing)|swap\w*|exchang\w*)\b/i
/** A question about something that was done, and who did it: "why did they push that pawn?". "Why did you suggest it?" is about advice. */
const DONE = /\b(?:(?:did|didn't|have|has|haven't|hasn't) (they|he|she|you|we|white|black|(?:my|the|your) opponent)|(?:did|didn't) (i))\b(?! (?:say|suggest|recommend|mean|want|tell|give|mention|call|think|got|get)\b)/i
/** Said about a move that was played, not about what to play. */
const PAST = /\b(?:[Yy]ou|I|[Tt]hey|White|Black|opponent) played\b|\bshould have\b|\bwas (?:better|the best|a|an)\b/

/** How many moves into the game the move was that an answer is about, when it is about one that was played. */
export function pastMove(q: CoachQuestionAsked, answer: string): number | undefined {
  if (!q.aim && !PAST.test(answer) && !/\bon move \d/.test(answer)) return undefined
  // An answer can pick a move of its own, such as the biggest mistake of the whole game, so what it names comes first.
  const all = q.game && q.moves.every((m, i) => q.game!.moves[i] === m) ? q.game.moves : q.moves
  const { played } = board({ ...q, moves: all }), n = askedAbout(q), numbered = /[^.]*\bon move (\d+)[^.]*/.exec(answer)
  const from = numbered?.[0] ?? [...answer.matchAll(/\bplayed (\S+)/g)].map((m) => m[1]).join(' ')
  const named = [...sansIn(from), ...squaresIn(from)].map(bare)
  if (!numbered && !named.length) return q.aim
  // Both sides can play the same move, such as Nxe5 and Nxe5.
  // "It is your move" says nothing about who played, so "they played" counts before "your move".
  const told = numbered?.[0] ?? answer, by = /\b(you|I|they|opponent|White|Black) played\b/i.exec(told) ?? /\b(your|my|opponent's|White's|Black's) move\b|\bby (?:your )?(you|me|opponent|White|Black)\b/i.exec(told)
  const who = (by?.[1] ?? by?.[2])?.replace(/'s$/, '').toLowerCase()
  const mover = who === 'white' ? 'w' : who === 'black' ? 'b' : !who || !q.color ? null : who.startsWith('you') ? q.color : other(q.color)
  const fits = (i: number) => !!played[i] && (!mover || played[i].color === mover) && (!numbered || Number(played[i].before.split(' ')[5]) === Number(numbered[1])) && (named.includes(bare(played[i].san)) || (/\bcastl/i.test(from) && played[i].san.startsWith('O-O') && (!q.color || played[i].color === q.color)))
  // "The most costly was Nxe5 on move 3" names no side. After "where did I go wrong?" it is the player's.
  const own = numbered && !mover && /\b(?:I|my)\b/i.test(q.question) && !/\b(?:opponent|they|their)\b/i.test(q.question) ? played.findLastIndex((m, i) => m.color === q.color && fits(i)) + 1 : 0
  return own || (q.moves.length && fits(n - 1) ? n : played.findLastIndex((_, i) => fits(i)) + 1 || undefined)
}
/** What was said about the position on the board. Advice from another position no longer holds. */
const talk = (q: CoachQuestionAsked) => q.earlier.filter((e) => !e.elsewhere)
/** The side whose move a question names: "they", "my last move". */
function sideOf(text: string, q: CoachQuestionAsked): Color | null {
  const m = DONE.exec(text), who = (m?.[1] ?? m?.[2] ?? /\b(my|their|his|her|your|white|black)(?:'s)?(?: opponent's)? (?:\w+ )?move\b/i.exec(text)?.[1] ?? '').toLowerCase()
  if (who === 'white' || who === 'black') return who === 'white' ? 'w' : 'b'
  if (!who || !q.color) return null
  if (/opponent/.test(who) || /\bmy opponent's (?:\w+ )?move\b/i.test(text)) return other(q.color)
  if (who === 'i' || who === 'my' || who === 'we') return q.color
  return who.startsWith('you') && !q.playing ? null : other(q.color)
}
const CHOOSING = /\b(?:why|better|worse|instead|should|could|can(?:'t|not)?|what (?:about|if)|how about|good|bad|wrong|not)\b/i

function board(q: CoachQuestionAsked) {
  const g = new Chess(q.startFen), played = q.moves.map((m) => g.move(m))
  return { g, played, legal: g.moves({ verbose: true }) }
}
/** The squares of a side's pieces of one kind that the other side could win right now. */
const inDanger = (g: Chess, type: PieceSymbol) => {
  const free = passed(g.fen())
  return g.board().flat().filter((p) => p !== null && p.color === g.turn() && p.type === type).map((p) => p!.square as string).filter((s) => !!free && !!threatOn(free, s))
}

/** Reads the simple cases without a model. Null when the question is something else. */
export function meantByRules(q: CoachQuestionAsked): Meant | null {
  const { g, played, legal } = board(q), text = q.question.replace(/’/g, "'"), before = talk(q).at(-1)
  if (ONLY_WHY.test(text)) {
    const aim = before ? before.about : q.commented
    if (aim) return { moves: [], aim }
    // "Bb5 was better" is about a moment that has passed, so Bb5 is not a move to judge now.
    if (before && PAST.test(before.answer)) return null
  }
  if (!legal.length || (q.color !== null && g.turn() !== q.color)) return null
  const pick = (named: string[]) => legal.filter((m) => named.some((n) => bare(n) === bare(m.san))).map((m) => m.san)
  if (ONLY_WHY.test(text) && before) {
    // An answer of the other side can look like a move of one's own, so those are left out first. A square alone may be a place, so it counts only as what a sentence judges.
    const own = before.answer.replace(/\b(?:answer is|expects|could play|can play|lets \w+(?: \w+)? play|There) \S+/g, ' ').replace(/(After \S+?): [^.]*\./g, '$1. ')
    const moves = pick([...sansIn(before.question), ...sansIn(own), ...squaresIn(own).filter((s) => new RegExp(`\\b${s}(?:(?:, | and )\\S+)* (?:is|are|would|was better)\\b|\\bmove for \\w+(?: \\w+)? is ${s}\\b|\\bAfter ${s}\\b`).test(own))])
    return moves.length ? { moves: [...new Set(moves)].slice(0, 4) } : null
  }
  if (read(text).some((t) => !t.wide && !t.bare)) return null
  const mine = played.findLast((m) => m.color === g.turn())
  if (mine && /\b(?:undo(?:ing)?|revers(?:e|ing)|take back my (?:last )?move)\b/i.test(text) && CHOOSING.test(text)) {
    const home = legal.find((m) => m.from === mine.to && m.to === mine.from)
    if (home) return { moves: [home.san] }
  }
  const type = PIECES[/\b(king|queen|rook|bishop|knight)s?\b/i.exec(text)?.[1].toLowerCase() ?? '']
  const enemy = new RegExp(`\\b(?:their|your|his|her|enemy|opponent|opponent's|${g.turn() === 'w' ? 'black' : 'white'})\\b`, 'i')
  const ahead = FORWARD.test(text), back = BACK.test(text)
  if (type && ahead !== back && CHOOSING.test(text) && !enemy.test(text) && !NOT_A_MOVE.test(text) && !DONE.test(text)) {
    const danger = inDanger(g, type), up = g.turn() === 'w' ? 1 : -1
    const moves = legal.filter((m) => m.piece === type && (!danger.length || danger.includes(m.from)) && Math.sign(Number(m.to[1]) - Number(m.from[1])) * up === (ahead ? 1 : -1))
    if (moves.length) return { moves: moves.map((m) => m.san) }
  }
  return null
}

/** Whether a question may mean more than its words say, so that a model should read it. */
export const unclear = (q: CoachQuestionAsked): boolean => {
  const text = q.question.replace(/’/g, "'")
  if (aboutChess(text)) return false
  // Asked again at a new position, "why?" is about the move the coach just talked about.
  if (ONLY_WHY.test(text) && !talk(q).length) return false
  // "What is the best move here?" and "who is winning?" ask for nothing but that.
  const topics = topicsOf(text), more = /\b(?:why|not|instead|other|others|else|that|it|this|those|them|there)\b/i.test(text) || /\b(?:king|queen|rook|bishop|knight|horse|pawn|piece)s?\b/i.test(text)
  if (topics.length === 1 && (topics[0] === 'next' && !more || topics[0] === 'standing' && !/\bwhy\b/i.test(text))) return false
  if (topics.length === 1 && topics[0] === 'danger' && !/\b(?:why|it|that|this|those|them|other|instead)\b/i.test(text)) return false
  return !read(text).some((t) => !t.wide && !t.bare) || /\b(?:why|than|other|others|forwards?|back|rather)\b/i.test(text)
}

/** Asks a model which moves are meant. It gets the legal moves sorted by piece, because small models do not see the board well. */
export function meantPrompt(q: CoachQuestionAsked): Message[] {
  const { g, played, legal } = board(q), me = q.color ?? g.turn(), up = g.turn() === 'w' ? 1 : -1
  const from = Math.max(0, played.length - 12)
  // What a move hits is told, too, for "how do I chase that bishop away?".
  const told = (m: Move) => { const of = ideasOf(g.fen(), m.san, q).filter((i) => /^(?:takes|attacks|pins)/.test(i)); return of.length ? `${m.san} (${of.join(', ')})` : m.san }
  const groups = [...new Set(legal.map((m) => m.from))].map((s) => {
    const of = legal.filter((m) => m.from === s), way = (d: number) => of.filter((m) => Math.sign(Number(m.to[1]) - Number(m.from[1])) * up === d).map(told)
    const parts = [['forward', way(1)], ['back', way(-1)], ['sideways', way(0)]].filter(([, x]) => x!.length).map(([n, x]) => `${n as string} ${(x as string[]).join(', ')}`)
    return `- ${NAMES[of[0].piece]} on ${s}: ${parts.join('; ')}`
  })
  const side = g.turn() === 'w' ? 'White' : 'Black'
  return [
    { role: 'system', content: `You read a chess player's question to their coach and say what it is about. You do not answer it. Reply with one line of JSON and nothing else:
{"now": [...], "played": number or null, "question": "..."}
"now": moves from the list of legal moves that the question asks about, compares or doubts, at most 4, most important first. Include moves that are only described, such as "move my knight forward", and moves that the last answer gave when the question asks why about them. Leave out moves that only earlier answers mention and this question does not. Leave it empty when the player asks what to play, who is better, what is in danger, or anything else that is not about certain moves.
"played": when the question is about a move that was already played, its number in the list of moves played. "They" and "my opponent" played the other side's moves. Otherwise null. A question about the coach's advice for the next move is about "now", not about "played".
"question": the player's question, written so that it can be understood without the conversation. Keep its meaning and add no opinion.` },
    { role: 'user', content: `The player ${q.color === null ? 'is looking at a game between two others' : `has ${me === 'w' ? 'White' : 'Black'}`}. Moves played:
${played.slice(from).map((m, i) => `${from + i + 1}: ${m.color === 'w' ? 'White' : 'Black'} ${m.san}`).join('\n') || 'none'}
It is ${side}'s turn. Legal moves for ${side}:
${groups.join('\n') || '- none, the game is over'}

${talk(q).length ? `The conversation so far:\n${talk(q).map((e) => `Player: ${e.question}\nCoach: ${e.answer.slice(0, 500)}`).join('\n')}\n\n` : ''}The question now: ${q.question}` }
  ]
}
/** Takes only what fits the game from the model's reply. */
export function readMeant(reply: string, q: CoachQuestionAsked): Meant | null {
  let x: { now?: unknown; played?: unknown; question?: unknown }
  try { x = JSON.parse(/\{[\s\S]*\}/.exec(reply.replace(/<think>[\s\S]*?(<\/think>|$)/g, ''))?.[0] ?? '') } catch { return null }
  if (!x || typeof x !== 'object') return null
  const { played, legal } = board(q)
  const now = Array.isArray(x.now) ? x.now.filter((s) => typeof s === 'string').map(bare) : []
  const moves = [...new Set(now)].flatMap((s) => legal.filter((m) => bare(m.san) === s).map((m) => m.san)).slice(0, 4)
  // Small models sometimes name the move only in the question they wrote.
  if (!moves.length && typeof x.question === 'string') moves.push(...new Set(sansIn(x.question).map(bare).flatMap((s) => (played.some((m) => bare(m.san) === s) ? [] : legal.filter((m) => bare(m.san) === s).map((m) => m.san)))))
  const n = Number(x.played ?? 0), aim = Number.isInteger(n) && n >= 1 && n <= played.length ? n : undefined
  return { moves, aim, question: typeof x.question === 'string' && x.question.trim() ? x.question.trim().slice(0, 400) : undefined }
}

/** Works out what a question is about, first without a model. Null when its own words say it all. */
export async function meaning(q: CoachQuestionAsked, ask: ((m: Message[]) => Promise<string>) | null): Promise<Meant | null> {
  const plain = meantByRules(q)
  if (plain) return plain
  if (!ask || !unclear(q)) return null
  // Without an answer from the model, the question is taken as it is.
  const m = readMeant(await ask(meantPrompt(q)).catch(() => ''), q)
  if (!m) return null
  const text = q.question.replace(/’/g, "'"), topics = topicsOf(text)
  const { g, played } = board(q), refers = talk(q).length > 0 && (text.trim().split(/\s+/).length <= 5 || /^\W*(?:but|and|so|then|ok|okay|right|what about|how about)\b|\b(?:that|it|this|those|these|them|instead|then)\b/i.test(text))
  // Questions about danger or who is ahead have good answers of their own, also when they mention a piece.
  // "Why did they push that pawn?" is about what happened, never about a move to choose.
  const past = DONE.test(text), side = sideOf(text, q)
  // The other side's moves are not a choice of the player's, and in a game with the coach they would give its plan away.
  const free = !past && !(ONLY_WHY.test(text) && PAST.test(talk(q).at(-1)?.answer ?? '')) && (q.color === null || g.turn() === q.color)
  const fits = (n: number | undefined) => (n && (!side || played[n - 1].color === side) ? n : undefined)
  // Without a usable number, it is that side's latest move with the piece that is named.
  // A piece that was only the target does not count.
  const kind = /\b(?:tak(?:e|en|ing)|attack\w*|captur\w*|threat\w*|chas\w*|pin(?:ned)?|win)\b|\b(?:my|your|their|his|her) (?:\w+ )?(?:king|queen|rook|bishop|knight|pawn)\b/i.test(text) ? undefined : PIECES[/\b(king|queen|rook|bishop|knight|pawn)\b/i.exec(text)?.[1].toLowerCase() ?? ''], castled = /\bcastl/i.test(text)
  const latest = past && side && (kind || castled) ? played.findLastIndex((m) => m.color === side && (castled ? m.san.startsWith('O-O') : m.piece === kind)) + 1 || undefined : undefined
  const aim = fits(m.aim) ?? latest
  const moves = !free ? [] : /\bwhy\b/i.test(text) || refers || CHOOSING.test(text) || !topics.some((t) => t === 'danger' || t === 'standing') ? m.moves : []
  return moves.length ? { moves } : { moves, ...(topics.includes('move') || !topics.length || refers || latest ? { aim } : {}), ...(refers && !past ? { question: m.question } : {}) }
}

/** Winning chances, 0 to 100, that two moves may differ by and still be called about equally good. */
const EVEN = 3
/** Hundredths of a pawn. In a game that is decided, a lost piece hardly changes the chances, and is still worth telling. */
const COSTS = 100
const chance = (e: { cp: number; mate?: number }, c: Color) => { const w = winChance({ ...e, best: null }); return c === 'w' ? w : 100 - w }

/** Whether a move is about as good as the best one. */
export const equal = (best: { cp: number; mate?: number }, x: { cp: number; mate?: number }, c: Color) => (best.mate === undefined) === (x.mate === undefined) && chance(best, c) - chance(x, c) < EVEN && (best.mate !== undefined || Math.abs(best.cp - x.cp) < COSTS)

/** Where the line Stockfish expects makes a piece that just moved go away again, because something cheaper attacks it. */
function chased(fen: string, line: string[], square: string): { by: Move; to: Move } | null {
  const g = new Chess(fen), foe = g.turn()
  for (let i = 0; i + 1 < line.length; i++) {
    const was = g.fen()
    let x: Move
    try { x = g.move(line[i]) } catch { return null }
    if (x.to === square) return null
    if (x.color !== foe) { if (x.from === square) return null; continue }
    const free = passed(g.fen())
    if (!free || !threatOn(free, square) || threatOn(new Chess(was), square) || !new Chess(x.after).attackers(square as Move['to'], foe).includes(x.to)) continue
    const next = new Chess(g.fen()).move(line[i + 1])
    if (next.from === square && !next.captured) return { by: x, to: next }
  }
  return null
}

const LINES = 'Here is how Stockfish expects the game to go on.', RANKED = /\b(?:about equally good|is the best move|is one of the best moves) here\./
/** Compares the moves a question is about with each other and with the best move, and says why. */
export async function compareMoves(q: CoachQuestionAsked, sans: string[], tools: Looks): Promise<string | null> {
  const { g, played, legal } = board(q), fen = g.fen(), c = g.turn(), me = nameFor(c, q), them = nameFor(other(c), q)
  let asked = sans.flatMap((s) => legal.filter((m) => m.san === s))
  if (!asked.length) return null
  // Of many, the best few stand for all of them.
  if (asked.length > 4) {
    const left = [...asked]
    asked = []
    while (asked.length < 3) { const lan = await tools.among(fen, left.map((m) => m.lan)), i = Math.max(0, left.findIndex((m) => m.lan === lan)); asked.push(...left.splice(i, 1)) }
  }
  const root = await tools.look(fen), best = legal.find((m) => m.lan === root.best)
  const rows = tools.several ? await tools.several(fen).catch(() => []) : []
  // A move alone is compared with what else there is, first with what is as good as the best move, then with the same piece. With more moves only the good ones are added.
  const good = rows.filter((l) => equal(rows[0], l, c)).flatMap((l) => legal.filter((m) => m.lan === l.moves[0]))
  const near = [...good, ...(asked.length === 1 ? rows.flatMap((l) => legal.filter((m) => m.lan === l.moves[0])).sort((a, b) => Number(b.from === asked[0].from) - Number(a.from === asked[0].from)) : [])].filter((m, i, xs) => !asked.includes(m) && xs.indexOf(m) === i).slice(0, 2)
  const all = [...asked, ...(best ? [best] : []), ...near].filter((m, i, xs) => xs.findIndex((x) => x.lan === m.lan) === i)
  const looks = await Promise.all(all.map((m) => tools.look(m.after)))
  const top = Math.max(...looks.map((e) => chance(e, c)))
  const tried = all.map((m, i) => ({ m, now: looks[i], loss: top - chance(looks[i], c), was: momentOf({ startFen: q.startFen, moves: [...q.moves, m.lan], color: q.color, playing: q.playing, colors: q.colors }, root, looks[i]), chase: chased(m.after, looks[i].line ?? [], m.to), asked: asked.includes(m) })).sort((a, b) => a.loss - b.loss)
  // Something that is far worse and that nobody asked about would only distract.
  // Letting a checkmate go can cost next to nothing, and is still not as good.
  const level = (t: (typeof tried)[number]) => t === tried[0] || t.loss < EVEN && equal(tried[0].now, t.now, c) && (t.was.label !== 'missed' || tried[0].was.label === 'missed')
  // One other good move is enough when a move that was asked about is good itself.
  const extra = tried.filter((t) => !t.asked && (asked.length === 1 ? t.loss < 12 : level(t))).slice(0, asked.length > 1 && tried.some((t) => t.asked && level(t)) ? 1 : 2)
  const kept = tried.filter((t) => t.asked || extra.includes(t))
  const even = kept.filter(level).sort((a, b) => Number(b.asked) - Number(a.asked)), worse = kept.filter((t) => !level(t)), names = (xs: typeof tried) => list(xs.map((t) => t.m.san))
  const out: string[] = [], last = played.at(-1) ?? null

  const mate = tried.find((t) => t.m.san.endsWith('#'))
  if (mate) return `${mate.m.san} is checkmate.${worse.length ? ' Nothing is better than that.' : ''}`
  const mine = played.findLast((m) => m.color === c), undo = mine && asked.find((m) => m.from === mine.to && m.to === mine.from && !mine.captured)
  const free = passed(fen), hit = free && kept.map((t) => threatOn(free, t.m.from)).find((x) => x && x.captured !== 'p')
  if (hit) out.push(`${capital(me.has)} ${NAMES[hit.captured!]} on ${hit.to} is under attack: ${them.is} could take it with ${hit.san}.`)
  if (undo && asked.length === 1) out.push(`${undo.san} does undo ${mine!.san}, and that costs time.`)
  const but = undo && asked.length === 1 && even.some((t) => t.m === undo) ? 'Still, ' : ''
  if (even.length > 1) out.push(`${but}${names(even)} are about equally good here.`)
  else out.push(`${but}${names(even)} is ${good.some((m) => !tried.some((t) => t.m === m)) ? 'one of the best moves' : 'the best move'} here.`)

  const mild = worse.filter((t) => !isWeak(t.was.label))
  // Someone who is winning anyway can afford a lot, but such a move is not nearly as good.
  const costly = mild.filter((t) => t.loss < EVEN && standing(t.now, q) === standing(even[0].now, q)), slight = mild.filter((t) => !costly.includes(t))
  if (costly.length) out.push(`${names(costly)} ${costly.length > 1 ? 'are' : 'is'} clearly worse, although ${standing(costly[0].now, q)} either way.`)
  if (slight.length) out.push(`${names(slight)} ${slight.length > 1 ? 'are' : 'is'} playable but a little worse.`)
  for (const t of worse.slice(0, 3)) {
    const piece = NAMES[t.m.promotion ?? t.m.piece]
    if (!mild.includes(t)) {
      const why = whyBad({ ...t.was, bestSan: null }, q).filter((w) => !hit || !/already under attack\.$/.test(w)).slice(0, 2).join(' ').replace(' was shielding ', ' is shielding ').replace(' was already under attack', ' is already under attack').replace(/\bThat lets\b/, 'It lets')
      out.push(`${t.m.san} would be ${calledAs(t.was.label)}. ${why}`.trim())
      if (why) continue
    }
    if (t.chase) out.push(`After ${t.m.san}, Stockfish expects ${t.chase.by.san} to attack the ${piece}, which then has to move again, to ${t.chase.to.to}.`)
    else out.push(...replyTo(t, q))
  }
  const first = even[0]
  const does = ideasOf(fen, first.m.san, q, last).filter((i) => !hit || !/out of danger/.test(i)).slice(0, 2)
  if (does.length) out.push(`${first.m.san} ${list(does)}.`)
  else if (worse.some((t) => t.chase && t.m.from === first.m.from) && even.every((t) => !t.chase && t.m.from === first.m.from)) out.push(`In the lines Stockfish expects after ${names(even)}, the ${NAMES[first.m.piece]} is not chased like that.`)
  out.push(`After ${first.m.san}, ${standing(first.now, q)}.`)
  const said = out.join(' ')
  // Asked again, the same words would be no answer. Then the moves behind them are.
  const spoken = talk(q), before = spoken.at(-1)?.answer ?? ''
  const again = ONLY_WHY.test(q.question) ? RANKED.test(before) || before.startsWith(LINES) : spoken.some((e) => e.question.trim().toLowerCase() === q.question.trim().toLowerCase() && alike(e.answer, said))
  if (!again) return said
  const lines = kept.slice(0, 5).map((t) => ({ t, line: sansOf(t.m.after, t.now.line ?? []) })).filter((x) => x.line.length)
  if (!lines.length) return said
  const more = `${LINES} ${lines.map(({ t, line }) => `After ${t.m.san}: ${line.slice(0, 5).join(', ')}.${t.chase ? ` There ${t.chase.by.san} attacks the ${NAMES[t.m.piece]}, and moving it again gives ${them.is === 'I' ? 'me' : them.to} time for another useful move.` : ''} Then ${standing(t.now, q)}.`).join(' ')}`
  return before.startsWith(LINES) || spoken.some((e) => alike(e.answer, more)) ? 'That is all I can say for sure about these moves. Try one of them on the board and ask again, and I will go on from there.' : more
}
/** What to add when an answer about a move that was played would only repeat the one before. */
export async function goOn(q: CoachQuestionAsked, said: string, n: number, look: Looks['look']): Promise<string> {
  if (!n || !q.earlier.some((e) => alike(e.answer, said))) return said
  const g = new Chess(q.startFen), played = q.moves.slice(0, n).map((m) => g.move(m)), e = await look(g.fen()), line = sansOf(g.fen(), e.line ?? []).slice(0, 5)
  return line.length ? `After ${played.at(-1)!.san}, Stockfish expects the game to go on with ${list(line)}. Then ${standing(e, q)}.` : said
}
/** Whether two answers say the same thing, so that the second would only repeat the first. */
const alike = (a: string, b: string) => {
  const parts = (s: string) => new Set(s.split(/(?<=[.!?])\s+/)), [x, y] = [parts(a), parts(b)]
  return [...y].filter((s) => x.has(s)).length >= Math.max(1, y.size - 1)
}
const sansOf = (fen: string, line: string[]) => { const g = new Chess(fen), out: string[] = []; for (const u of line) try { out.push(g.move(u).san) } catch { break } return out }
function replyTo(t: { m: Move; was: Moment }, q: CoachQuestionAsked): string[] {
  if (!t.was.reply) return []
  const ideas = ideasOf(t.m.after, t.was.reply, q, t.m).slice(0, 2)
  return ideas.length ? [`After ${t.m.san}, the strongest answer is ${t.was.reply}, which ${list(ideas)}.`] : []
}
