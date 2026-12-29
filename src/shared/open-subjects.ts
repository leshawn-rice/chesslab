// Questions about what a position is like: how safe a king is, weak squares, space and how well the pieces stand. The answers come
// from rules of thumb about the board (structure.ts) and give their reasons, so that the player can see them too. Long-term plans and
// the initiative stay out of reach, and the answer says so.
import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js'
import { NAMES } from './bots'
import { capital, list, nameFor, other, type Company } from './facts'
import { Structure, type Placed } from './structure'
import type { Evaluation } from './review'

/** A move that a question is about, played or only thought of. */
export interface Change { move: Move; tried: boolean }

const OWNER = "(?:my|your|his|her|their|our|(?:the )?(?:white|black)(?:['’]s)?|the|(?:my|the) opponent['’]s)"
const KING = new RegExp([
  `\\b(?:weak\\w*|expos\\w*|unsafe|safer?|safest|vulnerable|danger\\w*|open(?:s|ed)? up)\\b.{0,20}\\b${OWNER} king(?! ?side)\\b`, `\\b(?:${OWNER}|whose|which) king(?! ?side)(?:['’]s)?\\b.{0,20}\\b(?:weak\\w*|expos\\w*|unsafe|safer?|safest|vulnerable|safety|position|in danger)\\b`, '\\bking safety\\b', `\\bworr\\w+ about ${OWNER} king\\b`,
  `\\bweak(?:en\\w*)? ${OWNER} king ?side\\b`, `\\bopen(?:s|ed)? (?:up )?${OWNER} king ?side\\b`
].join('|'), 'i')
const WING = new RegExp(`\\b(?:weak(?:en\\w*)?|open(?:s|ed)?(?: up)?) ${OWNER} queen ?side\\b`, 'i')
const LONG = /\b(?:my|your|the) strategy\b|\blong[- ]term\b|\bstrategic\w*\b|\bwhich (?:side|wing) (?:of the board )?(?:should|do|to)\b/i
const RANKED = /\b(worst|least active|weakest|most passive)(?: placed)? (?:piece|knight|bishop|rook)\b|\b(?:best|most active|strongest)(?: placed)? (?:piece|knight|bishop|rook)\b|\b(?:badly|well|poorly) placed\b|\bbetter pieces\b|\bpieces?\b.{0,12}\b(?:the )?(worst|weakest|least active|not doing (?:anything|much)|doing nothing)\b|\bpiece should i (improve|activate)\b/i
const VERSUS = new RegExp(`\\b(bishop|knight|rook)s? (?:is |are )?(?:better|stronger|worse|weaker) than (${OWNER.replace('|the|', '|the|a|')}) (?:\\w+ )?(bishop|knight|rook)`, 'i')
const BISHOP = /\b(?:good|bad) bishop\b|\bbishop (?:good|bad)\b/i
const SQUARE = /\b([a-h][1-8])(?: square)? (?:a )?(?:weak|hole)\b|\bweak(?:ness)? on ([a-h][1-8])\b/i
const HOLES = /\bweak(?:er|est)? (?:\w+ )?squares?\b|\bholes?\b|\boutposts?\b/i
const WEAKNESS = /\bweakness(?:es)?\b/i
const SPACE = /\b(?:more|less|enough|control\w*|much) space\b|\bspace advantage\b|\bcramped\b/i
const DEVELOPMENT = /\bdevelopment\b|\bdeveloped\b/i
const ACTIVE = /\bactive\b|\bactivity\b/i
const INITIATIVE = /\bthe initiative\b/i
const OPENNESS = /\b(?:is|was) (?:the|this|it an?|this an?) (?:position |game |center )?(?:open|closed)(?: or (?:open|closed))?\b(?! file)/i
const PAWNS = /\bpawn (?:structure|formation|chain|skeleton|island)s?\b|\b(?:my|your|their|his|her) pawns (?:weak|bad|good|ok|okay|broken|healthy)\b|\bpawn on [a-h][1-8] weak\b|\b(?:are|why are) (?:my|your|their|his|her) pawns\b.*\b(?:weak|bad|good|broken|healthy)\b/i
const EITHER = /\b(?:who|whose|which (?:side|king|player)|both|safer|safest)\b/i
/** "Is my king safer than theirs?" */
const THAN = new RegExp(`\\bthan (?:theirs|mine|yours|ours|hers|his|white['’]s|black['’]s|(?:my|the) opponent['’]s|the other(?: one| king)?|${OWNER} king)(?![\\w'’])`, 'i')
/** "Which weak squares can I use?" is about the other side's. */
const USE = /\b(?:use|reach|occupy|exploit|attack|target|get to|go to|land on|jump (?:in)?to|take advantage of)\b|\bfor (?:my|your|their|his|her|our) (?:knight|bishop|rook|queen|piece)s?\b/i
/** Questions about what a move did to the position. */
const DID = /\b(?:weaken\w*|expos(?:e|es|ing)|mak(?:es|ing)|made|(?:did|does|would|will)\b.{0,30}\bmake|open(?:s|ed)? up|open(?:s|ed)? (?:my|your|his|her|their|the)|this move|that move|(?:did|does) (?:this|that|it))\b/i

const have = (who: string) => (who === 'you' || who === 'I' ? 'have' : 'has')
/** "bishops on b5 and g5 and queen on b3". */
const crowd = (ps: Array<{ type: PieceSymbol; square: string }>) => list([...new Set(ps.map((p) => p.type))].map((t) => { const at = ps.filter((p) => p.type === t).map((p) => p.square); return `${NAMES[t]}${at.length > 1 ? 's' : ''} on ${list(at)}` }))
const many = (n: number, one: string) => `${n || 'no'} ${one}${n === 1 ? '' : 's'}`

/** What stands out about the pawns, straight from the board. */
export function pawnFacts(fen: string, v: Company): string {
  const s = new Structure(fen), g = new Chess(fen)
  const side = (c: Color): string[] => {
    const pawns = g.board().flat().filter((p) => p?.type === 'p' && p.color === c).map((p) => p!.square)
    const has = nameFor(c, v).has
    const say = (squares: string[], word: string) => (squares.length ? [`${capital(has)} pawn${squares.length > 1 ? 's' : ''} on ${list(squares.sort())} ${squares.length > 1 ? 'are' : 'is'} ${word}.`] : [])
    return [...say(pawns.filter((p) => s.doubled(p)), 'doubled'), ...say(pawns.filter((p) => s.isolated(p)), `isolated, with no pawn on the files beside ${pawns.filter((p) => s.isolated(p)).length > 1 ? 'them' : 'it'}`), ...say(pawns.filter((p) => s.passed(p)), 'passed')]
  }
  const first = v.color ?? 'w', out = [...side(first), ...side(other(first))]
  return out.length ? `${out.join(' ')} I cannot judge how much that matters here.` : 'Neither side has doubled, isolated or passed pawns. I cannot judge the pawn structure beyond that.'
}

function onePawn(fen: string, square: string, v: Company): string {
  const s = new Structure(fen), p = s.game.get(square as Square)
  if (p?.type !== 'p') return `There is no pawn on ${square}.`
  const is = [...(s.doubled(square) ? ['doubled'] : []), ...(s.isolated(square) ? ['isolated, with no pawn on the files beside it'] : []), ...(s.passed(square) ? ['passed'] : [])]
  return `${capital(nameFor(p.color, v).has)} pawn on ${square} is ${is.length ? list(is) : 'not doubled, isolated or passed'}. I cannot judge the pawn beyond that.`
}

/** What speaks against a king's safety, each with a key, so that two positions can be compared. */
function kingWorries(s: Structure, c: Color, v: Company): Array<[string, string]> {
  const k = s.around(c), foe = nameFor(other(c), v), out: Array<[string, string]> = []
  if (k.walked) out.push(['walked', 'It has left its first two rows.'])
  if (k.bare.length) out.push([`bare ${k.bare.join('')}`, `It has no pawn close in front of it on the ${list(k.bare.map((f) => `${f}-`))}file${k.bare.length > 1 ? 's' : ''}.`])
  for (const { file: f, by } of k.lines) { out.push([`line ${f}`, `${capital(foe.has)} ${NAMES[by.type]} on ${by.square} looks down the ${f}-file.`]) }
  if (k.hunters.length > 1) out.push([`hunters ${k.hunters.map((p) => p.type).sort().join('')}`, `${capital(foe.has)} ${crowd(k.hunters)} attack squares near it.`])
  if (k.loose.length) out.push([`loose ${k.loose.join('')}`, `Only the king guards ${list([...k.loose].sort())}, and ${foe.is} ${foe.is === 'I' || foe.is === 'you' ? 'attack' : 'attacks'} ${k.loose.length > 1 ? 'them' : 'it'} more than once.`])
  return out
}
function kingSafety(fen: string, c: Color, v: Company, score?: Evaluation | null): string {
  const s = new Structure(fen), k = s.around(c), foe = nameFor(other(c), v), its = `${capital(nameFor(c, v).has)} king on ${k.square}`
  // The rules of thumb count for nothing when Stockfish sees the end.
  if (score?.mate !== undefined && (score.mate > 0) !== (c === 'w')) return `${its} is in serious danger, because ${foe.is} can force checkmate.`
  if (k.few) return `${its} has little to fear from an attack, because ${foe.is} ${have(foe.is)} few pieces left.`
  const worries = kingWorries(s, c, v).map(([, w]) => w)
  if (k.danger >= 4) return `${its} looks exposed. ${worries.join(' ')}`
  if (k.danger >= 2) return `${its} could be safer. ${worries.join(' ')}`
  const cover = k.shield.length ? `The pawn${k.shield.length > 1 ? 's' : ''} on ${list([...k.shield].sort())} cover${k.shield.length > 1 ? '' : 's'} it.` : ''
  return `${its} looks fairly safe.${cover ? ` ${cover}` : ''}`
}
/** What a move changed around a king. */
function kingChange(fen: string, c: Color, v: Company, move: Move, score?: Evaluation | null): string {
  const was = new Structure(move.before), now = new Structure(move.after), old = new Set(kingWorries(was, c, v).map(([key]) => key)), more = now.around(c).danger - was.around(c).danger
  const has = nameFor(c, v).has, fresh = kingWorries(now, c, v).filter(([key]) => !old.has(key)).map(([, w]) => w)
  // Later moves may have changed everything the reasons are about.
  if (move.after !== fen) return `${move.san} ${more > 0.5 ? `made ${has} king less safe` : more < -0.5 ? `made ${has} king safer` : `changed little about the safety of ${has} king`}. This is how it stands now: ${kingSafety(fen, c, v, score)}`
  if (now.around(c).few || (score?.mate !== undefined && (score.mate > 0) !== (c === 'w'))) return kingSafety(fen, c, v, score)
  if (more > 0.5 && fresh.length) return `${move.san} makes ${has} king less safe. ${fresh.join(' ')}`
  const { danger, guards } = now.around(c), safety = kingSafety(fen, c, v)
  if (more > 0.5) return `${move.san} makes ${has} king a little less safe. ${guards < was.around(c).guards ? `Fewer of ${nameFor(c, v).own} pieces guard the squares around it. ` : ''}${safety}`
  if (more < -0.5 && danger >= 2) return `${move.san} makes ${has} king a little safer, but it ${danger >= 4 ? 'still looks exposed' : 'could still be safer'}. ${kingWorries(now, c, v).map(([, w]) => w).join(' ')}`
  return `${move.san} ${more < -0.5 ? `makes ${has} king safer` : `changes little about the safety of ${has} king`}. ${safety}`
}

function holes(fen: string, c: Color, v: Company, only?: string): string {
  const s = new Structure(fen), me = nameFor(c, v), foe = nameFor(other(c), v), found = s.holes(c).filter((h) => !only || h.square === only).slice(0, 3)
  if (!found.length) return `I see no weak square on ${me.has} third or fourth row that ${foe.has} pieces could use.`
  const squares = found.map((h) => h.square), one = squares.length === 1
  const extra = found.flatMap((h) => (h.by ? [`${capital(foe.has)} ${NAMES[h.by.type]} already stands on ${h.square}.`] : [])), covered = found.filter((h) => !h.by && h.pawn).map((h) => h.square)
  if (covered.length) extra.push(`${capital(foe.has)} pawns protect ${list(covered)}, so a piece would stand well there.`)
  return `${one ? `${squares[0]} is` : `${list(squares)} are`} weak for ${me.to}, because no pawn of ${v.color === null ? me.has : me.is === 'you' ? 'yours' : me.is === 'I' ? 'mine' : 'theirs'} can protect ${one ? 'it' : 'them'} anymore.${extra.length ? ` ${extra.join(' ')}` : ''}`
}
/** Whether one square is weak, for the side whose half it is in. */
function oneSquare(fen: string, square: string, v: Company): string {
  const s = new Structure(fen), row = Number(square[1]), c: Color = row <= 4 ? 'w' : 'b', me = nameFor(c, v), far = c === 'w' ? row : 9 - row
  if (s.holes(c).some((h) => h.square === square)) return `Yes. ${holes(fen, c, v, square)}`
  const on = s.game.get(square as Square)
  if (on?.type === 'p' && on.color !== c) return `No piece can use ${square} while ${nameFor(other(c), v).has} pawn stands on it.`
  if (far < 3) return `${square} is so close to ${me.has} own side that pieces protect it, not pawns, so I cannot call it weak or strong.`
  if (!s.outpost(square, other(c))) return s.coverable(square, c) ? `No. ${capital(me.has)} pawns can still protect ${square}.` : `It can become weak. No pawn can protect ${square} for ${me.to} just by moving forward, because other pawns are in the way.`
  if (on?.type === 'p') return `${capital(me.has)} pawn on ${square} can be a weakness, because no other pawn can protect it anymore. Pieces have to do that.`
  const foe = nameFor(other(c), v), weak = `Yes. ${square} is weak for ${me.to}, because no pawn of ${v.color === null ? me.has : me.is === 'you' ? 'yours' : me.is === 'I' ? 'mine' : 'theirs'} can protect it anymore.`
  if (on && on.color !== c) return `${weak} ${capital(foe.has)} ${NAMES[on.type]} already stands on ${square}.`
  const users = s.game.attackers(square as Square, other(c)).map((q) => ({ type: s.game.get(q)!.type, square: q })).filter((p) => 'pnb'.includes(p.type))
  if (users.length) return `${weak} ${capital(foe.has)} ${crowd(users)} ${users.length > 1 ? 'attack' : 'attacks'} it.`
  return `Not at the moment. No pawn can protect ${square} for ${me.to} anymore, but none of ${foe.has} pawns, knights and bishops attacks it.`
}

function space(fen: string, v: Company): string {
  const s = new Structure(fen), c = v.color ?? 'w', [a, b] = [c, other(c)], [me, foe] = [nameFor(a, v), nameFor(b, v)], [x, y] = [s.space(a), s.space(b)]
  if (s.force('w') + s.force('b') <= 20) return 'With so few pieces left, space matters little.'
  const ahead = x - y >= 5 ? me : y - x >= 5 ? foe : null
  const pawns = ahead ? s.forward(ahead === me ? a : b).sort() : []
  if (!x && !y) return 'Both sides have the same space.'
  return `${ahead ? `${capital(ahead.is)} ${have(ahead.is)} more space` : 'Both sides have about the same space'}. Leaving out the queens, ${me.has} pieces and pawns attack ${many(x, 'square')} in the other half of the board, and ${foe.has} attack ${y || 'none'}.${pawns.length ? ` ${capital(ahead!.has)} pawn${pawns.length > 1 ? 's' : ''} on ${list(pawns)} ${pawns.length > 1 ? 'have' : 'has'} crossed the middle.` : ''}`
}

function development(fen: string, v: Company): string {
  const s = new Structure(fen), c = v.color ?? 'w'
  const say = (x: Color) => { const m = s.minors(x), who = nameFor(x, v); return !m.all.length ? `${capital(who.is)} ${have(who.is)} no knights or bishops left.` : `${capital(who.is)} ${have(who.is)} ${m.home.length && m.all.length === 1 ? `${who.own} one knight or bishop still on its starting square` : m.home.length ? `${m.all.length - m.home.length || 'none'} of ${who.own} ${many(m.all.length, 'knight and bishop').replace('knight and bishops', 'knights and bishops')} off their starting squares` : m.all.length > 1 ? `all ${who.own} knights and bishops off their starting squares` : `${who.own} one knight or bishop off its starting square`}.` }
  return `${say(c)} ${say(other(c))}`
}

const verdict = (p: Placed) => (p.score <= -2 ? (p.home ? 'not in the game yet' : 'badly placed') : p.score >= 1.5 ? 'well placed' : 'placed neither well nor badly')
/** One piece, with the reasons on the side of the verdict. */
function onePiece(s: Structure, p: Placed, c: Color, v: Company): string {
  const why = p.score <= -2 ? p.bad : p.score >= 1.5 ? p.good : [...p.good, ...p.bad]
  const reach = p.reach ? `it reaches ${p.score <= -2 && p.reach < 5 ? 'only ' : ''}${many(p.reach, 'square')} that no enemy pawn guards` : 'every square it could go to is blocked or guarded by a pawn'
  return `${capital(nameFor(c, v).has)} ${NAMES[p.type]} on ${p.square} is ${verdict(p)}: ${list([...why, reach])}.${s.stuck(p.square) ? ' It cannot move right now, because it is pinned.' : ''}`
}
/** Rooks get into the game last, so they count only when at most one knight or bishop is still at home. */
const ranked = (s: Structure, c: Color, types = 'nbr') => s.pieces(c, types.length > 1 && s.minors(c).home.length > 1 ? 'nb' : types).sort((a, b) => a.score - b.score)
/** The pieces a verdict on the whole side is about, in words. */
const group = (ps: Placed[]) => { const names = (['n', 'b', 'r'] as const).filter((t) => ps.some((p) => p.type === t)).map((t) => `${NAMES[t]}s`); return list(names) }
const nothing = (who: { is: string }, types: string) => `${capital(who.is)} ${have(who.is)} no ${types.length > 1 ? 'knight, bishop or rook' : NAMES[types as PieceSymbol]} to judge.`
function worst(s: Structure, c: Color, v: Company, types: string): string {
  const all = ranked(s, c, types), who = nameFor(c, v)
  if (!all.length) return nothing(who, types)
  if (all[0].score <= -2 || all.length === 1) return onePiece(s, all[0], c, v)
  const least = Math.min(...all.map((p) => p.reach)), low = all.filter((p) => p.reach === least)
  return `None of ${who.has} ${group(all)} is badly placed.${low.length === 1 ? ` The ${NAMES[low[0].type]} on ${low[0].square} has the least to do: it reaches ${many(least, 'square')} that no enemy pawn guards.` : ''}`
}
function best(s: Structure, c: Color, v: Company, types: string): string {
  const all = ranked(s, c, types), p = all.at(-1), who = nameFor(c, v)
  if (!p) return nothing(who, types)
  return p.score < 1.5 && all.length > 1 ? `None of ${who.has} ${group(all)} stands out as well placed.` : onePiece(s, p, c, v)
}
function activity(s: Structure, v: Company): string {
  const c = v.color ?? 'w', sum = (x: Color) => s.pieces(x).reduce((n, p) => n + p.reach, 0), [x, y] = [sum(c), sum(other(c))], [me, foe] = [nameFor(c, v), nameFor(other(c), v)]
  const ahead = x - y >= 7 ? me : y - x >= 7 ? foe : null
  return `${ahead ? `${capital(ahead.has)} pieces are more active` : 'Both sides have about equally active pieces'}. Added up, ${me.has} knights, bishops and rooks reach ${many(x, 'square')} that no enemy pawn guards, and ${foe.has} reach ${y || 'none'}.`
}

/** Whether a question is about how safe a king is. */
export const asksKing = (question: string) => { const text = question.replace(/’/g, "'"); return KING.test(text) && !/\bsafe (?:for \w+ )?to\b/i.test(text) }
/** What to say first when a question is about what the position is like, or null. The score is Stockfish's, for the position that the answer is about. */
export function openSubject(question: string, now: string, v: Company, change?: Change | null, score?: Evaluation | null): string | null {
  const said = judged(question, change?.tried ? change.move.after : now, v, change, score)
  return said && change?.tried && !said.startsWith(change.move.san) ? `After ${change.move.san}: ${said}` : said
}
function judged(question: string, fen: string, v: Company, change?: Change | null, score?: Evaluation | null): string | null {
  const text = question.replace(/’/g, "'"), g = new Chess(fen), s = new Structure(fen), has = (r: RegExp) => r.test(text)
  const me = v.color ?? (change && (change.tried || has(DID)) ? change.move.color : g.turn()), foe = other(me)
  const pawn = /\bpawn on ([a-h][1-8]) weak\b/i.exec(text)
  if (pawn) return onePawn(fen, pawn[1].toLowerCase(), v)
  if (has(PAWNS)) return pawnFacts(fen, v)
  if (has(LONG)) return 'I cannot work out long-term plans. I only see the best next move.'
  if (g.isGameOver()) return null
  /** Whose king or piece it is. In a review "your" is anybody's. */
  const whose = (word: string | undefined): Color | null => {
    const w = word?.toLowerCase() ?? ''
    return /^(?:my|our|i|we)$/.test(w) ? me : /^white/.test(w) ? 'w' : /^black/.test(w) ? 'b' : /^(?:their|his|her|they|he|she)$|opponent/.test(w) || (/^(?:your|you)$/.test(w) && v.playing) ? foe : null
  }
  const named = (what: string, where = text) => whose(new RegExp(`\\b(my opponent's|the opponent's|my opponent|the opponent|my|our|your|their|his|her|white's|black's|white|black) (?:(?!(?:my|our|your|their|his|her|white|black)\\b)\\w+ ){0,2}?${what}`, 'i').exec(where)?.[1])
  const owner = named('(?:king|pieces?|knights?|bishops?|rooks?|squares?|weakness\\w*|holes?|outposts?|position)') ?? whose(/\b(?:do|does|is|are|am|can|could|should) (i|we|you|they|he|she|white|black|(?:my|the) opponent)\b/i.exec(text)?.[1])
  const kind = (/\b(knight|bishop|rook)/i.exec(text)?.[1].toLowerCase() ?? '') as string, types = kind ? (kind === 'knight' ? 'n' : kind[0]) : 'nbr'

  const twoKings = () => {
    const [x, y] = [s.around(me), s.around(foe)], mated = score?.mate === undefined ? null : score.mate > 0 ? 'b' : 'w'
    const safer = mated ? other(mated) : x.few || y.few || Math.abs(x.danger - y.danger) < 2 ? null : x.danger < y.danger ? me : foe
    return `${safer ? `${capital(nameFor(safer, v).has)} king is safer. ` : x.few || y.few ? '' : 'Neither king is clearly safer. '}${kingSafety(fen, me, v, score)} ${kingSafety(fen, foe, v, score)}`
  }
  if (asksKing(text)) {
    if (has(THAN) || (!owner && !change?.tried && has(EITHER))) return twoKings()
    if (change && (change.tried || has(DID))) return kingChange(fen, owner ?? me, v, change.move, score)
    return kingSafety(fen, owner ?? me, v, score)
  }
  const square = SQUARE.exec(text)
  if (square) return oneSquare(fen, (square[1] ?? square[2]).toLowerCase(), v)
  if (has(WING) || has(WEAKNESS)) return `${holes(fen, owner ?? me, v)} ${pawnFacts(fen, v)}`
  if (has(HOLES)) {
    // An outpost is a weak square in the other side's half.
    if (has(/\boutposts?\b/i)) return holes(fen, other(owner ?? me), v)
    if (has(USE)) {
      const user = named('(?:pieces?|knights?|bishops?|rooks?|queens?)') ?? whose(/\b(?:can|could|should|do|does) (i|we|you|they|he|she|white|black|(?:my|the) opponent)\b/i.exec(text)?.[1] ?? /\b(i|we|you|they|he|she|white|black|(?:my|the) opponent) (?:can|could|should|might)\b/i.exec(text)?.[1])
      return holes(fen, other(user ?? me), v)
    }
    return owner || !has(EITHER) ? holes(fen, owner ?? me, v) : `${holes(fen, me, v)} ${holes(fen, foe, v)}`
  }
  const versus = VERSUS.exec(text)
  if (versus) {
    const type = (w: string) => (w.toLowerCase() === 'knight' ? 'n' : w[0].toLowerCase())
    const first = named('(?:knights?|bishops?|rooks?)', text.slice(0, versus.index + versus[1].length)), second = whose(versus[2])
    const c = first ?? (second ? other(second) : me), d = second ?? other(c)
    if (c === d && type(versus[1]) === type(versus[3])) return s.pieces(c, type(versus[1])).map((p) => onePiece(s, p, c, v)).join(' ') || nothing(nameFor(c, v), type(versus[1]))
    const mine = s.pieces(c, type(versus[1])), theirs = s.pieces(d, type(versus[3]))
    if (!mine.length || !theirs.length) { const none = mine.length ? d : c; return `${capital(nameFor(none, v).is)} ${have(nameFor(none, v).is)} no ${(mine.length ? versus[3] : versus[1]).toLowerCase()}.` }
    const told = [...mine.map((p) => onePiece(s, p, c, v)), ...theirs.map((p) => onePiece(s, p, d, v))].join(' ')
    if (mine.length > 1 || theirs.length > 1) return told
    const gap = mine[0].score - theirs[0].score, up = gap > 0
    return `${Math.abs(gap) < 1.5 ? 'They stand about equally well.' : `${capital(nameFor(up ? c : d, v).has)} ${NAMES[(up ? mine : theirs)[0].type]} stands better.`} ${told}`
  }
  if (has(BISHOP)) {
    const shade = /\b(light|dark)\b/i.exec(text)?.[1].toLowerCase(), all = s.pieces(owner ?? me, 'b').filter((p) => !shade || s.game.squareColor(p.square as Square) === shade), at = /\b[a-h][1-8]\b/i.exec(text)?.[0].toLowerCase(), some = all.filter((p) => p.square === at)
    return all.length ? (some.length ? some : all).map((p) => onePiece(s, p, owner ?? me, v)).join(' ') : `${capital(nameFor(owner ?? me, v).is)} ${have(nameFor(owner ?? me, v).is)} no bishop.`
  }
  const rank = RANKED.exec(text), unrated = kind ? null : /\b(queen|king)s?\b(?! ?side)|\b(pawn)s?\b/i.exec(text)
  if (unrated && (rank || has(ACTIVE))) return `I cannot judge how well a ${(unrated[1] ?? unrated[2]).toLowerCase()} stands. I do that for knights, bishops and rooks.`
  if (rank) {
    if (/better pieces/i.test(rank[0])) return activity(s, v)
    if (/placed$/i.test(rank[0])) {
      const at = /\b[a-h][1-8]\b/i.exec(text)?.[0].toLowerCase(), all = s.pieces(owner ?? me, types), some = all.filter((p) => p.square === at)
      const gone = new RegExp(`\\b${kind} (?:on )?([a-h][1-8])\\b`, 'i').exec(text)?.[1].toLowerCase()
      if (kind && all.length) return (gone && !some.length ? `${capital(nameFor(owner ?? me, v).is)} ${have(nameFor(owner ?? me, v).is)} no ${kind} on ${gone}. ` : '') + (some.length ? some : all).map((p) => onePiece(s, p, owner ?? me, v)).join(' ')
      return /^well/i.test(rank[0]) ? best(s, owner ?? me, v, types) : worst(s, owner ?? me, v, types)
    }
    return (rank[1] || rank[2] || rank[3] ? worst : best)(s, owner ?? me, v, types)
  }
  if (has(SPACE)) return space(fen, v)
  if (has(DEVELOPMENT)) return development(fen, v)
  if (has(INITIATIVE)) return 'I cannot judge who has the initiative.'
  if (has(ACTIVE)) return kind && s.pieces(owner ?? me, types).length ? s.pieces(owner ?? me, types).map((p) => onePiece(s, p, owner ?? me, v)).join(' ') : activity(s, v)
  if (has(OPENNESS)) return { open: 'The position is open, because few pawns stand in the way of the pieces.', closed: 'The position is closed, because the pawns in the middle block each other.', between: 'The position is neither open nor closed.' }[s.openness()]
  return null
}
