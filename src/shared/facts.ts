// What the coach knows about a move, from the rules and Stockfish. The language model only rephrases it,
// and `staysTrue` checks the result against the same facts.
import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js'
import { NAMES } from './bots'
import { gainOf } from './exchange'
import { CHECKMATE, isWeak, type Evaluation, type Label } from './review'

export { gainOf }
import { rolesHold } from './roles'
import { newWords, sweeping } from './words'

/** Who the coach is talking to: the player's side, or null for a game between two other people, and whether the coach is the opponent. */
export interface Company { color: Color | null; playing: boolean; /** The other side is called White or Black instead of "your opponent". */ colors?: boolean }
/** The mover, as the coach would call them. */
export interface Naming { is: string; has: string; to: string; /** For their own things, once they have been named. */ own: string }

const WORTH: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }
export const other = (c: Color): Color => (c === 'w' ? 'b' : 'w')
export const nameFor = (c: Color, v: Company): Naming => v.color === null ? (c === 'w' ? { is: 'White', has: "White's", to: 'White', own: "White's" } : { is: 'Black', has: "Black's", to: 'Black', own: "Black's" })
  : c === v.color ? { is: 'you', has: 'your', to: 'you', own: 'your' } : v.playing ? { is: 'I', has: 'my', to: 'me', own: 'my' } : v.colors ? { ...nameFor(c, { color: null, playing: false }), own: 'their' } : { is: 'your opponent', has: "your opponent's", to: 'your opponent', own: 'their' }
/** Models say "your opponent" by themselves. Where the sides are called by their colors, this puts the color there. */
export const byColor = (text: string, v: Company) => (v.colors && v.color && !v.playing ? text.replace(/\b(?:your|the) opponent\b/gi, nameFor(other(v.color), v).is) : text)
export const list = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`)
export const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

const at = (sq: string): [number, number] => [sq.charCodeAt(0) - 97, Number(sq[1]) - 1]
const named = ([x, y]: [number, number]) => `${String.fromCharCode(97 + x)}${y + 1}` as Square
const inside = ([x, y]: [number, number]) => x >= 0 && x < 8 && y >= 0 && y < 8
export const between = (a: string, b: string, sq: string): boolean => {
  const [ax, ay] = at(a), [bx, by] = at(b), dx = bx - ax, dy = by - ay
  if (dx && dy && Math.abs(dx) !== Math.abs(dy)) return false
  for (let i = 1; i < Math.max(Math.abs(dx), Math.abs(dy)); i++) if (named([ax + Math.sign(dx) * i, ay + Math.sign(dy) * i]) === sq) return true
  return false
}
/** The same position with the other side to move, or null when that cannot be. */
export function passed(fen: string): Chess | null {
  const [board, turn, castling, , half, full] = fen.split(' ')
  try { const g = new Chess([board, turn === 'w' ? 'b' : 'w', castling, '-', half, full].join(' ')); return new Chess(fen).inCheck() ? null : g } catch { return null }
}

const winning = new Map<string, Move[]>()
/** The best thing the side to move can win by taking, on one square or anywhere. Remembers a few positions, because one comment asks about the same ones many times. */
export const threatOn = (g: Chess, sq?: string): Move | null => {
  const fen = g.fen()
  let wins = winning.get(fen)
  if (!wins) {
    wins = g.moves({ verbose: true }).filter((m) => m.captured).map((m) => ({ m, gain: gainOf(fen, m) })).filter((x) => x.gain > 0).sort((a, b) => b.gain - a.gain).map((x) => x.m)
    if (winning.size > 50) winning.clear()
    winning.set(fen, wins)
  }
  return wins.find((m) => !sq || m.to === sq) ?? null
}

/** A capture in words: what is taken, whose it is, and what it costs. `after` is the move before it: taking something back is not winning it for free. */
export function takes(fen: string, m: Move, v: Company, form: 'takes' | 'taking' = 'takes', after?: Move | null): string {
  const gain = gainOf(fen, m)
  const lostFirst = after?.captured && after.to === m.to ? after.captured : null
  const price = lostFirst && gain - WORTH[lostFirst] < 1 ? ' in return' : lostFirst && gain === WORTH[m.captured!] ? ` for a ${NAMES[lostFirst]}` : gain === WORTH[m.captured!] ? ' for free' : gain > 0 ? ` for ${nameFor(m.color, v).has} ${NAMES[m.promotion ?? m.piece]}` : ''
  // En passant takes a pawn that is not on the square the move goes to.
  return `${form} ${nameFor(other(m.color), v).has} ${NAMES[m.captured!]} ${m.isEnPassant() ? 'in passing' : `on ${m.to}`}${price}`
}

/** What a move does, from the rules. */
export function ideasOf(fen: string, san: string, v: Company, after?: Move | null): string[] {
  const g = new Chess(fen)
  const m = g.move(san)
  if (g.isCheckmate()) return ['is checkmate']
  // These also stand in sentences that do not name the mover, as in "It brings Black's knight into the game."
  const mover = nameFor(m.color, v), mine = v.colors ? mover.has : mover.own, foe = other(m.color), theirs = nameFor(foe, v).has
  const out: string[] = []
  if (m.isKingsideCastle() || m.isQueensideCastle()) out.push(`gets ${mine} king to safety`)
  if (m.captured) out.push(takes(fen, m, v, 'takes', after))
  if (m.promotion) out.push(`makes a new ${NAMES[m.promotion]}`)
  if (g.isCheck()) out.push(`puts ${theirs} king in check`)
  const piece = m.promotion ?? m.piece
  // Out of danger: it could be won where it stood, and cannot where it went.
  const free = passed(fen)
  if (!m.captured && m.piece !== 'k' && m.piece !== 'p' && free && threatOn(free, m.from) && !threatOn(g, m.to)) out.push(`moves ${mine} ${NAMES[m.piece]} out of danger`)
  const targets = g.board().flat().filter((p) => p && p.color === foe && p.type !== 'k' && g.attackers(p.square, m.color).includes(m.to)
    && (WORTH[p.type] > WORTH[piece] || !g.attackers(p.square, foe).length))
  if (targets.length) out.push(`attacks ${theirs} ${targets.map((p) => `${NAMES[p!.type]} on ${p!.square}`).join(' and ')}`)
  if (piece === 'b' || piece === 'r' || piece === 'q') {
    const [x, y] = at(m.to)
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      if (piece === 'b' ? !dx || !dy : piece === 'r' && dx && dy) continue
      const seen = []
      for (let i = 1; inside([x + dx * i, y + dy * i]) && seen.length < 2; i++) { const p = g.get(named([x + dx * i, y + dy * i])); if (p) seen.push({ ...p, square: named([x + dx * i, y + dy * i]) }) }
      const [front, back] = seen
      if (front && back && front.color === foe && back.color === foe && front.type !== 'k' && front.type !== 'p' && (back.type === 'k' || WORTH[back.type] > Math.max(WORTH[front.type], WORTH[piece]))) out.push(`pins ${theirs} ${NAMES[front.type]} on ${front.square} to ${theirs} ${NAMES[back.type]}`)
    }
  }
  // A check limits the replies, so a piece that cannot be taken right after it is not protected by that.
  const saved = free && !g.isCheck() && g.board().flat().find((p) => p && p.color === m.color && p.type !== 'k' && p.square !== m.to && threatOn(free, p.square) && !threatOn(g, p.square))
  if (saved) {
    // Taking the attacker helps, too, but the piece that took does not have to protect anything from there.
    const removed = m.captured && new Chess(fen).attackers(saved.square, foe).includes(m.to) && !g.attackers(saved.square, m.color).includes(m.to)
    out.push(`${!removed ? 'protects' : g.attackers(saved.square, foe).length ? 'removes an attacker of' : 'removes the attacker of'} ${mine} ${NAMES[saved.type]} on ${saved.square}`)
  }
  // After the opening, "brings a piece into the game" no longer fits.
  if (Number(fen.split(' ')[5] ?? 1) <= 20 && (m.piece === 'n' || m.piece === 'b') && m.from[1] === (m.color === 'w' ? '1' : '8') && m.to[1] !== m.from[1]) out.push(`brings ${mine} ${NAMES[m.piece]} into the game`)
  if (m.piece === 'p' && ['d4', 'e4', 'd5', 'e5'].includes(m.to)) out.push('takes space in the center')
  return out
}

const lead = (e: Evaluation) => (e.mate !== undefined ? Math.sign(e.mate) * 2000 : e.cp)
/** An engine score as the coach would say it. */
export function standing(e: Evaluation, v: Company): string {
  const c: Color = lead(e) > 0 ? 'w' : 'b'
  const { is } = nameFor(c, v)
  const be = is === 'you' ? 'are' : is === 'I' ? 'am' : 'is'
  if (Math.abs(e.cp) === CHECKMATE) return `${is} won by checkmate`
  if (e.mate !== undefined) return `${is} can force checkmate`
  const by = Math.abs(e.cp)
  return by < 60 ? 'the position is about equal' : by < 180 ? `${is} ${be} a little better` : by < 450 ? `${is} ${be} clearly better` : `${is} ${be} winning`
}

/** What went wrong with a move that was not good: how it can be answered, and what the better move does. */
export function whyBad(m: { fenBefore: string; fenAfter: string; san: string; color: Color; label?: Label; bestSan: string | null; reply: string | null; came?: Move | null; was: Evaluation; now: Evaluation }, v: Company): string[] {
  const out: string[] = []
  const me = nameFor(m.color, v), foe = other(m.color), them = nameFor(foe, v)
  const before = new Chess(m.fenBefore), moved = before.move(m.san)
  const g = new Chess(m.fenAfter)
  const reply = m.reply ? g.moves({ verbose: true }).find((x) => x.san === m.reply) ?? null : null
  const matedBy = m.now.mate !== undefined && Math.sign(m.now.mate) === (foe === 'w' ? 1 : -1)
  let lost: { square: string; gain: number } | null = null
  if (m.now.draw) out.push(reply ? `That lets ${them.to} play ${reply.san}. The same position then comes up for the third time, so the game is a draw.` : 'The same position came up for the third time, so the game is a draw.')
  else if (reply?.san.endsWith('#')) out.push(`That lets ${them.to} play ${reply.san}, which is checkmate.`)
  else if (matedBy) out.push(`That lets ${them.to} force checkmate${reply ? `, starting with ${reply.san}` : ''}.`)
  else if (reply?.captured) {
    const gain = gainOf(m.fenAfter, reply)
    if (gain > 0) {
      lost = { square: reply.to, gain }
      const taken = NAMES[reply.captured]
      if (reply.to !== moved.to && between(reply.from, reply.to, moved.from)) out.push(`${capital(me.has)} ${NAMES[moved.piece]} was shielding ${me.own} ${taken} on ${reply.to} from ${them.has} ${NAMES[reply.piece]} on ${reply.from}.`)
      else if (reply.to !== moved.to) { const free = passed(m.fenBefore); if (free && threatOn(free, reply.to)) out.push(`${capital(me.has)} ${taken} on ${reply.to} was already under attack.`) }
    }
    out.push(`That lets ${them.to} play ${reply.san}, ${takes(m.fenAfter, reply, v, 'taking', moved)}.`)
  } else if (reply) {
    const ideas = ideasOf(m.fenAfter, reply.san, v, moved).slice(0, 2)
    if (ideas.length) out.push(`The strongest answer is ${reply.san}, which ${list(ideas)}.`)
  }
  if (m.bestSan) {
    const ideas = ideasOf(m.fenBefore, m.bestSan, v, m.came).slice(0, 2)
    // A missed win is only clear when the text says what the win was.
    const mate = m.was.mate !== undefined && Math.sign(m.was.mate) === (m.color === 'w' ? 1 : -1) ? Math.abs(m.was.mate) : 0
    if (m.label === 'missed' && mate > 1) ideas.unshift(`forces checkmate in ${mate} moves`)
    const g2 = new Chess(m.fenBefore), best = g2.move(m.bestSan)
    if (lost && !best.captured && best.from === lost.square && !ideas.some((i) => i.startsWith('moves'))) ideas.push(`moves ${v.colors ? me.has : me.own} ${NAMES[best.piece]} away`)
    else if (lost && best.from !== lost.square) {
      const p = g2.get(lost.square as Square), square = p && p.color === m.color ? lost.square : null
      if (square && square !== best.to && !threatOn(g2, square) && !ideas.some((i) => i.endsWith(square))) ideas.push(`keeps ${v.colors ? me.has : me.own} ${NAMES[p!.type]} on ${square} safe`)
    }
    out.push(`${m.bestSan} was better${ideas.length ? `: it ${list(ideas)}` : ''}.`)
  }
  return out
}

// Not the king in "kingside".
const PIECE = '(?:king|queen|rook|bishop|knight|pawn)(?=s?\\b)'
const SAN = /\b(?:O-O(?:-O)?|[KQRBN][a-h]?[1-8]?x?[a-h][1-8]|[a-h]x[a-h][1-8])/g
export const sansIn = (text: string): string[] => text.match(SAN) ?? []
export const squaresIn = (text: string): string[] => text.match(/(?<![a-z])[a-h][1-8](?![0-9])/g) ?? []
/** Whose words these are, in the coach's terms. Null when they could mean either side. */
const ownerOf = (word: string, v: Company): Color | 'either' => {
  const w = word.toLowerCase().replace(/’/g, "'").replace(/'s$/, '')
  if (w === 'white') return 'w'
  if (w === 'black') return 'b'
  if (v.color === null) return 'either'
  if (w === 'you' || w === 'your') return v.color
  if (w === 'i' || w === 'my' || w === 'me') return v.playing ? other(v.color) : 'either'
  return other(v.color)
}
const OWNER = "your opponent['’]s|the opponent['’]s|white['’]s|black['’]s|their|his|her|your|my"
/** Every piece someone is said to have, as "w queen". */
export function owned(text: string, v: Company): Array<{ who: Color | 'either'; piece: string; square?: string }> {
  return [...text.matchAll(new RegExp(`\\b(${OWNER})\\s+(?:[a-z]+\\s+){0,2}?(?:([a-h][1-8])[- ])?(${PIECE})(?:s?\\s+on\\s+([a-h][1-8]))?`, 'gi'))].map((m) => ({ who: ownerOf(m[1], v), piece: m[3].toLowerCase(), square: m[2] ?? m[4] }))
}
const SUBJECT = new RegExp(`\\b(your opponent['’]s|your opponent|the opponent|white['’]s|white|black['’]s|black|they|their|your|you|my|i)\\b`, 'gi')
interface Deed { kind: 'takes' | 'loses' | 'misses'; who: Color | 'either'; piece?: string; when?: When }
/** A capture was played, was the better move, or can come next. */
type When = 'played' | 'better' | 'next'
/** A capture that is part of the facts: whose piece took, and what. With which piece and where, as far as that is known. */
export interface Capture { by: Color; piece: string; when: When; with?: string; on?: string; san?: string }
export const knownCapture = (m: Move, when: When): Capture => ({ by: m.color, piece: NAMES[m.captured!], when, with: NAMES[m.piece], on: m.isEnPassant() ? undefined : m.to, san: m.san })
/** A move that is part of the facts. */
export interface Known { san: string; by: Color; piece: string; from: string; to: string; when: When }
export const knownMove = (m: Move, when: When): Known => ({ san: m.san, by: m.color, piece: NAMES[m.piece], from: m.from, to: m.to, when })
/** Who is said to take, lose or miss something. */
function deeds(text: string, v: Company): Deed[] {
  const out: Deed[] = []
  for (const clause of text.split(/[.!?;:,]+(?=\s|$)|\s(?:but|while|because|since|when|so|which|and then)\s/i)) {
    for (const m of clause.matchAll(/\b(tak(?:e|es|ing|en)|captur(?:e|es|ing|ed)|grab(?:s|bing|bed)?|snatch(?:es|ing|ed)?|win(?:s|ning)? (?:a|an|the|your|my|their|his|her|white|black)\b|won (?:a|the|your|my|their)|los(?:e|es|ing|t)|giv(?:e|es|ing) up|gave up|gave away|giv(?:e|es|ing) away|miss(?:es|ed|ing)?)\b/gi)) {
      const head = clause.slice(0, m.index)
      const who = [...head.matchAll(SUBJECT)].at(-1)
      if (/^tak\w+ (space|control|time|care|advantage|over|away)/i.test(clause.slice(m.index))) continue
      const passive = /\b(?:be|been|being|is|are|was|were|get|gets|getting|got)\s+(?:\w+\s+)?$/i.test(head) && /en$|ed$|lost/i.test(m[1])
      // "win your queen" ends its match on "your", so the object starts right after the verb itself.
      const tail = clause.slice(m.index! + m[1].split(' ')[0].length).split(/\b(?:with|for|using|on|by|from|after)\b/i)[0]
      const piece = passive ? [...head.matchAll(new RegExp(PIECE, 'gi'))].at(-1)?.[0] : new RegExp(PIECE, 'i').exec(tail)?.[0]
      const kind = /^miss/i.test(m[1]) ? 'misses' : passive || /^(los|giv|gave)/i.test(m[1]) ? 'loses' : 'takes'
      // "Take more control" takes nothing.
      if (kind !== 'misses' && !piece && !/^\s*(it|them|one|something|material|back)?\s*$/i.test(tail)) continue
      // "Taking the bishop wins" names nobody, but the bishop still has to be there for the taking.
      if (!who) { if (piece) out.push({ kind, who: 'either', piece: piece.toLowerCase() }); continue }
      const since = clause.slice(who.index, m.index)
      const when = /\bhave\b/i.test(since) ? 'better' : /\b(can|will)\b/i.test(since) || /\b(allow|let)\w*\s*$/i.test(clause.slice(0, who.index)) ? 'next' : undefined
      out.push({ kind, who: ownerOf(who[1], v), piece: piece?.toLowerCase(), when })
    }
  }
  return out
}
/** Ideas a comment may only mention if the facts do. Each group holds words for the same thing. */
const CONCEPTS = [
  /\bpin(s|ned|ning)?\b|shield/, /\bfork|attacks [^.]* and |double attack/, /skewer/, /checkmate|\bmat(e|es|ed|ing)\b/, /\b(?:in|gives?|giving|with|a) check\b/, /castl|king to safety/, /sacrific/, /discovered/, /open file|diagonal|back rank/,
  /promot|new queen/, /stalemate/, /for free|\bhanging|undefended|unprotected|unguarded/, /passed pawn/, /outpost|weak square|doubled|isolated/, /tempo|initiative/,
  /cent(er|ral)/, /control/, /develop|into the game|activ/, /threat|attack|pressure|danger|target|aim/, /protect|defend|guard|safe|shield|support/, /trap/, /endgame/, /trade|exchang|swap|in return|for (?:your|my|white's|black's|your opponent's) (?:queen|rook|bishop|knight|pawn)/
]

/** Whether moves and choices are put down to the right side. "You should have played dxc4" is wrong when it was the opponent's move. */
function creditsMoves(text: string, about: { mover: Color; moves: Known[]; turn?: Color }, v: Company): boolean {
  const plain = (s: string) => s.replace(/[+#]/g, '')
  const is = (word: string, c: Color) => { const who = ownerOf(word, v); return who === 'either' || who === c }
  const WHO = "your opponent|the opponent|white|black|they|you|i"
  for (const clause of text.split(/[.!?;]+(?=\s|$)|\s(?:but|while|because|since|so)\s/i)) {
    for (const m of clause.matchAll(new RegExp(`\\b(${WHO})\\b(?!['’]s)\\s+(?:also\\s+|simply\\s+|just\\s+)?(should have|could have|would have|might have|had|played|moved|chose|allow(?:s|ed)?|let|lets|left|leaves|put|ignored|overlooked)\\b`, 'gi'))) if (!is(m[1], about.mover) && !about.moves.some((k) => k.when === 'played' && is(m[1], k.by) && clause.includes(k.san))) return false
    // What can be done now is up to the other side. In an answer, only advice is: either side may be said to be able to take something.
    for (const m of clause.matchAll(new RegExp(`\\b(${WHO})\\s+(?:can|should|could)\\s+(?:now\\s+)?(?!have\\b)[a-z]+`, 'gi'))) if (about.turn ? /should/i.test(m[0]) && !is(m[1], about.turn) : is(m[1], about.mover) && ownerOf(m[1], v) !== 'either') return false
    for (const m of clause.matchAll(/\b(your opponent['’]s|white['’]s|black['’]s|their|your|my) (?:last |own )?(?:move|choice|decision)\b/gi)) if (!is(m[1], about.mover)) return false
    // "with Bxd1": the closest side named before a move has to be the one that plays it.
    const named = [...[...clause.matchAll(new RegExp(SAN.source, 'g'))].map((m) => ({ san: m[0], index: m.index })),
      // A pawn move looks like any square, so only words around it tell.
      ...[...clause.matchAll(/\b(?:play(?:ed|ing|s)?|push(?:ed|ing|es)?|with|instead of|your|their|my|['’]s)\s+(?:the\s+)?(?:pawn\s+)?(?:to\s+)?([a-h][1-8])\b(?![- ]?(?:king|queen|rook|bishop|knight|pawn))/gi)].map((m) => ({ san: m[1], index: m.index + m[0].length - 2 }))]
    for (const m of named) {
      const known = about.moves.filter((k) => plain(k.san) === plain(m.san))
      const head = clause.slice(0, m.index)
      // "Your Bxd1" names an owner. In "taking your pawn with dxc4" the owner is of the pawn.
      const who = new RegExp(`\\b(${OWNER})\\s+(?:move\\s+)?$`, 'i').exec(head) ?? [...head.matchAll(new RegExp(`\\b(${WHO})\\b(?!['’]s)`, 'gi'))].at(-1)
      if (known.length && who && !known.some((k) => is(who[1], k.by))) return false
      const whose = /\b(?:move|choice|option|answer|reply|idea|plan|step) for (your opponent|the opponent|white|black|them|you|me)\b/i.exec(clause)
      if (known.length && whose && !known.some((k) => is(whose[1], k.by))) return false
    }
  }
  return true
}

const STANDING = new RegExp([
  // "Winning a pawn" is about the pawn. "Winning" alone is about the game.
  "\\b(?:winning|losing|won|lost)\\b(?!\\s+(?:a|an|the|your|my|his|her|their|white['’]s|black['’]s|material|it|one|back)\\b)",
  '\\b(?:positions?|advantage|upper hand|edge|trouble|ahead|behind|worse|dominat\\w*|superior|inferior|comfortable|balanced|hopeless|struggling|in control|in charge|on top|tide)\\b',
  "(?:\\b(?:is|are|am|stay\\w*|remain\\w*|about|roughly|now|keep\\w*)|['’](?:re|m|s))\\s+(?:\\w+\\s+){0,3}(?:better|equal|even|level|stronger|weaker)\\b",
  '\\b(?:better|good|great|strong|solid|bad|poor|difficult|tough|equal|level|clear|promising|lost|won)\\s+(?:game|chances|shape|standing|spot|place|situation|footing)\\b'
].join('|'), 'i')
/** Whether a text says who stands better. The model sometimes gets that wrong, so it may not say it, and ChessLab adds it from the score. */
export const judges = (text: string) => STANDING.test(text)

/** Pieces said to stand on a square, as "bishop f5", whether written "bishop on f5" or "f5 bishop". */
const placed = (text: string) => [...text.matchAll(new RegExp(`\\b(${PIECE}) (?:on|from|at|to) ([a-h][1-8])\\b|\\b([a-h][1-8])[- ](${PIECE})`, 'gi'))].map((m) => `${m[1] ?? m[4]} ${m[2] ?? m[3]}`.toLowerCase())

/** The known moves a sentence names. A pawn's move looks like a square, so "the pawn on d4" does not name one. */
function namedIn(sentence: string, moves: Known[]): Known[] {
  const plain = (s: string) => s.replace(/[+#]/g, ''), sans = sansIn(sentence).map(plain)
  return moves.filter((m) => sans.includes(plain(m.san)) || (/^[a-h][1-8]$/.test(m.san) && new RegExp(`(?<!\\b(?:on|from|to|at|pawn|and) )\\b${m.san}\\b(?![- ]?${PIECE})`, 'i').test(sentence)))
}
/** Whether what is said about one move is known about that move. "Bc4 wins a pawn" is wrong when another move does. */
function ownReasons(text: string, facts: string[], about: { moves: Known[]; captures: Capture[] }): boolean {
  const said = facts.flatMap((f) => f.split(/(?<=[.!?])\s+/))
  const played = about.moves.find((m) => m.when === 'played')
  let last: Known[] = played ? [played] : []
  for (const sentence of text.split(/(?<=[.!?])\s+/)) {
    let named = namedIn(sentence, about.moves)
    // "It takes space" goes on about the move before it.
    if (!named.length && /^(?:it|this|that)\b/i.test(sentence)) named = last
    if (named.length) last = named
    // What a move lets the other side do is part of the facts about the answer.
    if (named[0]?.when === 'played' && /\b(?:allow|let|leav|left)/i.test(sentence)) continue
    const one = named.length === 1 && named[0].when !== 'next' ? named[0] : null
    if (!one || !(one.when === 'played' || /\b(?:because|since|as|to|it|which|would)\b/i.test(sentence))) continue
    const own = said.filter((f) => { const of = namedIn(f, about.moves); return of.includes(one) || (one === played && !of.length) })
    const low = sentence.toLowerCase(), known = own.join(' ').toLowerCase()
    if (CONCEPTS.some((c) => c.test(low) && !c.test(known))) return false
    if (one === played) continue
    if (newWords(sentence, own).length) return false
    if (/\b(?:tak(?:e|es|ing|en)|win(?:s|ning)?|captur\w+|los(?:e|es|ing|t))\b/.test(low) && !/\b(?:tak(?:e|es|ing|en)|win(?:s|ning)?)\b/.test(known) && !about.captures.some((c) => c.when === 'better')) return false
  }
  return true
}

/** Other ways to say what the facts say, put the way the facts put it. */
const usual = (text: string, facts: string) => text
  .replace(/\b(?:took|gain(?:s|ed|ing)?) ((?:some |more |central )?space)\b/gi, 'takes $1')
  .replace(/\b(?:remov(?:e|es|ed|ing)|g[eo]t(?:s|ting)? rid of|t(?:ake|akes|ook|aking) away) (the|a) piece (?:(?:that|which) (?:was|is) )?attacking\b/gi, (_, which: string) => `removes ${/the/i.test(which) ? 'the' : 'an'} attacker of`).replace(/\bin the middle of the board\b/gi, 'in the center')
  .replace(/\bfor (?:nothing|no cost)\b/gi, 'for free').replace(/\benter(?:s|ed|ing)? (?=the [A-Z])/g, 'go into ')
  .replace(/(should have [^.!?]*?) to (?:prevent|stop|avoid) (?:that|the|this) checkmate\b/gi, /That lets [^.]*checkmate/.test(facts) && /should have played/.test(facts) ? '$1' : '$&')

/** Whether a comment says only what the facts say: the moves, whose pieces, who takes what. Who stands better is not for the model to say. */
export function staysTrue(said: string, given: string[], v: Company, about: { verdict: Label; mover: Color; moves: Known[]; captures: Capture[]; turn?: Color }): boolean {
  const text = usual(said, given.join(' '))
  // In a game between two other people, nothing is the reader's.
  if (v.color === null && /\byou(?:r|rs|rself)?\b/i.test(text) && !/\byour?\b/i.test(given.join(' '))) return false
  // "Your queen on d8 and rook on h8" says whose rook it is, too.
  const whole = given.map((f) => f.replace(new RegExp(`\\b(${OWNER}) (${PIECE}) on ([a-h][1-8]) and (?=${PIECE} on)`, 'gi'), '$1 $2 on $3 and $1 '))
  if (/\b(?:because|since|as) (?:it|they) (?:was|were)\b[^.]*\b(?:attack|danger|threat|hanging|free|undefended|unprotected)/i.test(text) && !/already under attack|out of danger|for free/.test(given.join(' '))) return false
  const played = about.moves.find((m) => m.when === 'played'), moved = played && `${capital(nameFor(played.by, v).has)} ${played.piece}`
  // What can be taken next is under attack, and what moved out of danger is safe.
  const facts = [...whole, ...(played && whole.some((f) => /^The move\b.*\bout of danger/.test(f)) ? [`${moved} on ${played.from} was under attack.`, `${moved} on ${played.to} is now safe.`] : []),
    ...whole.flatMap((f) => (/^The move\b/.test(f) ? [...f.matchAll(/the attacker of (.+? on [a-h][1-8])/g)].map((m) => `${capital(m[1])} is now safe.`) : [])), ...about.captures.flatMap((c) => (c.when === 'next' && c.on && c.san ? [`${c.san} is possible because ${nameFor(other(c.by), v).has} ${c.piece} on ${c.on} is under attack.`] : []))]
  const known = facts.join(' ')
  const plain = (s: string) => s.replace(/[+#]/g, '')
  if (sansIn(text).some((s) => !sansIn(known).map(plain).includes(plain(s)))) return false
  if (squaresIn(text).some((s) => !squaresIn(known).includes(s))) return false
  const low = text.toLowerCase(), lowKnown = known.toLowerCase()
  for (const p of ['king', 'queen', 'rook', 'bishop', 'knight', 'pawn']) if (new RegExp(`\\b${p}s?\\b`).test(low) && !lowKnown.includes(p) && !about.moves.some((m) => m.piece === p)) return false
  // A move such as Qh4+ also says that this side has a queen.
  const have = [...owned(known, v), ...about.moves.map((m) => ({ who: m.by, piece: m.piece, square: undefined }))]
  if (owned(text, v).some((o) => !have.some((h) => h.piece === o.piece && (o.who === 'either' || h.who === 'either' || h.who === o.who) && (!o.square || !h.square || h.square === o.square)))) return false
  const spots = [...placed(known), ...about.captures.flatMap((c) => (c.on ? [`${c.piece} ${c.on}`] : [])), ...about.moves.flatMap((m) => (m.san.includes('=') ? [`${NAMES[m.san[m.san.indexOf('=') + 1].toLowerCase() as PieceSymbol]} ${m.to}`] : [])), ...about.moves.flatMap((m) => [`${m.piece} ${m.from}`, `${m.piece} ${m.to}`])]
  if (placed(text).some((p) => !spots.includes(p))) return false
  // A piece takes from the square it stands on, not from the one it takes on.
  const from = (piece: string, square: string) => about.moves.some((m) => m.piece === piece.toLowerCase() && m.from === square && m.to !== square)
  if ([...text.matchAll(new RegExp(`\\b(?:tak|captur|win|won|took)\\w*\\b[^.!?;]*?\\bwith (?:${OWNER}|the|a) (${PIECE}) (?:on|from) ([a-h][1-8])\\b`, 'gi')), ...text.matchAll(new RegExp(`\\b(${PIECE}) (?:on|from) ([a-h][1-8]) (?:can |could |will |would |now |then |simply )*(?:take|takes|took|capture|captures|captured|win|wins|won)\\b(?! (?:more |some )?(?:space|control|time))`, 'gi'))].some((m) => !from(m[1], m[2]))) return false
  // Who attacks or pins what. "Your pawn attacks their knight" is wrong when it is the other way around.
  const aims = (t: string) => [...t.matchAll(new RegExp(`\\b(?:(${OWNER}) )?(?:(${PIECE}) )?(?:on [a-h][1-8] )?(?:now |also )?(attack|pin|threaten)(?:s|ed|ing)? (?:(${OWNER}|the) )?(${PIECE})`, 'gi'))]
    .map((m) => ({ by: m[2]?.toLowerCase(), whose: m[1] ? ownerOf(m[1], v) : 'either', at: m[5].toLowerCase(), of: m[4] && !/^the$/i.test(m[4]) ? ownerOf(m[4], v) : 'either', pin: /pin/i.test(m[3]) }))
  // The facts say "the move attacks", so the piece that does it is the one that moved.
  if (aims(text).some((a) => a.by && !about.moves.some((m) => m.piece === a.by && (a.whose === 'either' || m.by === a.whose) && (a.of === 'either' || m.by !== a.of)))) return false
  // An even trade wins nothing, and what the facts call a loss is not to be praised.
  if (/\bwin(?:s|ning)? (?:a|the) (?:queen|rook|bishop|knight)\b/i.test(text) && !/\bfor free\b|\bfor (?:your|my|white's|black's|their|your opponent's) \w+/i.test(known)) return false
  if (/\b(?:quite|pretty|very|really) (?:good|nice|strong)\b/i.test(text)) return false
  // Why something happened, or what comes of it, is only known if the facts give that reason themselves.
  if (/\bbecause (?:the|your|their|my|his|her|your opponent['’]s|white['’]s|black['’]s) \w+\b.*\b(?:moved|left|went)\b|^\W*if\b/im.test(text)) return false
  // An answer that can come next has not been played.
  if (/\b(?:took|has taken|captured|won|gave|has given|checked|checkmated)\b/i.test(text)) {
    for (const m of text.matchAll(new RegExp(`\\b(your opponent|the opponent|white|black|they|you|i)\\b(?!['’]s) (?:has |have |just )?(?:took|taken|captured|won)\\b`, 'gi'))) if (!about.captures.some((c) => c.when === 'played' && [c.by, 'either'].includes(ownerOf(m[1], v)))) return false
  }
  // Whose piece stood in the way of what.
  const stood = (t: string) => [...t.matchAll(new RegExp(`\\b(${OWNER}) (${PIECE}) (?:is|was|had been|has been) (?:also )?(shield|block|protect|guard|defend|pin)`, 'gi'))].map((m) => `${ownerOf(m[1], v)} ${m[2]}`.toLowerCase())
  if (stood(text).some((x) => !x.startsWith('either') && !stood(known).includes(x))) return false
  if (CONCEPTS.some((c) => c.test(low) && !c.test(lowKnown))) return false
  if (newWords(text, facts).length || sweeping(text, facts) || !ownReasons(text, facts, about)) return false
  if (deeds(text, v).some((d) => !(d.kind === 'misses' ? d.who === 'either' || d.who === about.mover
    : d.kind === 'takes' ? about.captures.some((c) => (d.who === 'either' || c.by === d.who) && (!d.when || c.when === d.when) && (!d.piece || c.piece === d.piece))
      // The better move was not played, so nothing was lost to it.
      : about.captures.some((c) => c.when !== 'better' && (d.who === 'either' || c.by !== d.who) && (!d.piece || c.piece === d.piece))))) return false
  if (!creditsMoves(text, about, v) || !rolesHold(text, facts, about, (w) => ownerOf(w, v))) return false
  // Advice has to name the move, because only that move is known to be good.
  if (text.split(/(?<=[.!?])\s+/).some((s) => /\b(?:should|ought to|needs? to|supposed to)\b/i.test(s) && !sansIn(s).length && !squaresIn(s).length && !/\bcastl/i.test(s))) return false
  if (isWeak(about.verdict) && text.split(/(?<=[.!?])\s+/).some((s) => /\b(?:is|was|it's) (?:still )?(?:a|the) (?:very |really )?(?:good|great|excellent|strong|solid|best|perfect|correct|right|smart|nice) (?:move|choice|idea|decision|play)\b/i.test(s) && !about.moves.some((m) => m.when !== 'played' && sansIn(s).map(plain).includes(plain(m.san))))) return false
  // Empty phrases, or a piece that "stays" when the move was a capture.
  if (/\bmaintain\w*|\b(?:current|existing) (?:setup|structure|formation|arrangement)\b|\b(?:keep|stay|remain)\w*\b[^.]*\bon the board\b/i.test(text)) return false
  for (const word of ['inaccura', 'mistake', 'blunder']) if (low.includes(word) && !about.verdict.startsWith(word)) return false
  const good = !isWeak(about.verdict)
  if (good ? /\b(bad|poor|wrong|weak|careless|costly|slip|error|unfortunate\w*|missed|should have|could have|instead|better (?:move|choice|option))\b/i.test(text)
    : /(?<!\b(?:a|the|been|was) (?:much |far )?)\b(good|great|excellent|strong|solid|best|perfect|correct|right|smart) (move|choice|idea|decision|play)\b(?! (?:was|is|would|for|here|now))/i.test(text)) return false
  return !judges(text)
}
/** What is true on the board right now, for answering questions. */
export interface BoardFacts { turn: string; best: string | null; moves: Known[]; captures: Capture[] }
export function boardFacts(fen: string, now: Evaluation, v: Company, after?: Move | null): BoardFacts {
  const g = new Chess(fen)
  const me = nameFor(g.turn(), v), them = nameFor(other(g.turn()), v)
  if (g.isGameOver()) return { turn: g.isCheckmate() ? `${capital(them.is)} won by checkmate.` : 'The game is a draw.', best: null, moves: [], captures: [] }
  const best = now.best ? new Chess(fen).move(now.best) : null
  const ideas = best ? ideasOf(fen, best.san, v, after) : []
  return {
    turn: `It is ${me.has} move.`, best: best && `The best move for ${me.to} is ${best.san}${ideas.length ? `. It ${list(ideas)}` : ''}.`,
    moves: best ? [knownMove(best, 'next')] : [], captures: best?.captured ? [knownCapture(best, 'next')] : []
  }
}

/** What can be taken, in ChessLab's own words. `about` narrows it to some pieces, as in "can they take my queen?". */
export function dangerFacts(fen: string, v: Company, about: (p: { type: PieceSymbol; color: Color; square: string }) => boolean, narrow: boolean, after?: Move | null): string {
  const g = new Chess(fen)
  const boards = [g, ...[passed(fen)].filter((x) => x !== null)]
  const canTake = (by: Color) => { const h = boards.find((x) => x.turn() === by); return h ? { h, all: h.moves({ verbose: true }).filter((m) => m.captured) } : null }
  const on = (m: Move) => (m.isEnPassant() ? `${m.to[0]}${m.from[1]}` : m.to)
  const say = (h: Chess, m: Move) => `${capital(nameFor(m.color, v).is)} can play ${m.san}, ${takes(h.fen(), m, v, 'taking', h === g ? after : null)}.`
  const later = (by: Color) => { const me = nameFor(g.turn(), v); return by === g.turn() ? '' : ` It is ${me.has} move first.` }
  if (narrow) {
    const out = g.board().flat().filter((p) => p !== null).filter(about).slice(0, 3).map((p) => {
      const foe = other(p.color), who = nameFor(foe, v), its = `${nameFor(p.color, v).has} ${NAMES[p.type]} on ${p.square}`
      if (p.type === 'k') return `${capital(its)} is ${g.isCheck() && p.color === g.turn() ? '' : 'not '}in check.`
      const c = canTake(foe), hits = c?.all.filter((m) => on(m) === p.square) ?? []
      if (!c) return `${capital(nameFor(p.color, v).has)} king is in check, so that comes first.`
      if (!hits.length) return `${capital(who.is)} cannot take ${its} right now.`
      const m = hits.sort((a, b) => gainOf(c.h.fen(), b) - gainOf(c.h.fen(), a))[0], gain = gainOf(c.h.fen(), m)
      return (gain > 0 ? say(c.h, m) : `${capital(who.is)} could take ${its} with ${m.san}, but would win nothing by it, because ${gain < 0 ? 'more would be lost in return' : 'it would be taken back'}.`) + later(foe)
    })
    if (out.length) return out.join(' ')
  }
  const out = (['w', 'b'] as const).slice().sort((a) => (a === g.turn() ? -1 : 1)).flatMap((by) => {
    const h = canTake(by)?.h, m = h && threatOn(h)
    return m ? [say(h, m) + later(by)] : []
  })
  if (g.isCheck()) out.unshift(`${capital(nameFor(g.turn(), v).has)} king is in check.`)
  return out.length ? out.join(' ') : 'Neither side can win anything by taking right now.'
}
