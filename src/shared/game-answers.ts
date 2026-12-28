// Answers questions about a whole game, such as "Where did I start losing?", from Stockfish's view of every position in it.
// Everything is said by ChessLab itself. The language model has no part in this.
import { Chess, type Color } from 'chess.js'
import { momentOf, type CoachQuestionAsked } from './coach'
import type { GameRecord } from './api'
import type { Ending } from './ending'
import { capital, list, nameFor, other, sansIn, squaresIn, standing, whyBad } from './facts'
import { AREAS, phaseOf, studyGame, type Area, type Phase } from './insights'
import { openingName } from './openings'
import { accuracyOf, reviewGame, turningPoint, winChance, type Evaluation, type ReviewedMove } from './review'

/** The game that a question may be about: all of it, also when the board shows an earlier position. */
export interface WholeGame { moves: string[]; result: '*' | '1-0' | '0-1' | '1/2-1/2'; ending: Ending | null; /** Moves already on the board at the start, which nobody chose. */ from: number }

export type GameTopic = 'mistakes' | 'biggest' | 'losing' | 'missed' | 'phase' | 'inPhase' | 'why' | 'material' | 'turning' | 'story' | 'best' | 'learn' | 'move'
const ONE = /\b(here|there|that|this move|last move|just now|this position|in this)\b(?! (game|match)\b)/
const PIECES = /\b(my|the|a|an|his|her|their) (\w+ )?(queen|rook|bishop|knight|pawn|piece|exchange|tempo)s?\b/
const PART = /\b(opening|middle ?game|end ?game)\b/

/** What a question wants to know about the game as a whole, or null when it is about one move, one position or chess at large. */
export function gameTopic(question: string, finished = true): GameTopic | null {
  const q = question.toLowerCase().replace(/’/g, "'"), has = (r: RegExp) => r.test(q)
  if (has(/\b(on|at|in|with|about|was|is) (my )?move (number )?\d+\b|^\W*move \d+/) && !has(/\bin move \d+ moves\b/)) return 'move'
  if (sansIn(question).length || squaresIn(question).length) return null
  if (has(/\bhow (do|can|should|to) (i |you |we |one |people )?(\w+ )?(avoid|stop|make fewer|reduce|play|get|improve)\b/) && !has(/\b(this|the) game\b/)) return null
  if (has(/\bwhy\b.*\b(los(e|t|ing)|win|won|winning|beat|beaten)\b/) && has(/\b(more|extra|ahead|up|despite|even though|although)\b.*\b(material|pieces|points|pawns?|queen|rook|knight|bishop)\b/)) return 'material'
  if (has(/\b(where|when|what point|which move|how|why)\b.*\b(start(ed)? (to )?(los(e|ing)|go(ing)? wrong|going downhill)|go(es)? (so )?wrong|went (so )?wrong|(lose|lost|throw|threw|blow|blew) (away )?(the|this|my) (game|lead|advantage|win)|lose it|fall apart|fell apart|slip(ped)? away)\b/) && !has(/^\W*why did (i|we) (lose|lost) (the|this) game/)) return 'losing'
  if (has(/\bwhat went wrong\b/) && !has(ONE)) return 'losing'
  if (has(/\bwhy (did|have|do|was|were|am|are)\b.*\b(lose|lost|losing|win|won|beat|beaten)\b/) && !has(PIECES) && !has(/\bwhy (am|are|is)\b|\bwinning\b/) && !has(ONE)) return 'why'
  if (has(/\b(biggest|worst|largest|costliest|most (costly|expensive|important|serious)|main) (\w+ )?(mistake|blunder|error|move|slip|problem)\b/) && !has(ONE)) return 'biggest'
  if (has(/\bmiss(ed|ing)?\b.*\b(win|wins|winning|won|chances?|opportunit\w+|mates?|checkmates?|tactics?|anything|something)\b|\b(could|should) (i|we|white|black|they) have won\b|\b(was|were) (i|we) ever (winning|ahead|better)\b|\bhad (\w+ )?(a )?(win|winning)\b/) && !has(ONE) && !has(/\bwon (my|the|a|an|his|her|their) (?!game)/)) return 'missed'
  if (has(PART)) {
    if (has(/\b(differently|instead|better|should|could|improve|wrong|mistakes?|blunders?|errors?|bad)\b/) && has(/\b(did|have|was|were|went|made|do|my)\b/) && !has(/\bshould (i|we) (play|learn|study|do)\b/)) return 'inPhase'
    if (has(/\b(how (was|were|did|good|well|bad)|was my|did i play)\b/)) return 'inPhase'
  }
  if (has(/\b(which|what) (phase|part|stage)\b|\b(weakest|strongest|worst|best) (phase|part|stage)\b|\bwhere (was|am|were) (i|we) (the )?(weak|strong|worst|best)/)) return 'phase'
  if (has(/\bturning point\b|\b(key|critical|decisive|deciding) (moment|move|mistake)|\bwhat decided\b|\bwhen did (the game|it|things|everything) (change|turn|swing|shift)/)) return 'turning'
  if (has(/\b(any|all|many|which|what|my|the|big|other|more|fewer|make|made|of) (\w+ )?(mistakes|blunders|errors|inaccuracies|slips)\b/) && !has(/\b(common|usual|typical|avoid|beginners?|people|players)\b/)) return 'mistakes'
  // During a game, "did I blunder?" asks about the move just played.
  if (finished && has(/\bdid (i|we|they|white|black|my opponent|you) (\w+ )?(make (a |any )?(mistake|blunder|error)|blunder|go wrong|mess up)\b/) && !has(ONE)) return 'mistakes'
  if (has(/\b(could|should) (i|we) have (done|played) (\w+ )?(differently|better)\b/) && !has(ONE)) return 'biggest'
  if (has(/\bwhat (was|were) my (best|strongest|finest) (moves?|moment)\b|\bwhat did i do (well|right|good)\b|\bbest moves? (of|in) (the|this|my) game\b/)) return 'best'
  if (has(/\b(learn|take ?away|work on|practi[cs]e|improve|focus on|study)\b.*\b(from|after|based on|because of) (this|the|my) (\w+ )?game\b|\bwhat (should|can|do) (i|we) (need to )?(work on|learn|improve|take away)\b(?!.*\bopenings?\b)|\bthe lesson (of|from|here)\b/)) return 'learn'
  if (has(/\b(summar\w*|recap|overview|walk me through|story)\b|\bhow (did i|did we|did (white|black|my opponent)) (play|do|perform)\b|\bhow (well|good|accurate|accurately|bad|badly) (did|was|were) (i|my|we)\b|\bhow was (my|the|this) (game|play)\b|\b(tell me about|explain|go over|what happened in) (the|this|my) (\w+ )?game\b|\bdid i play (well|good|badly|ok|okay)\b/) && !has(ONE)) return 'story'
  return null
}

const COUNTED = ['blunder', 'mistake', 'inaccuracy'] as const
const some = (n: number, one: string) => `${n} ${n === 1 ? one : one === 'inaccuracy' ? 'inaccuracies' : `${one}s`}`
const PHASES: Phase[] = ['opening', 'middlegame', 'endgame']
const WORTH: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 }
const ASK_SIDE = 'Choose which side was yours at the top of the review, so that I can answer that.'

export function answerGame(q: Pick<CoachQuestionAsked, 'startFen' | 'question' | 'color' | 'playing'>, game: WholeGame, evals: Evaluation[], topic = gameTopic(q.question)): string | null {
  if (!topic) return null
  const all = reviewGame(q.startFen, game.moves, evals)
  const sideOf = (m: ReviewedMove) => m.fenBefore.split(' ')[1] as Color
  const number = (m: ReviewedMove) => Number(m.fenBefore.split(' ')[5])
  const over = game.result !== '*' || new Chess(all.at(-1)?.fenBefore ?? q.startFen).isGameOver()
  const low = q.question.toLowerCase().replace(/’/g, "'")

  // Who the question is about. The person, unless it names somebody else.
  const them = /\b(my|the) opponent\b|\b(they|he|she)\b/.test(low) || (q.playing && /\b(did|have|were|was) you\b|\byour (\w+ )?(mistake|blunder|move)/.test(low))
  const named: Color | null = /\bwhite\b/.test(low) && !/\bblack\b/.test(low) ? 'w' : /\bblack\b/.test(low) && !/\bwhite\b/.test(low) ? 'b' : null
  const who = named ?? (q.color ? (them ? other(q.color) : q.color) : null)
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
  if (topic === 'move') {
    const n = Number(/\bmove (?:number )?(\d+)/.exec(low)![1]), both = all.filter((m) => number(m) === n)
    if (!both.length) return `This game ${over ? 'ended before' : 'has not reached'} move ${n}.`
    return (who ? both.filter((m) => sideOf(m) === who) : both).map((m) => {
      const mover = nameFor(sideOf(m), q).is
      return weak(m) ? tell(m) : `${at(m)}, ${mover} played ${m.san}, which was ${m.verdict === 'best' ? 'the best move' : 'a good move'}.`
    }).join(' ') || `${capital(nameFor(who!, q).is)} did not get to make move ${n}.`
  }
  if (topic === 'turning') {
    const t = turningPoint(all.filter((m) => m.ply >= game.from), evals)
    if (!t) return `No single move decided this game${soFar}. ${over ? '' : `Right now, ${standing(evals.at(-1)!, q)}.`}`.trim()
    return `The turning point came on move ${number(all[t.ply])}, when ${nameFor(sideOf(all[t.ply]), q).is} played ${all[t.ply].san}. It was ${verdict(all[t.ply])}. ${why(all[t.ply])} After that, ${stood(t.ply + 1)}.`
  }
  if (topic === 'mistakes' && !who) return (['w', 'b'] as const).map((c) => { const ms = costly(theirs(c)); return ms.length ? `${capital(nameFor(c, q).is)} made ${counts(ms)}, and the most costly was ${short(ms[0])}.` : `${capital(nameFor(c, q).is)} made no real mistakes.` }).join(' ')
  if (topic === 'biggest' && !who) { const [m] = costly(all); return m ? `The biggest mistake of the game came on move ${number(m)}, when ${nameFor(sideOf(m), q).is} played ${m.san}. It was ${verdict(m)}. ${why(m)}` : 'Neither side made a real mistake.' }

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
  if (!who) return ASK_SIDE

  const own = theirs(who), me = nameFor(who, q), slips = costly(own)
  if (!own.length) return `${capital(me.is)} ${me.is === 'you' ? 'have' : 'has'} not made a move yet.`

  /** Where the game got away from a side: the move after which it never recovered. */
  const decline = (): string => {
    const last = evals.length - 1, BAD = 35
    if (chance(last, who) > BAD) {
      const worst = own.filter((m) => chance(m.ply + 1, who) <= BAD).at(-1)
      if (!worst) return `${capital(was(who))} never clearly worse in this game${soFar}.${slips.length ? ` The move that cost the most was ${short(slips[0])}.` : ''}${over && winner && winner !== who ? ` At the end, ${stood(last)}${game.ending === 'Resignation' && chance(last, who) >= 45 ? ', so there was no need to resign yet' : ''}.` : ''}`
      return `${capital(was(who))} in trouble for a while, but got out of it. ${over ? `At the end, ${stood(last)}` : `Right now, ${standing(evals[last], q)}`}.`
    }
    let from = last
    while (from > 0 && chance(from - 1, who) <= BAD) from--
    if (from <= game.from) return `${capital(was(who))} already clearly worse in the position this game started from.`
    // The slide can take several moves, so it is counted from the last time the game was balanced.
    let even = from - 1
    while (even > game.from && chance(even, who) < 45) even--
    const slide = own.filter((m) => m.ply >= even && m.ply < from), worst = costly(slide)[0]
    if (worst) return `${tell(worst, `, with ${me.has} move ${worst.san}. It was ${verdict(worst)}.`)} ${capital(was(who))} clearly worse from move ${number(all[from - 1])} on, and never got back into the game.`.replace(/^On move/, 'It started on move')
    const steps = slide.filter((m) => m.loss >= 4 && m.verdict !== 'best').sort((a, b) => b.loss - a.loss).slice(0, 3).sort((a, b) => a.ply - b.ply)
    return `There was no single big mistake. The game slipped away little by little until move ${number(all[from - 1])}, and from then on ${was(who)} clearly worse.${steps.length ? ` What cost the most on the way ${steps.length === 1 ? 'was' : 'were'} ${list(steps.map(short))}.` : ''}`
  }

  switch (topic) {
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
      // Only chances that were let go. A win that took longer was still a win.
      const gone = own.filter((m) => m.bestSan && weak(m) && chance(m.ply, who) >= 66 && chance(m.ply + 1, who) < 66).sort((a, b) => b.loss - a.loss)
      const mates = own.filter((m) => m.bestSan && !gone.includes(m) && m.verdict !== 'best' && evals[m.ply].mate !== undefined && Math.sign(evals[m.ply].mate!) === (who === 'w' ? 1 : -1) && evals[m.ply + 1].mate === undefined && Math.abs(evals[m.ply].mate!) <= 5)
      const mate = mates[0] && `On move ${number(mates[0])}, ${me.is} could have forced checkmate in ${Math.abs(evals[mates[0].ply].mate!)}, starting with ${mates[0].bestSan}.`
      if (!gone.length) return mate ? `${capital(me.is)} never let a winning position slip away${soFar}, but there was a quicker way. ${mate}` : `No, ${me.is} did not let any big chance go${soFar}.${own.some((m) => chance(m.ply, who) >= 66) ? '' : ` ${capital(was(who))} never clearly better.`}`
      const [m, ...rest] = gone, before = standing(evals[m.ply], q)
      const could = evals[m.ply].mate !== undefined ? `${me.is} could have forced checkmate, starting with ${m.bestSan}` : /winning$/.test(before) ? `${was(who)} winning` : `${was(who)} clearly better`
      return `Yes. On move ${number(m)}, ${could}, but played ${m.san}. ${why(m)}${others(rest, rest.length > 1 ? 'Other chances went with' : 'Another chance went with')}${mate ? ` ${mate}` : ''}`
    }
    case 'phase': {
      const stats = PHASES.map((p) => { const ms = own.filter((m) => phaseOf(m.fenBefore) === p); return { p, ms, n: accuracyOf(ms) ?? 0 } }).filter((x) => x.ms.length >= 3)
      if (stats.length < 2) return stats.length ? `Nearly all of this game was the ${stats[0].p}, so there is nothing to compare it with. ${capital(me.has)} accuracy there was ${stats[0].n}%.` : `${capital(me.is)} made too few moves to compare the parts of the game.`
      const sorted = [...stats].sort((a, b) => a.n - b.n), low1 = sorted[0], top = sorted.at(-1)!
      if (top.n - low1.n < 4) return `${capital(me.is)} played every part about equally well: ${list(stats.map((s) => `${s.n}% accuracy in the ${s.p}`))}.`
      const wantsBest = /\b(strongest|best|strong)\b/.test(low), pick = wantsBest ? top : low1, rest = stats.filter((s) => s !== pick), bad = costly(pick.ms)
      return `${capital(me.has)} ${wantsBest ? 'strongest' : 'weakest'} part was the ${pick.p}, with ${pick.n}% accuracy${bad.length ? ` and ${counts(bad)}` : ''} in ${some(pick.ms.length, 'move')}. It was ${list(rest.map((s) => `${s.n}% in the ${s.p}`))}.${bad.length && !wantsBest ? ` The move that cost the most there was ${short(bad[0])}.` : ''}`
    }
    case 'inPhase': {
      const p = (/\bopening\b/.test(low) ? 'opening' : /\bmiddle/.test(low) ? 'middlegame' : 'endgame') as Phase, ms = own.filter((m) => phaseOf(m.fenBefore) === p), bad = costly(ms)
      if (!ms.length) return `This game ${over ? 'never reached' : 'has not reached'} the ${p}.`
      const start = `${capital(me.has)} accuracy in the ${p} was ${accuracyOf(ms)}% over ${some(ms.length, 'move')}.`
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
