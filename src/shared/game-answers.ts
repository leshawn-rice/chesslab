// Answers questions about a whole game, such as "Where did I start losing?", from Stockfish's view of every position in it.
// No language model is involved.
import { Chess, type Color, type PieceSymbol } from 'chess.js'
import { NAMES } from './bots'
import { momentOf, type CoachQuestionAsked } from './coach'
import type { GameRecord } from './api'
import type { Ending } from './ending'
import { capital, list, nameFor, other, sansIn, squaresIn, standing, whyBad } from './facts'
import { AREAS, phaseOf, studyGame, type Area, type Phase } from './insights'
import { openingName } from './openings'
import { stretchesOf, tellRange, tellStretch } from './strategy'
import { accuracyOf, reviewGame, turningPoint, winChance, withRepetition, type Evaluation, type ReviewedMove } from './review'

/** The game that a question may be about: all of it, also when the board shows an earlier position. */
export interface WholeGame { moves: string[]; result: '*' | '1-0' | '0-1' | '1/2-1/2'; ending: Ending | null; /** Moves already on the board at the start, which nobody chose. */ from: number; /** The names of White and Black, for questions that use them. */ names?: [string, string] }

export type GameTopic = 'close' | 'deserved' | 'lostPiece' | 'tradedQueens' | 'ahead' | 'draw' | 'compare' | 'resign' | 'mistakes' | 'biggest' | 'losing' | 'missed' | 'phase' | 'inPhase' | 'why' | 'material' | 'turning' | 'story' | 'best' | 'learn' | 'move' | 'range' | 'strategy'
const ONE = /\b(here|(?<!\b(?:was|were|is|are) )there|that|this move|last move|just now|this position|in this)\b(?! (game|match)\b)/
const PIECES = /\b(my|the|a|an|his|her|their) (\w+ )?(queen|rook|bishop|knight|pawn|piece|exchange|tempo)s?\b/
/** "Between move 10 and 20", "from moves 10 to 20", "moves 10-20". */
const RANGE = /\b(?:between|from)? ?(?:move|moves) (\d+) ?(?:and|to|through|until|till|-|–) ?(?:move )?(\d+)\b/
const PART = /\b(opening|middle ?game|end ?game)\b/

/** The question with the names of the players replaced by their colors, and "opponents" read as "opponent's". */
export function plainQuestion(question: string, names?: [string, string]): string {
  let q = question.replace(/’/g, "'").replace(/\b(my|the) opponents\b/gi, "$1 opponent's")
  names?.forEach((name, i) => {
    // People also use only the first word of a name.
    for (const n of new Set([name, name.split(' ')[0]])) {
      if (n.length < 3 || /^(white|black|the|you|coach|what|who|was|did)$/i.test(n)) continue
      const safe = n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), side = i ? 'Black' : 'White'
      q = q.replace(new RegExp(`(?<!\\w)${safe}'s(?!\\w)`, 'gi'), `${side}'s`)
      if (!/^stockfish$/i.test(n)) q = q.replace(new RegExp(`\\b(did|was|were|has|have|could|should|does) ${safe}(?!\\w)`, 'gi'), `$1 ${side}`)
    }
  })
  return q
}

/** What a question wants to know about the game as a whole, or null when it is about one move, one position or chess at large. */
export function gameTopic(question: string, finished = true): GameTopic | null {
  const q = question.toLowerCase().replace(/’/g, "'"), has = (r: RegExp) => r.test(q)
  if (RANGE.test(q) && !has(/\bin (move )?\d+ (to|-) \d+ moves\b/)) return 'range'
  if (has(/\b(on|at|in|with|about|was|is) (my )?move (number )?\d+\b|^\W*move \d+/) && !has(/\bin move \d+ moves\b/)) return 'move'
  if (sansIn(question).length || squaresIn(question).length) return null
  if (has(/\bhow (do|can|should|to) (i |you |we |one |people )?(\w+ )?(avoid|stop|make fewer|reduce|play|get|improve)\b/) && !has(/\b(this|the) game\b/)) return null
  if (has(/\bwhy\b.*\b(los(e|t|ing)|win|won|winning|beat|beaten)\b/) && has(/\b(more|extra|ahead|up|despite|even though|although)\b.*\b(material|pieces|points|pawns?|queen|rook|knight|bishop)\b/)) return 'material'
  // Slow changes. "What is my plan?" is about the position on the board, so only questions that look back count.
  if (has(/\bstrateg(y|ies|ic|ically)\b|\bpositional(ly)?\b/) && has(/\b(was|were|did|went|happened|had|lost|won|explain|describe|summarize|this game|the game|my game)\b/) && !has(ONE) && !has(/\b(what is|what's|should|general|usually|opening|best)\b/)) return 'strategy'
  if (has(/\b(slowly|gradually|bit by bit|little by little|step by step|over time)\b/) && has(/\b(was|were|did|got|went|happened|lost|won|lose|win|outplay\w*|worse|better)\b/) && !has(/\b(how (do|can|should)|should i|can i)\b/)) return 'strategy'
  if (finished && has(/\bhow (did|was|were) (i|we|white|black|they|he|she|my opponent) (\w+ )?(get |become |got )?(outplayed|squeezed|outmaneuvered|outplay \w+)\b|\bwhat (was|were) (my|the|their|his|her|white's|black's|my opponent's) (plans?|strategy)\b(?=.*\b(in|this|the) (\w+ )?game\b)/)) return 'strategy'
  if (has(/\b(where|when|what point|which move|how|why)\b.*\b(start(ed)? (to )?(los(e|ing)|go(ing)? wrong|going downhill)|go(es)? (so )?wrong|went (so )?wrong|(lose|lost|throw|threw|blow|blew) (away )?(the|this|my) (game|lead|advantage|win)|lose it|fall apart|fell apart|slip(ped)? away)\b/) && !has(/^\W*why did (i|we) (lose|lost) (the|this) game/)) return 'losing'
  if (has(/\bwhat went wrong\b/) && !has(ONE)) return 'losing'
  if (has(/\bwhat cost (me|us|him|her|them|white|black) (the|this) (game|match)\b|\bthe losing (move|mistake|blunder)\b|\bhow did (i|we) (blow|ruin|throw) (it|this)\b|\bpoint where (i|we) (was|were) (lost|losing)\b/)) return 'losing'
  if (has(/\b(what|which) (move|mistake|blunder) (lost|cost)\b.*\b(game|match|it|this)\b|\b(at what point|when) was (the|this|my) game (over|lost|decided)\b/)) return 'losing'
  if (has(/\b(was|were) (i|we|white|black|they|he|she|(my|the) opponent) ever (\w+ )?(losing|worse|behind|in trouble)\b/)) return 'losing'
  if (has(/\b(was|were) (i|we|white|black|they|he|she|(my|the) opponent) (ever|at any point|at some point|once) (\w+ )?(winning|ahead|better|on top)\b|\bwhen (was|were) (i|we|white|black|they|my opponent) (\w+ )?(ahead|winning|better|best)\b/) && !has(ONE)) return 'ahead'
  if (has(/\b(did|do|have) (i|we|white|black|they|my opponent) (ever|at any point|at some point) (have|had|get|got|stand|reach) (a |an )?(\w+ )?(winning|won|better|good) (position|game)\b/)) return 'ahead'
  if (has(/\b(could|should|can) (i|we|white|black|they|my opponent) have (drawn|saved|held)\b|\bhave (gotten|got|made|forced) (a )?draw\b/) && !has(ONE) && !has(PIECES)) return 'draw'
  if (has(/\b(was|is) (this|the|it|my) ?(a |an )?(\w+ )?(game )?(a )?(close|tight)( game| match)?\b|\bhow close was (this|the|it|my)\b/) && !has(PIECES)) return 'close'
  if (has(/\bdeserved?\b.*\b(win|won|lose|lost|draw|this|it|to)\b/) || (finished && has(/\b(was|is) (that|this|it) (a )?(fair|deserved) (win|loss|result|draw)\b|\b(was|did) (i|we) (just )?(get )?(un)?lucky\b/))) return 'deserved'
  if (finished && has(/\bdid (my opponent|the opponent|the other (guy|player|side|person)|they|he|she|white|black) play (\w+ )?(well|good|badly|better)\b|\bbecause (my opponent|they|he|she|white|black) (was|were|played) (\w+ )?(bad|weak|worse|better|badly|well|good|strong)\b/)) return 'compare'
  if (has(/\b(was|is|were) (my opponent|they|he|she|white|black) (\w+ )?(good|strong|weak|bad|any good|better than (me|i|us)|worse than (me|i|us))\b|\bhow (good|strong|well|bad) (was|did|were) (my opponent|they|he|she|white|black)\b/)) return 'compare'
  if (finished && has(/\bshould (i|we) have (\w+ )?(traded|exchanged|swapped)( off)?( the| our)? queens\b|\b(keep|kept|keeping) the queens\b/) && has(/\b(was|were|should|did)\b/)) return 'tradedQueens'
  if (has(/\b(how|when|where) did (i|we) (\w+ ){0,3}(lose|losing|drop|hang|blunder)( away)? (my|a|the) (queen|rook|bishop|knight|piece)\b/)) return 'lostPiece'
  if (has(/\b(how|when|where|why) did (white|black|they|he|she|(my|the) opponent) (\w+ ){0,3}(lose|drop|hang|blunder)( away)? (their|his|her|a|the) (queen|rook|bishop|knight|piece)\b|\b(how|when|where|why) did (my|white's|black's|their) (queen|rook|bishop|knight) (get|go|end up) (lost|taken|captured|trapped)\b/)) return 'lostPiece'
  if (finished && has(/\bwhy did (i|we) (\w+ )?lose (my|a|the) (queen|rook|bishop|knight|piece)\b|\bdid (i|we) (\w+ )?(lose|drop|hang) (my|a|the) (queen|rook|bishop|knight|pawn|piece) for (nothing|free)\b/)) return 'lostPiece'
  if (has(/\bwho (played|did|was) (\w+ )?(better|best|worse|more accurate\w*)\b/) && !has(ONE)) return 'compare'
  if (finished && has(/\bresign(ed|ing)?\b/) && has(/\b(was|should|did|have|right|too (early|soon)|wrong|mistake)\b/)) return 'resign'
  if (finished && has(/\bhow did (it|this|the game|we) (end|finish|end up) (in|as|with|up)? ?(a )?draw\w*\b|\bwhy (was|is) (it|this|the game) (a )?draw\w*\b/)) return 'why'
  if (has(/^\W*(so |and |but |ok |okay )*how did (i|we|white|black|they|my opponent) (\w+ )?(lose|win)\b/) && !has(PIECES) && !has(ONE)) return 'why'
  if (has(/\b(throw|threw|give|gave|let) (away )?(a |the |my )?(win|won game|winning (position|game))\b/) && !has(/\b(where|when|how|which)\b/)) return 'missed'
  if (has(/\bwhy (did|have|do|was|were|am|are)\b.*\b(lose|lost|losing|win|won|beat|beaten)\b/) && !has(PIECES) && !has(/\bwhy (am|are|is)\b|\bwinning\b/) && !has(ONE)) return 'why'
  if (has(/\b(biggest|worst|largest|costliest|most (costly|expensive|important|serious)|main) (\w+ )?(mistake|blunder|error|move|slip|problem)\b|\bwhich (move|one) (of mine )?was (the |my )?worst\b/) && !has(ONE)) return 'biggest'
  if (has(/\bmiss(ed|ing)?\b.*\b(win|wins|winning|won|chances?|opportunit\w+|mates?|checkmates?|tactics?|anything|something)\b|\b(could|should) (i|we|white|black|they) have won\b|\b(was|were) (i|we) ever (winning|ahead|better)\b|\bhad (\w+ )?(a )?(win|winning)\b|\b(wins?|chances?|mates?|checkmates?|tactics?) (that )?(i|we|white|black|they|my opponent) (\w+ )?missed\b/) && !has(ONE) && !has(/\bwon (my|the|a|an|his|her|their) (?!game)/)) return 'missed'
  if (has(/\bbecause of (the|my) (opening|middle ?game|end ?game)\b/)) return 'phase'
  if (has(PART)) {
    if (has(/\b(was|were) (i|we) (\w+ )?(winning|losing|ahead|behind|better|worse|ok|okay|fine)\b/)) return 'inPhase'
    if (has(/\b(differently|instead|better|should|could|improve|wrong|mistakes?|blunders?|errors?|bad)\b/) && has(/\b(did|have|was|were|went|made|do|my)\b/) && !has(/\bshould (i|we) (play|learn|study|do)\b/)) return 'inPhase'
    if (has(/\b(how (was|were|did|good|well|bad)|was my|did i play)\b/)) return 'inPhase'
  }
  if (has(/\b(which|what) (phase|part|stage)\b|\b(weakest|strongest|worst|best) (phase|part|stage)\b|\bwhere (was|am|were) (i|we) (the )?(weak|strong|worst|best)/)) return 'phase'
  if (has(/\bturning point\b|\b(key|critical|decisive|deciding) (moment|move|mistake)|\bwhat decided\b|\bwhen did (the game|it|things|everything) (change|turn|swing|shift)/)) return 'turning'
  if (has(/\b(any|all|many|which|what|my|the|big|other|more|fewer|make|made|of) (\w+ )?(mistakes|blunders|errors|inaccuracies|slips)\b/) && !has(/\b(common|usual|typical|avoid|beginners?|people|players)\b/)) return 'mistakes'
  if (has(/\b(which|what) of (my|the|white's|black's|their|my opponent's) moves (was|were) (\w+ )?(bad|wrong|mistakes?|weak|poor|the worst)\b/)) return 'mistakes'
  // During a game, "did I blunder?" asks about the move just played.
  if (finished && has(/\bdid (i|we|they|white|black|my opponent|you) (\w+ )?(make (a |any )?(mistake|blunder|error)|blunder|go wrong|mess up)\b/) && !has(ONE)) return 'mistakes'
  if (has(/\b(could|should) (i|we) have (done|played) (\w+ )?(differently|better)\b/) && !has(ONE)) return 'biggest'
  if (has(/\bwhat (was|were) my (best|strongest|finest) (moves?|moment)\b|\bbest moves? (that )?(i|we) (\w+ )?(played|made|found)\b|\bwhat did i do (well|right|good)\b|\bbest moves? (of|in) (the|this|my) game\b/)) return 'best'
  if (has(/\b(tips?|advice|lessons?)\b.*\b(from|after|about|for) (this|the|my) (\w+ )?game\b/)) return 'learn'
  if (has(/\b(learn|take ?away|work on|practi[cs]e|improve|focus on|study)\b.*\b(from|after|based on|because of) (this|the|my) (\w+ )?game\b|\bwhat (should|can|do) (i|we) (need to )?(work on|learn|improve|take away)\b(?!.*\bopenings?\b)|\bthe lesson (of|from|here)\b/)) return 'learn'
  if (has(/\b(summar\w*|recap|overview|walk me through|story)\b|\bhow (did i|did we|did (white|black|my opponent)) (play|do|perform)\b|\bhow (well|good|accurate|accurately|bad|badly) (did|was|were) (i|my|we)\b|\bhow was (my|the|this) (game|play)\b|\b(tell me about|explain|go over|what happened in) (the|this|my) (\w+ )?game\b|\bdid i play (well|good|badly|ok|okay)\b/) && !has(ONE)) return 'story'
  return null
}

const COUNTED = ['blunder', 'mistake', 'inaccuracy'] as const
const some = (n: number, one: string) => `${n} ${n === 1 ? one : one === 'inaccuracy' ? 'inaccuracies' : `${one}s`}`
const PHASES: Phase[] = ['opening', 'middlegame', 'endgame']
const WORTH: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 }
const ASK_SIDE = 'Choose which side was yours at the top of the review, so that I can answer that.'

export function answerGame(q: Pick<CoachQuestionAsked, 'startFen' | 'question' | 'color' | 'playing'>, game: WholeGame, known: Evaluation[], topic = gameTopic(q.question)): string | null {
  if (!topic) return null
  const evals = withRepetition(q.startFen, game.moves, known)
  // On a busy computer, the search after a move can disagree with the one that chose it. The best move still cost nothing, and nothing was better.
  const all = reviewGame(q.startFen, game.moves, evals).map((m) => (m.uci === m.bestUci ? { ...m, loss: 0, bestSan: null, bestUci: null } : m))
  const sideOf = (m: ReviewedMove) => m.fenBefore.split(' ')[1] as Color
  const number = (m: ReviewedMove) => Number(m.fenBefore.split(' ')[5])
  const over = game.result !== '*' || new Chess(all.at(-1)?.fenBefore ?? q.startFen).isGameOver()
  const low = plainQuestion(q.question, game.names).toLowerCase()

  // Who the question is about. The person, unless it names somebody else.
  const them = /\b(my|the) opponent\b|\b(they|he|she)\b/.test(low) || (q.playing && /\b(did|have|were|was) you\b|\byour (\w+ )?(mistake|blunder|move)/.test(low))
  const named: Color | null = /\bwhite\b/.test(low) && !/\bblack\b/.test(low) ? 'w' : /\bblack\b/.test(low) && !/\bwhite\b/.test(low) ? 'b' : null
  const both = /\b(either|both) (side|player)s?\b|\banyone\b/.test(low)
  const who = both ? null : named ?? (q.color ? (them ? other(q.color) : q.color) : null)
  const theirs = (c: Color) => all.filter((m) => sideOf(m) === c && m.ply >= game.from)
  const chance = (i: number, c: Color) => (c === 'w' ? winChance(evals[i]) : 100 - winChance(evals[i]))
  const weak = (m: ReviewedMove) => m.verdict === 'blunder' || m.verdict === 'mistake' || m.verdict === 'inaccuracy'
  const costly = (ms: ReviewedMove[]) => ms.filter(weak).sort((a, b) => b.loss - a.loss)
  const was = (c: Color) => { const { is } = nameFor(c, q); return is === 'you' ? 'you were' : `${is} was` }
  const at = (m: ReviewedMove) => `On move ${number(m)}`
  const verdict = (m: ReviewedMove) => (m.verdict === 'inaccuracy' ? 'an inaccuracy' : `a ${m.verdict}`)
  const why = (m: ReviewedMove) => {
    const moment = momentOf({ startFen: q.startFen, moves: game.moves.slice(0, m.ply + 1), color: q.color, playing: q.playing }, evals[m.ply], evals[m.ply + 1])
    return whyBad(moment, q).join(' ')
  }
  /** One slip in full: which move, what it was called, and what was wrong with it. */
  const tell = (m: ReviewedMove, how = `, ${nameFor(sideOf(m), q).is} played ${m.san}, which was ${verdict(m)}.`) => `${at(m)}${how} ${why(m)}`.trim()
  const short = (m: ReviewedMove) => `${m.san} on move ${number(m)}${m.bestSan ? ` (${m.bestSan} was better)` : ''}`
  const others = (ms: ReviewedMove[], intro: string) => (ms.length ? ` ${intro} ${list(ms.slice(0, 3).sort((a, b) => a.ply - b.ply).map(short))}.` : '')
  const counts = (ms: ReviewedMove[]) => list(COUNTED.flatMap((v) => { const n = ms.filter((m) => m.verdict === v).length; return n ? [some(n, v)] : [] }))
  /** Who stood better at an earlier moment. */
  const stood = (i: number) => standing(evals[i], q).replace(/\b(is|am)\b/, 'was').replace(/\bare\b/, 'were').replace(/\bcan force/, 'could force')
  const soFar = over ? '' : ' so far'

  if (!game.moves.length) return 'No moves have been played yet.'
  if (topic === 'range') { const [, a, b] = RANGE.exec(low)!; return tellRange(Number(a), Number(b), all, evals, q) }
  if (topic === 'strategy') {
    const found = stretchesOf(all, evals, game.from), t = turningPoint(all.filter((m) => m.ply >= game.from), evals)
    if (found.length) return found.slice(0, 2).map((s) => tellStretch(s, all, evals, q)).join(' ')
    return `I see no slow change with a clear reason in this game${soFar}, so I would not call it a story about strategy.${t ? ` It was decided by single moves, above all by ${all[t.ply].san} on move ${number(all[t.ply])}, ${verdict(all[t.ply])}.` : ''}`
  }
  if (topic === 'move') {
    const n = Number(/\bmove (?:number )?(\d+)/.exec(low)![1]), pair = all.filter((m) => number(m) === n)
    if (!pair.length) return `This game ${over ? 'ended before' : 'has not reached'} move ${n}.`
    return (who ? pair.filter((m) => sideOf(m) === who) : pair).map((m) => {
      const mover = nameFor(sideOf(m), q).is
      return weak(m) ? tell(m) : `${at(m)}, ${mover} played ${m.san}, which was ${m.verdict === 'best' ? 'the best move' : 'a good move'}.`
    }).join(' ') || `${capital(nameFor(who!, q).is)} did not get to make move ${n}.`
  }
  if (topic === 'turning') {
    const t = turningPoint(all.filter((m) => m.ply >= game.from), evals)
    if (!t) return `No single move decided this game${soFar}. ${over ? '' : `Right now, ${standing(evals.at(-1)!, q)}.`}`.trim()
    return `The turning point came on move ${number(all[t.ply])}, when ${nameFor(sideOf(all[t.ply]), q).is} played ${all[t.ply].san}. It was ${verdict(all[t.ply])}. ${why(all[t.ply])} After that, ${stood(t.ply + 1)}.${game.ending === 'Time' ? ' In the end the clock decided it.' : ''}`
  }
  if (topic === 'mistakes' && !who) return (['w', 'b'] as const).map((c) => { const ms = costly(theirs(c)); return ms.length ? `${capital(nameFor(c, q).is)} made ${counts(ms)}, and the most costly was ${short(ms[0])}.` : `${capital(nameFor(c, q).is)} made no real mistakes.` }).join(' ')
  if (topic === 'biggest' && !who) { const [m] = costly(all); return m ? `The biggest mistake of the game came on move ${number(m)}, when ${nameFor(sideOf(m), q).is} played ${m.san}. It was ${verdict(m)}. ${why(m)}` : 'Neither side made a real mistake.' }

  /** Who was clearly better in each position. A lead that is gone after a move or two does not count, unless the game ended there. */
  function leads(spots: Evaluation[]): number[] {
    const raw = spots.map((e) => { const c = winChance(e); return c > 65 ? 1 : c < 35 ? -1 : 0 }), out = [...raw]
    for (let i = 0; i < raw.length;) { let j = i; while (j < raw.length && raw[j] === raw[i]) j++; if (raw[i] && j - i < 3 && j < raw.length) out.fill(0, i, j); i = j }
    return out
  }
  const share = (spots: Evaluation[]) => { const l = leads(spots), of = (x: number) => l.filter((y) => y === x).length / l.length; return { level: of(0), w: of(1), b: of(-1) } }
  /** How often a clear lead went from one side to the other. */
  function turns(): number {
    let lead = 0, n = 0
    for (const now of leads(evals.slice(game.from))) { if (now && lead && now !== lead) n++; if (now) lead = now }
    return n
  }
  /** The game in a few sentences, which works without knowing whose it was. */
  const story = (): string => {
    const out: string[] = [], opening = q.startFen === new Chess().fen() ? openingName(game.moves) : null
    if (opening) out.push(`The game began with the ${opening.replace(/^The /, '')}.`)
    const parts = PHASES.map((p) => ({ p, last: all.filter((m) => phaseOf(m.fenBefore) === p).at(-1) })).filter((x) => x.last)
    parts.forEach(({ p, last }, i) => { if (i < parts.length - 1) out.push(`After the ${p}, ${stood(last!.ply + 1)}.`) })
    const t = turningPoint(all.filter((m) => m.ply >= game.from), evals)
    if (t) out.push(`The turning point was ${all[t.ply].san} by ${nameFor(sideOf(all[t.ply]), q).to} on move ${number(all[t.ply])}, ${verdict(all[t.ply])}.`)
    for (const c of who ? [who] : (['w', 'b'] as const)) {
      const ms = theirs(c), n = accuracyOf(ms)
      if (n !== null) out.push(`${capital(nameFor(c, q).is)} played with ${n}% accuracy${costly(ms).length ? ` and made ${counts(costly(ms))}` : ' and made no real mistakes'}.`)
    }
    out.push(over ? ended() : `Right now, ${standing(evals.at(-1)!, q)}.`)
    return out.join(' ')
  }
  const winner: Color | null = game.result === '1-0' ? 'w' : game.result === '0-1' ? 'b' : null
  const ended = (): string => {
    if (game.result === '1/2-1/2') return 'The game ended in a draw.'
    if (!winner) return 'The game was not finished.'
    const won = capital(nameFor(winner, q).is), loser = nameFor(other(winner), q)
    return game.ending === 'Checkmate' ? `${won} won by checkmate.` : game.ending === 'Time' ? `${won} won because ${loser.is} ran out of time.` : game.ending === 'Resignation' ? `${won} won when ${loser.is} resigned.` : `${won} won.`
  }
  if (topic === 'story') return story()
  if (topic === 'close') {
    const spots = evals.slice(game.from)
    if (spots.length < 16) return `The game was too short to say. ${over ? ended() : `Right now, ${standing(evals.at(-1)!, q)}.`}`
    const { level, w, b } = share(spots), flips = turns(), lead = w > b ? 'w' : 'b'
    const tail = over ? ended() : `Right now, ${standing(evals.at(-1)!, q)}.`
    return level >= 0.6 ? `Yes, it was close: neither side was clearly better for ${Math.round(level * 100)}% of the game. ${tail}` : flips >= 2 ? `It went back and forth: the lead changed hands ${flips} times. ${tail}` : Math.max(w, b) < 0.5 ? `Partly. It was fairly even for much of the game, but ${was(lead)} clearly better for ${Math.round(Math.max(w, b) * 100)}% of it. ${tail}` : `Not really. ${capital(was(lead))} clearly better for ${Math.round(Math.max(w, b) * 100)}% of the game. ${tail}`
  }
  if (topic === 'compare' && (['w', 'b'] as const).some((c) => theirs(c).length < 3)) return `${over ? `${ended()} ` : ''}There are too few moves to compare how both sides played.`
  if (topic === 'compare') {
    const [w, b] = (['w', 'b'] as const).map((c) => ({ c, n: accuracyOf(theirs(c)) ?? 0, bad: costly(theirs(c)) })), [top, less] = w.n >= b.n ? [w, b] : [b, w]
    const part = (x: typeof w) => `${nameFor(x.c, q).is} played with ${x.n}% accuracy${x.bad.length ? ` and made ${counts(x.bad)}` : ' and made no real mistakes'}`
    return `${top.n - less.n < 3 ? 'Both sides played about equally well' : `${capital(nameFor(top.c, q).is)} played more accurately`}. ${capital(part(top))}, and ${part(less)}.${winner === less.c || /\bbecause\b/.test(low) ? ` ${ended()}` : ''}`
  }
  if (!who) return ASK_SIDE

  // "At what point was the game over?" is about whoever lost it.
  if (topic === 'losing' && winner === who && !named && /\b(was|is) (the|this|my) game (over|lost|decided)\b|\blost (the|this) game\b/.test(low) && !/\b(me|i|we|my)\b/.test(low.replace(/\bmy game\b/, ''))) return answerGame({ ...q, question: `at what point was the game over for ${other(who) === 'w' ? 'white' : 'black'}` }, { ...game, names: undefined }, known, 'losing')

  const own = theirs(who), me = nameFor(who, q), foe = nameFor(other(who), q), slips = costly(own)
  if (!own.length) return `${capital(me.is)} ${me.is === 'you' ? 'have' : 'has'} not made a move${over ? ' in this game' : ' yet'}.`

  /** Where the game got away from a side: the move after which it never recovered. */
  const decline = (): string => {
    const last = evals.length - 1, BAD = 35, bad = (i: number) => chance(i, who) <= BAD
    if (chance(last, who) > BAD) {
      const worst = own.filter((m) => chance(m.ply + 1, who) <= BAD).at(-1)
      if (!worst) return `${capital(was(who))} never clearly worse in this game${soFar}.${slips.length ? ` The move that cost the most was ${short(slips[0])}.` : ''}${over && winner && winner !== who ? ` At the end, ${stood(last)}${game.ending === 'Resignation' && chance(last, who) >= 45 ? ', so there was no need to resign yet' : ''}.` : ''}`
      // How long the longest bad spell lasted.
      let run = 0, longest = 0
      for (let i = game.from; i <= last; i++) { run = bad(i) ? run + 1 : 0; longest = Math.max(longest, run) }
      if (longest <= 2) return `${capital(was(who))} clearly worse only for a moment, after ${short(worst)}, and got out of it right away. ${over ? `At the end, ${stood(last)}` : `Right now, ${standing(evals[last], q)}`}.`
      return `${capital(was(who))} in trouble for a while, but got out of it. ${over ? `At the end, ${stood(last)}` : `Right now, ${standing(evals[last], q)}`}.`
    }
    let from = last
    while (from > 0 && bad(from - 1)) from--
    // A chance that lasts a move or two and is not taken does not undo a game that was already going badly.
    const hopes: number[] = []
    for (let at = from; at > 0;) {
      let gap = at - 1
      while (gap > 0 && !bad(gap) && at - gap < 3) gap--
      if (!bad(gap)) break
      let start = gap
      while (start > 0 && bad(start - 1)) start--
      if (gap - start >= 3) { from = start; hopes.push(...Array.from({ length: at - gap - 1 }, (_, i) => gap + 1 + i)) }
      at = start
    }
    const brief = [...new Set(hopes.filter((i) => i > from && i < all.length).sort((a, b) => a - b).map((i) => number(all[i])))]
    const never = winner === who || (over && !winner) ? 'though it did not end that way' : `and ${brief.length ? `did not use ${brief.length === 1 ? 'a short chance' : 'the short chances'} on ${brief.length === 1 ? 'move' : 'moves'} ${list(brief.slice(-3).map(String))}` : 'never got back into the game'}`
    if (from <= game.from) return `${capital(was(who))} already clearly worse in the position this game started from.`
    // The slide can take several moves, so it is counted from the last time the game was balanced.
    let even = from - 1
    while (even > game.from && chance(even, who) < 45) even--
    const slide = own.filter((m) => m.ply >= even && m.ply < from), worst = costly(slide)[0]
    // The slide can begin with a small slip, while a later move does the real damage.
    const later = costly(own.filter((m) => m.ply >= from && chance(m.ply, who) >= 15)).find((m) => m.loss >= Math.max(15, 1.5 * (worst?.loss ?? 0)))
    if (later) return `${tell(later, `, with ${me.has} move ${later.san}. It was ${verdict(later)}.`)} ${worst ? `Before that, ${worst.san} on move ${number(worst)} had already made things worse.` : `Before that, the game had been slipping away little by little.`} From move ${number(all[from - 1])} on, ${was(who)} clearly worse, ${never}.`.replace(/^On move/, 'The biggest step came on move')
    if (worst) return `${tell(worst, `, with ${me.has} move ${worst.san}. It was ${verdict(worst)}.`)} ${capital(was(who))} clearly worse from move ${number(all[from - 1])} on, ${never}.`.replace(/^On move/, 'It started on move')
    const steps = slide.filter((m) => m.loss >= 4 && m.verdict !== 'best').sort((a, b) => b.loss - a.loss).slice(0, 3).sort((a, b) => a.ply - b.ply)
    return `There was no single big mistake. The game slipped away little by little until move ${number(all[from - 1])}, and from then on ${was(who)} clearly worse.${steps.length ? ` What cost the most on the way ${steps.length === 1 ? 'was' : 'were'} ${list(steps.map(short))}.` : ''}`
  }

  switch (topic) {
    case 'deserved': {
      const spare = (c: Color) => (100 * evals.slice(game.from).filter((_, i) => chance(i + game.from, c) >= 65).length) / (evals.length - game.from)
      const mine = accuracyOf(own) ?? 0, foes = accuracyOf(theirs(other(who))) ?? 0, better = spare(who), worse = spare(other(who))
      const fair = Math.abs(mine - foes) < 3 ? 'Both sides played about equally well' : `${capital(mine > foes ? me.is : foe.is)} played more accurately`
      const long = Math.abs(better - worse) < 10 ? 'neither side was clearly better for much longer than the other' : `${was(better > worse ? who : other(who))} clearly better for more of the game`
      return `${fair}, with ${mine}% against ${foes}%, and ${long}. ${over ? ended() : ''}`.trim()
    }
    case 'lostPiece': {
      const type = (Object.keys(NAMES) as PieceSymbol[]).find((t) => new RegExp(`\\b${NAMES[t]}\\b`).test(low)), h = new Chess(q.startFen), played = game.moves.map((x) => h.move(x))
      // A loss is a capture that was not paid for on the move before or after it.
      const net = (x: (typeof played)[number], i: number) => WORTH[x.captured!] - (played[i - 1]?.captured ? WORTH[played[i - 1].captured!] : 0) - (played[i + 1]?.captured && played[i + 1].to === x.to ? WORTH[x.promotion ?? x.piece] ?? 0 : 0)
      /** Material of this side minus the other's, before a move. */
      const balance = (i: number) => (played[i]?.before ?? h.fen()).split(' ')[0].split('').reduce((a, ch) => a + (WORTH[ch.toLowerCase()] ?? 0) * ((ch === ch.toUpperCase()) === (who === 'w') ? 1 : -1), 0)
      // Won back on another square, or paid for a move or two earlier, it was not lost. A run of captures is followed to its end.
      const least = type === 'p' ? 1 : 2, kept = (i: number) => { const paid = played[i + 1]?.captured, ends = [i + 3, i + 5]; while (played[ends.at(-1)! - 1]?.captured) ends.push(ends.at(-1)! + 2); const later = Math.max(...ends.map((k) => balance(Math.min(k, played.length)))); return !(paid && WORTH[paid] >= WORTH[played[i].captured!]) && balance(i) - balance(i + 1) >= least && [i, i - 1, i - 3].every((k) => balance(Math.max(0, k)) - later >= least) }
      const gone = played.map((x, i) => ({ x, i })).filter(({ x, i }) => x.color !== who && x.captured && i >= game.from && (type ? x.captured === type : WORTH[x.captured] >= 3)
        && net(x, i) >= least && kept(i)).sort((a, b) => net(b.x, b.i) - net(a.x, a.i) || a.i - b.i)[0]
      const name = type ? NAMES[type] : 'piece', free = /\bfor (nothing|free)\b/.test(low), no = free ? 'No. ' : ''
      if (!gone) return type && played.some((x) => x.color !== who && x.captured === type) ? `${no}${capital(me.has)} ${name} was traded, not lost: ${me.is} got about as much for it.` : `${no}${capital(me.is)} did not lose a ${name} for nothing in this game${soFar}.`
      const cause = own.filter((m) => m.ply < gone.i && gone.i - m.ply <= 6 && weak(m)).sort((a, b) => b.loss - a.loss)[0], n = Number(played[gone.i].before.split(' ')[5])
      return `${free && !(winner === who && !cause) ? 'Yes. ' : ''}${capital(foe.is)} took ${me.own} ${NAMES[gone.x.captured!]} with ${gone.x.san} on move ${n}.${cause ? ` It goes back to ${me.own} move ${cause.san} on move ${number(cause)}, ${verdict(cause)}. ${why(cause)}` : ''}${winner === who && !cause ? ` It was not for nothing: ${ended().charAt(0).toLowerCase()}${ended().slice(1)}` : ''}`
    }
    case 'tradedQueens': {
      const could = own.flatMap((m) => { const t = new Chess(m.fenBefore).moves({ verbose: true }).find((x) => x.piece === 'q' && x.captured === 'q'); return t ? [{ m, t }] : [] })
      const best = could.find(({ m, t }) => m.bestUci === t.lan && m.san !== t.san && weak(m)), did = could.find(({ m, t }) => m.san === t.san)
      const kept = /\bke(ep|pt|eping)\b/.test(low), should = kept && /\bshould\b/.test(low)
      if (best) return `${should ? 'No' : 'Yes'}. On move ${number(best.m)}, ${best.t.san} was the best move, and ${me.is} played ${best.m.san} instead, ${verdict(best.m)}.`
      const off = !did && all.find((m) => { const x = new Chess(m.fenBefore).move(m.san); return x.piece === 'q' && x.captured === 'q' })
      if (did && weak(did.m)) return `${should ? 'Yes. ' : ''}${capital(me.is)} traded them with ${did.t.san} on move ${number(did.m)}, which was ${verdict(did.m)}. ${why(did.m)}`
      if (off) return `${capital(foe.is)} traded the queens, with ${off.san} on move ${number(off)}.`
      if (did) return `The queens came off with ${did.t.san} on move ${number(did.m)}. ${could[0] !== did ? `It was possible from move ${number(could[0].m)} on, but nothing was lost by waiting.` : 'That was the first chance to do it.'}`
      return could.length ? `${should ? `${capital(me.is)} did keep them on, and that was fine.` : 'No.'} It was possible on ${could.length === 1 ? 'move' : 'moves'} ${list(could.slice(0, 4).map(({ m }) => String(number(m))))}, but it was not the best move there.` : `${capital(me.is)} never had the chance to take ${foe.own === 'their' && foe.is !== 'your opponent' ? foe.own : `${foe.has}`} queen with ${me.own} queen in this game.`
    }
    case 'ahead': {
      const spots = evals.map((_, i) => i).filter((i) => i >= game.from), top = spots.reduce((a, i) => (chance(i, who) > chance(a, who) ? i : a), game.from)
      const when = top <= game.from ? 'at the start' : `after ${all[top - 1].san} on move ${number(all[top - 1])}`
      if (chance(top, who) < 66) return `${/^\W*when\b/.test(low) ? capital(was(who)) : `No, ${was(who)}`} never clearly better in this game${soFar}.${top > game.from && chance(top, who) > 55 ? ` ${capital(me.has)} best moment was ${when}.` : ''}`
      const gone = own.filter((m) => weak(m) && chance(m.ply, who) >= 66 && chance(m.ply + 1, who) < 66).at(-1), first = spots.find((i) => chance(i, who) >= 66)!
      const since = first <= game.from ? 'from the start' : `from move ${number(all[first - 1])} on`
      const end = winner === who ? ` ${ended()}` : chance(evals.length - 1, who) >= 66 ? (over ? ` At the end, ${stood(evals.length - 1)}.` : ` Right now, ${standing(evals.at(-1)!, q)}.`) : gone ? ` The last time it slipped away was with ${short(gone)}.` : ''
      return `${/^\W*when\b/.test(low) ? '' : 'Yes. '}${capital(was(who))} clearly better for the first time ${since.replace(/^from move (\d+) on$/, 'on move $1').replace('from the start', 'right at the start')}, and stood best ${when}.${end}`
    }
    case 'draw': {
      if (over && !winner) return ended()
      if (winner === who) return `${ended()} That is better than a draw.`
      const last = evals.length - 1
      if (chance(last, who) >= 45) return `Yes. ${over ? `At the end, ${stood(last)}` : `Right now, ${standing(evals[last], q)}`}.`
      const level = own.filter((m) => chance(m.ply, who) >= 45 && chance(m.ply + 1, who) < 45).at(-1)
      if (!level) return `It would have been hard, because ${was(who)} worse the whole game.`
      return `With good moves, yes. ${capital(was(who))} still holding the balance on move ${number(level)}, before ${level.san}.${level.bestSan && level.verdict !== 'best' ? ` ${why(level)}` : ''} After that, ${over ? 'the position never got back to level' : 'it became harder'}.`
    }
    case 'resign': {
      if (game.ending !== 'Resignation' || !winner) return `Nobody resigned in this game. ${ended()}`
      const loser = other(winner), left = chance(evals.length - 1, loser), l = nameFor(loser, q)
      return `When ${l.is} resigned, ${stood(evals.length - 1)}. ${left >= 45 ? 'There was no need to resign yet.' : left >= 15 ? 'It was difficult, but there was still something to play for.' : 'Against good play that could hardly be saved, though playing on costs nothing, and opponents make mistakes too.'}`
    }
    case 'mistakes': {
      if (!slips.length) return `No, ${me.is} made no real mistakes${soFar}. ${capital(me.has)} accuracy ${over ? 'was' : 'is'} ${accuracyOf(own)}%.`
      const [worst, ...rest] = slips
      return `${/^\W*(did|have|has|were|was|do|are)\b/.test(low) ? `Yes, ${me.is}` : capital(me.is)} made ${counts(slips)}${soFar}. ${slips.length > 1 ? `The most costly came on move ${number(worst)}, when ${me.is} played ${worst.san}. It was ${verdict(worst)}. ${why(worst)}` : tell(worst, `, ${me.is} played ${worst.san}.`)}${others(rest, rest.length > 3 ? 'The next most costly were' : rest.length > 1 ? 'The others were' : 'The other was')}`
    }
    case 'biggest': return slips.length ? `${capital(me.has)} biggest mistake${soFar} came on move ${number(slips[0])}, when ${me.is} played ${slips[0].san}. It was ${verdict(slips[0])}. ${why(slips[0])}` : `${capital(me.is)} made no real mistakes${soFar}.`
    case 'losing': return decline()
    case 'why': {
      if (!over) return decline()
      if (!winner) return `${ended()} ${story()}`.replace(/ The game (ended in a draw|was not finished)\.$/, '')
      if (winner === who) { const [m] = costly(theirs(other(who))); return `${ended()}${m ? ` What helped most was ${nameFor(other(who), q).has} ${m.verdict} on move ${number(m)}, ${m.san}. ${why(m)}` : ` ${capital(nameFor(other(who), q).is)} made no big mistake, so it was won step by step.`}` }
      return `${ended()} ${decline()}`
    }
    case 'missed': {
      const drawn = own.find((m) => evals[m.ply + 1].draw && m.loss >= 10 && chance(m.ply, who) > 50)
      if (/\b(check)?mates?\b/.test(low)) {
        const forced = (i: number) => evals[i].mate !== undefined && Math.sign(evals[i].mate!) === (who === 'w' ? 1 : -1) && !new Chess(all[i]?.fenBefore ?? q.startFen).isGameOver()
        const let1 = own.filter((m) => m.bestSan && m.verdict !== 'best' && forced(m.ply) && evals[m.ply + 1].mate === undefined).sort((a, b) => Math.abs(evals[a.ply].mate!) - Math.abs(evals[b.ply].mate!))
        return let1.length ? `Yes. On move ${number(let1[0])}, ${me.is} could have forced checkmate in ${Math.abs(evals[let1[0].ply].mate!)}, starting with ${let1[0].bestSan}, but played ${let1[0].san}.${let1.length > 1 ? ` The same happened on ${let1.length === 2 ? 'move' : 'moves'} ${list(let1.slice(1, 4).sort((a, b) => a.ply - b.ply).map((m) => String(number(m))))}.` : ''}` : `No, ${me.is} did not miss a forced checkmate${soFar}.`
      }
      // Only chances that were let go. A win that took longer was still a win.
      const gone = own.filter((m) => m.bestSan && weak(m) && chance(m.ply, who) >= 66 && chance(m.ply + 1, who) < 66).sort((a, b) => b.loss - a.loss)
      const mates = own.filter((m) => m.bestSan && !gone.includes(m) && m.verdict !== 'best' && evals[m.ply].mate !== undefined && Math.sign(evals[m.ply].mate!) === (who === 'w' ? 1 : -1) && evals[m.ply + 1].mate === undefined && Math.abs(evals[m.ply].mate!) <= 5)
      const mate = mates[0] && `On move ${number(mates[0])}, ${me.is} could have forced checkmate in ${Math.abs(evals[mates[0].ply].mate!)}, starting with ${mates[0].bestSan}.`
      if (drawn && !gone.includes(drawn)) return `Yes. ${capital(was(who))} better on move ${number(drawn)}, before ${drawn.san}. ${why(drawn)}${others(gone, gone.length > 1 ? 'Other chances went with' : 'Another chance went with')}`
      if (!gone.length) return mate ? `${capital(me.is)} never let a winning position slip away${soFar}, but there was a quicker way. ${mate}` : `No, ${me.is} did not let any big chance go${soFar}.${own.some((m) => chance(m.ply, who) >= 66) ? '' : ` ${capital(was(who))} never clearly better.`}`
      const [m, ...rest] = gone, before = standing(evals[m.ply], q)
      const could = evals[m.ply].mate !== undefined ? `${me.is} could have forced checkmate, starting with ${m.bestSan}` : /winning$/.test(before) ? `${was(who)} winning` : `${was(who)} clearly better`
      return `${winner === who && /\b(could|should)\b/.test(low) ? `${ended()} It could have been easier.` : 'Yes.'} On move ${number(m)}, ${could}, but played ${m.san}. ${why(m)}${others(rest, rest.length > 1 ? 'Other chances went with' : 'Another chance went with')}${mate ? ` ${mate}` : ''}`
    }
    case 'phase': {
      const stats = PHASES.map((p) => { const ms = own.filter((m) => phaseOf(m.fenBefore) === p); return { p, ms, n: accuracyOf(ms) ?? 0 } }).filter((x) => x.ms.length >= 3)
      if (stats.length < 2) return stats.length ? `Nearly all of this game was the ${stats[0].p}, so there is nothing to compare it with. ${capital(me.has)} accuracy there was ${stats[0].n}%.` : `${capital(me.is)} made too few moves to compare the parts of the game.`
      const worst = costly(own)[0]
      const sorted = [...stats].sort((a, b) => a.n - b.n), low1 = sorted[0], top = sorted.at(-1)!
      const clock = winner && winner !== who && game.ending === 'Time' && /\bbecause\b/.test(low) ? `${capital(me.is)} lost on time. ` : ''
      if (top.n - low1.n < 4) return `${clock}${capital(me.is)} played every part about equally well: ${list(stats.map((s) => `${s.n}% accuracy in the ${s.p}`))}.${worst && worst.loss >= 10 ? ` The most costly move came in the ${phaseOf(worst.fenBefore)}: ${short(worst)}.` : ''}`
      const wantsBest = /\b(strongest|best|strong)\b/.test(low), pick = wantsBest ? top : low1, rest = stats.filter((s) => s !== pick), bad = costly(pick.ms)
      return `${clock}${capital(me.has)} ${wantsBest ? 'strongest' : 'weakest'} part was the ${pick.p}, with ${pick.n}% accuracy${bad.length ? ` and ${counts(bad)}` : ''} in ${some(pick.ms.length, 'move')}. It was ${list(rest.map((s) => `${s.n}% in the ${s.p}`))}.${bad.length && !wantsBest ? ` The move that cost the most there was ${short(bad[0])}.` : ''}${worst && !wantsBest && worst !== bad[0] && worst.loss >= 20 && phaseOf(worst.fenBefore) !== pick.p ? ` The most costly move of the whole game came in the ${phaseOf(worst.fenBefore)}, though: ${short(worst)}.` : ''}`
    }
    case 'inPhase': {
      const p = (/\bopening\b/.test(low) ? 'opening' : /\bmiddle/.test(low) ? 'middlegame' : 'endgame') as Phase, ms = own.filter((m) => phaseOf(m.fenBefore) === p), bad = costly(ms)
      if (!ms.length) return `This game ${over ? 'never reached' : 'has not reached'} the ${p}.`
      const start = `${capital(me.has)} accuracy in the ${p} was ${accuracyOf(ms)}% over ${some(ms.length, 'move')}.${/\b(was|were) (i|we)\b/.test(low) ? ` After it, ${stood(ms.at(-1)!.ply + 1)}.` : ''}`
      return bad.length ? `${start} ${tell(bad[0])}${others(bad.slice(1), bad.length > 2 ? 'The next ones to look at are' : 'The next one to look at is')}` : `${start} ${capital(me.is)} made no real mistakes there.`
    }
    case 'material': {
      const lead = (fen: string) => fen.split(' ')[0].split('').reduce((a, ch) => a + (WORTH[ch.toLowerCase()] ?? 0) * ((ch === ch.toUpperCase()) === (who === 'w') ? 1 : -1), 0)
      const end = new Chess(q.startFen)
      const leads = [lead(end.fen()), ...game.moves.map((m) => { end.move(m); return lead(end.fen()) })]
      // A lead that lasts one move is only the middle of a trade.
      const most = leads.map((x, i) => Math.min(x, leads[i + 1] ?? x)), top = Math.max(...most), final = leads.at(-1)!, points = (n: number) => some(n, 'point')
      const first = final > 0 ? `${capital(was(who))} still ahead by ${points(final)} of material at the end, but material is only one part of the game.` : top > 0 ? `${capital(was(who))} ahead by ${points(top)} of material on move ${number(all[Math.max(0, most.indexOf(top) - 1)])}, but not at the end.` : `${capital(was(who))} never ahead in material in this game.`
      return over && winner !== who ? `${first} ${ended()} ${decline()}` : over ? `${first} ${ended()}` : `${first} Right now, ${standing(evals.at(-1)!, q)}.`
    }
    case 'best': {
      const good = own.filter((m) => m.verdict === 'best'), punish = good.filter((m) => m.ply > 0 && weak(all[m.ply - 1]) && m.ply - 1 >= game.from).sort((a, b) => all[b.ply - 1].loss - all[a.ply - 1].loss)[0]
      if (!good.length) return `None of ${me.has} moves was Stockfish's first choice${soFar}, but ${some(own.filter((m) => m.verdict === 'good').length, 'of them')} ${own.filter((m) => m.verdict === 'good').length === 1 ? 'was' : 'were'} good.`.replace('of thems', 'of them')
      return `${capital(me.is)} found the best move ${good.length === 1 ? 'once' : `${good.length} times`} in ${some(own.length, 'move')}${soFar}.${punish ? ` The one that mattered most was ${punish.san} on move ${number(punish)}. It was the right answer to ${all[punish.ply - 1].san}, which was ${verdict(all[punish.ply - 1])}.` : ''}`
    }
    case 'learn': {
      const by = new Map<Area, number>(), found = studyGame({ startFen: q.startFen, moves: game.moves, evals, drill: { from: game.from } as GameRecord['drill'] }, who).slips
      for (const s of found) by.set(s.area, (by.get(s.area) ?? 0) + s.loss)
      const [area] = [...by].sort((a, b) => b[1] - a[1])[0] ?? []
      if (!area) return `${capital(me.is)} made no real mistakes, so there is nothing big to fix. Keep playing like this.`
      const clear = found.filter((s) => s.area === area).sort((a, b) => b.loss - a.loss)[0]
      return `The first thing to work on is ${AREAS[area].label.charAt(0).toLowerCase()}${AREAS[area].label.slice(1)}. ${AREAS[area].about} Here is the clearest example. ${tell(all[clear.ply])}`
    }
  }
}
