// What the coach knows about a move, worked out from the rules and Stockfish. The language model only puts it into words,
// and `staysTrue` checks those words against the same facts.
import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js'
import { NAMES } from './bots'
import { CHECKMATE, type Evaluation, type Verdict } from './review'

/** Who the coach is talking to: the player's side, or null for a game between two other people, and whether the coach is the opponent. */
export interface Company { color: Color | null; playing: boolean }
/** The mover, as the coach would call them. */
export interface Naming { is: string; has: string; to: string; /** For their own things, once they have been named. */ own: string }

const WORTH: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }
export const other = (c: Color): Color => (c === 'w' ? 'b' : 'w')
export const nameFor = (c: Color, v: Company): Naming => v.color === null ? (c === 'w' ? { is: 'White', has: "White's", to: 'White', own: "White's" } : { is: 'Black', has: "Black's", to: 'Black', own: "Black's" })
  : c === v.color ? { is: 'you', has: 'your', to: 'you', own: 'your' } : v.playing ? { is: 'I', has: 'my', to: 'me', own: 'my' } : { is: 'your opponent', has: "your opponent's", to: 'your opponent', own: 'their' }
export const list = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`)
export const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

const at = (sq: string): [number, number] => [sq.charCodeAt(0) - 97, Number(sq[1]) - 1]
const named = ([x, y]: [number, number]) => `${String.fromCharCode(97 + x)}${y + 1}` as Square
const inside = ([x, y]: [number, number]) => x >= 0 && x < 8 && y >= 0 && y < 8
const between = (a: string, b: string, sq: string): boolean => {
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

/** What a capture wins once both sides have taken everything they want on that square, counted in pawns. */
export function gainOf(fen: string, move: Move): number {
  if (!move.captured) return 0
  const g = new Chess(fen)
  g.move(move.san)
  const back = g.moves({ verbose: true }).filter((m) => m.to === move.to && m.captured).sort((a, b) => WORTH[a.piece] - WORTH[b.piece])[0]
  return WORTH[move.captured] - (back ? Math.max(0, gainOf(g.fen(), back)) : 0)
}
const winning = new Map<string, Move[]>()
/** The best thing the side to move can win by taking, on one square or anywhere. Remembers a few positions, because one comment asks about the same ones many times. */
const threatOn = (g: Chess, sq?: string): Move | null => {
  const fen = g.fen()
  let wins = winning.get(fen)
  if (!wins) {
    wins = g.moves({ verbose: true }).filter((m) => m.captured).map((m) => ({ m, gain: gainOf(fen, m) })).filter((x) => x.gain > 0).sort((a, b) => b.gain - a.gain).map((x) => x.m)
    if (winning.size > 50) winning.clear()
    winning.set(fen, wins)
  }
  return wins.find((m) => !sq || m.to === sq) ?? null
}

/** A capture in words: what is taken, whose it is, and what it costs. */
export function takes(fen: string, m: Move, v: Company, form: 'takes' | 'taking' = 'takes'): string {
  const gain = gainOf(fen, m)
  const price = gain === WORTH[m.captured!] ? ' for free' : gain > 0 ? ` for ${nameFor(m.color, v).has} ${NAMES[m.promotion ?? m.piece]}` : ''
  // En passant takes a pawn that is not on the square the move goes to.
  return `${form} ${nameFor(other(m.color), v).has} ${NAMES[m.captured!]} ${m.isEnPassant() ? 'in passing' : `on ${m.to}`}${price}`
}

/** What a move plainly does, worked out from the rules, so that nothing has to be guessed. */
export function ideasOf(fen: string, san: string, v: Company): string[] {
  const g = new Chess(fen)
  const m = g.move(san)
  if (g.isCheckmate()) return ['is checkmate']
  const mine = nameFor(m.color, v).own, foe = other(m.color), theirs = nameFor(foe, v).has
  const out: string[] = []
  if (m.isKingsideCastle() || m.isQueensideCastle()) out.push(`gets ${mine} king to safety`)
  if (m.captured) out.push(takes(fen, m, v))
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
  const saved = free && g.board().flat().find((p) => p && p.color === m.color && p.type !== 'k' && p.square !== m.to && threatOn(free, p.square) && !threatOn(g, p.square))
  if (saved) out.push(`protects ${mine} ${NAMES[saved.type]} on ${saved.square}`)
  if ((m.piece === 'n' || m.piece === 'b') && m.from[1] === (m.color === 'w' ? '1' : '8') && m.to[1] !== m.from[1]) out.push(`brings ${mine} ${NAMES[m.piece]} into the game`)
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
export function whyBad(m: { fenBefore: string; fenAfter: string; san: string; color: Color; verdict: Verdict; bestSan: string | null; reply: string | null; was: Evaluation; now: Evaluation }, v: Company): string[] {
  const out: string[] = []
  const me = nameFor(m.color, v), foe = other(m.color), them = nameFor(foe, v)
  const before = new Chess(m.fenBefore), moved = before.move(m.san)
  const g = new Chess(m.fenAfter)
  const reply = m.reply ? g.moves({ verbose: true }).find((x) => x.san === m.reply) ?? null : null
  const matedBy = m.now.mate !== undefined && Math.sign(m.now.mate) === (foe === 'w' ? 1 : -1)
  let lost: { square: string; gain: number } | null = null
  if (reply?.san.endsWith('#')) out.push(`That lets ${them.to} play ${reply.san}, which is checkmate.`)
  else if (matedBy) out.push(`That lets ${them.to} force checkmate${reply ? `, starting with ${reply.san}` : ''}.`)
  else if (reply?.captured) {
    const gain = gainOf(m.fenAfter, reply)
    if (gain > 0) {
      lost = { square: reply.to, gain }
      const taken = NAMES[reply.captured]
      if (reply.to !== moved.to && between(reply.from, reply.to, moved.from)) out.push(`${capital(me.has)} ${NAMES[moved.piece]} was shielding ${me.own} ${taken} on ${reply.to} from ${them.has} ${NAMES[reply.piece]} on ${reply.from}.`)
      else if (reply.to !== moved.to) { const free = passed(m.fenBefore); if (free && threatOn(free, reply.to)) out.push(`${capital(me.has)} ${taken} on ${reply.to} was already under attack.`) }
    }
    out.push(`That lets ${them.to} play ${reply.san}, ${takes(m.fenAfter, reply, v, 'taking')}.`)
  } else if (reply) {
    const ideas = ideasOf(m.fenAfter, reply.san, v).slice(0, 2)
    if (ideas.length) out.push(`The strongest answer is ${reply.san}, which ${list(ideas)}.`)
  }
  if (m.bestSan) {
    const ideas = ideasOf(m.fenBefore, m.bestSan, v).slice(0, 2)
    const g2 = new Chess(m.fenBefore), best = g2.move(m.bestSan)
    if (lost && !best.captured && best.from === lost.square && !ideas.some((i) => i.startsWith('moves'))) ideas.push(`moves ${me.own} ${NAMES[best.piece]} away`)
    else if (lost && best.from !== lost.square) {
      const p = g2.get(lost.square as Square), square = p && p.color === m.color ? lost.square : null
      if (square && square !== best.to && !threatOn(g2, square) && !ideas.some((i) => i.endsWith(square))) ideas.push(`keeps ${me.own} ${NAMES[p!.type]} on ${square} safe`)
    }
    out.push(`${m.bestSan} was better${ideas.length ? `: it ${list(ideas)}` : ''}.`)
  }
  // A queen can go and still change little. Without this, the mild verdict looks wrong.
  if (m.verdict === 'inaccuracy' && lost && lost.gain >= 3 && lead(m.was) * (foe === 'w' ? 1 : -1) >= 180) out.push(`${capital(me.is)} ${me.is === 'you' ? 'were' : 'was'} already in trouble, so it changes less than it seems.`)
  return out
}

// Not the king in "kingside".
const PIECE = '(?:king|queen|rook|bishop|knight|pawn)(?=s?\\b)'
const SAN = /\b(?:O-O(?:-O)?|[KQRBN][a-h]?[1-8]?x?[a-h][1-8]|[a-h]x[a-h][1-8])/g
const sansIn = (text: string): string[] => text.match(SAN) ?? []
const squaresIn = (text: string): string[] => text.match(/(?<![a-z])[a-h][1-8](?![0-9])/g) ?? []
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
function owned(text: string, v: Company): Array<{ who: Color | 'either'; piece: string; square?: string }> {
  return [...text.matchAll(new RegExp(`\\b(${OWNER})\\s+(?:[a-z]+\\s+){0,2}?(${PIECE})(?:s?\\s+on\\s+([a-h][1-8]))?`, 'gi'))].map((m) => ({ who: ownerOf(m[1], v), piece: m[2].toLowerCase(), square: m[3] }))
}
const SUBJECT = new RegExp(`\\b(your opponent['’]s|your opponent|the opponent|white['’]s|white|black['’]s|black|they|their|your|you|my|i)\\b`, 'gi')
interface Deed { kind: 'takes' | 'loses' | 'misses'; who: Color | 'either'; piece?: string; when?: When }
/** A capture was played, was the better move, or can come next. */
type When = 'played' | 'better' | 'next'
/** A capture that is part of the facts: whose piece took, and what. */
export interface Capture { by: Color; piece: string; when: When }
/** A move that is part of the facts. */
export interface Known { san: string; by: Color; piece: string; when: When }
/** Who is said to take, lose or miss something. */
function deeds(text: string, v: Company): Deed[] {
  const out: Deed[] = []
  for (const clause of text.split(/[.!?;:,]+(?=\s|$)|\s(?:but|while|because|since|when|so|which|and then)\s/i)) {
    for (const m of clause.matchAll(/\b(tak(?:e|es|ing|en)|captur(?:e|es|ing|ed)|grab(?:s|bing|bed)?|snatch(?:es|ing|ed)?|win(?:s|ning)? (?:a|an|the|your|my|their|his|her|white|black)\b|won (?:a|the|your|my|their)|los(?:e|es|ing|t)|giv(?:e|es|ing) up|gave up|gave away|giv(?:e|es|ing) away|miss(?:es|ed|ing)?)\b/gi)) {
      const head = clause.slice(0, m.index)
      const who = [...head.matchAll(SUBJECT)].at(-1)
      if (!who || /^tak\w+ (space|control|time|care|advantage|over|away)/i.test(clause.slice(m.index))) continue
      const passive = /\b(?:be|been|being|is|are|was|were|get|gets|getting|got)\s+(?:\w+\s+)?$/i.test(head) && /en$|ed$|lost/i.test(m[1])
      // "win your queen" ends its match on "your", so the object starts right after the verb itself.
      const tail = clause.slice(m.index! + m[1].split(' ')[0].length).split(/\b(?:with|for|using|on|by|from|after)\b/i)[0]
      const piece = passive ? [...head.matchAll(new RegExp(PIECE, 'gi'))].at(-1)?.[0] : new RegExp(PIECE, 'i').exec(tail)?.[0]
      const kind = /^miss/i.test(m[1]) ? 'misses' : passive || /^(los|giv|gave)/i.test(m[1]) ? 'loses' : 'takes'
      // "Take more control" takes nothing.
      if (kind !== 'misses' && !piece && !/^\s*(it|them|one|something|material|back)?\s*$/i.test(tail)) continue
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
  /cent(er|ral)/, /develop|into the game|activ/, /threat|attack|pressure|danger|target|aim/, /protect|defend|guard|safe|shield|support/, /trap/, /endgame/, /trade|exchang|swap|in return|for (?:your|my|white's|black's|your opponent's) (?:queen|rook|bishop|knight|pawn)/
]

/** Whether moves and choices are put down to the right side. "You should have played dxc4" is wrong when it was the opponent's move. */
function creditsMoves(text: string, about: { mover: Color; moves: Known[] }, v: Company): boolean {
  const plain = (s: string) => s.replace(/[+#]/g, '')
  const is = (word: string, c: Color) => { const who = ownerOf(word, v); return who === 'either' || who === c }
  const WHO = "your opponent|the opponent|white|black|they|you|i"
  for (const clause of text.split(/[.!?;]+(?=\s|$)|\s(?:but|while|because|since|so)\s/i)) {
    for (const m of clause.matchAll(new RegExp(`\\b(${WHO})\\b(?!['’]s)\\s+(?:also\\s+|simply\\s+|just\\s+)?(should have|could have|would have|might have|had|played|moved|chose|allow(?:s|ed)?|let|lets|left|leaves|put|ignored|overlooked)\\b`, 'gi'))) if (!is(m[1], about.mover)) return false
    // What can be done now is up to the other side.
    for (const m of clause.matchAll(new RegExp(`\\b(${WHO})\\s+(?:can|should|could)\\s+(?:now\\s+)?(?!have\\b)[a-z]+`, 'gi'))) if (is(m[1], about.mover) && ownerOf(m[1], v) !== 'either') return false
    for (const m of clause.matchAll(/\b(your opponent['’]s|white['’]s|black['’]s|their|your|my) (?:last |own )?(?:move|choice|decision)\b/gi)) if (!is(m[1], about.mover)) return false
    // "with Bxd1": the closest side named before a move has to be the one that plays it.
    for (const m of clause.matchAll(new RegExp(SAN.source, 'g'))) {
      const known = about.moves.find((k) => plain(k.san) === plain(m[0]))
      const who = [...clause.slice(0, m.index).matchAll(new RegExp(`\\b(${WHO})\\b(?!['’]s)`, 'gi'))].at(-1)
      if (known && who && !is(who[1], known.by)) return false
    }
  }
  return true
}

/** Whether a comment says only what the facts say: the moves, whose pieces, who takes what, and who stands better. */
export function staysTrue(text: string, facts: string[], v: Company, about: { verdict: Verdict; now: Evaluation; mover: Color; moves: Known[]; captures: Capture[] }): boolean {
  const known = facts.join(' ')
  const plain = (s: string) => s.replace(/[+#]/g, '')
  if (sansIn(text).some((s) => !sansIn(known).map(plain).includes(plain(s)))) return false
  if (squaresIn(text).some((s) => !squaresIn(known).includes(s))) return false
  const low = text.toLowerCase(), lowKnown = known.toLowerCase()
  for (const p of ['king', 'queen', 'rook', 'bishop', 'knight', 'pawn']) if (new RegExp(`\\b${p}s?\\b`).test(low) && !lowKnown.includes(p) && !about.moves.some((m) => m.piece === p)) return false
  // A move such as Qh4+ also says that this side has a queen.
  const have = [...owned(known, v), ...about.moves.map((m) => ({ who: m.by, piece: m.piece, square: undefined }))]
  if (owned(text, v).some((o) => !have.some((h) => h.piece === o.piece && (o.who === 'either' || h.who === 'either' || h.who === o.who) && (!o.square || !h.square || h.square === o.square)))) return false
  // Whose piece stood in the way of what.
  const stood = (t: string) => [...t.matchAll(new RegExp(`\\b(${OWNER}) (${PIECE}) (?:is|was|had been|has been) (?:also )?(shield|block|protect|guard|defend|pin)`, 'gi'))].map((m) => `${ownerOf(m[1], v)} ${m[2]}`.toLowerCase())
  if (stood(text).some((x) => !x.startsWith('either') && !stood(known).includes(x))) return false
  if (CONCEPTS.some((c) => c.test(low) && !c.test(lowKnown))) return false
  if (deeds(text, v).some((d) => d.who !== 'either' && !(d.kind === 'misses' ? d.who === about.mover
    : d.kind === 'takes' ? about.captures.some((c) => c.by === d.who && (!d.when || c.when === d.when) && (!d.piece || c.piece === d.piece))
      // The better move was not played, so nothing was lost to it.
      : about.captures.some((c) => c.when !== 'better' && c.by !== d.who && (!d.piece || c.piece === d.piece))))) return false
  if (!creditsMoves(text, about, v)) return false
  for (const word of ['inaccura', 'mistake', 'blunder']) if (low.includes(word) && !about.verdict.startsWith(word)) return false
  return standsRight(text, about.now, v)
}
/** Whether what a text says about who is ahead fits the score. */
export function standsRight(text: string, now: Evaluation, v: Company): boolean {
  const by = lead(now), ahead: Color | null = Math.abs(by) < 60 ? null : by > 0 ? 'w' : 'b'
  for (const m of text.matchAll(/\b(your opponent|the opponent|white|black|they|you|i)\b(?:['’](?:re|m|s)|\s+(?:is|are|am|stands?|remains?|stays?))\s+(?:(?:now|still|already|also|a little|slightly|much|clearly|completely|totally|in a|in the)\s+)*(winning|better|ahead|worse|losing|behind|lost)\b/gi)) {
    const who = ownerOf(m[1], v)
    if (who === 'either') continue
    if (/winning|better|ahead/i.test(m[2]) ? ahead !== who : ahead !== other(who)) return false
  }
  if (/\b(about|roughly|still|is|stays|remains) (equal|even|level|balanced)\b/i.test(text) && Math.abs(by) >= 180) return false
  return true
}

/** What is true on the board right now, for answering questions. */
export function boardFacts(fen: string, now: Evaluation, v: Company): string[] {
  const g = new Chess(fen)
  if (g.isGameOver()) return [g.isCheckmate() ? `${capital(nameFor(other(g.turn()), v).is)} won by checkmate.` : 'The game is a draw.']
  const me = nameFor(g.turn(), v), them = nameFor(other(g.turn()), v)
  const out = [`It is ${me.has} move. Overall, ${standing(now, v)}.`]
  if (g.isCheck()) out.push(`${capital(me.has)} king is in check.`)
  const best = now.best ? new Chess(fen).move(now.best) : null
  if (best) { const ideas = ideasOf(fen, best.san, v); out.push(`The best move is ${best.san}${ideas.length ? `. It ${list(ideas)}` : ''}.`) }
  const mine = threatOn(g), theirs = passed(fen)
  if (mine && mine.san !== best?.san) out.push(`${capital(me.is)} can play ${mine.san}, ${takes(fen, mine, v, 'taking')}.`)
  const threat = theirs && threatOn(theirs)
  if (threat) out.push(`If ${me.is} ${me.is === 'you' || me.is === 'I' ? 'do' : 'does'} nothing about it, ${them.is} can play ${threat.san}, ${takes(theirs!.fen(), threat, v, 'taking')}.`)
  // What can be taken at all, worth it or not, so that "can they take my queen?" has an answer.
  const inReach = (h: Chess) => [...new Set(h.moves({ verbose: true }).filter((m) => m.captured).map((m) => `the ${NAMES[m.captured!]} on ${m.isEnPassant() ? `${m.to[0]}${m.from[1]}` : m.to}`))]
  const can = (h: Chess, who: Naming, whose: Naming, when: string) => { const xs = inReach(h); out.push(xs.length ? `Of ${whose.has} pieces, ${who.is} could take only ${list(xs)} ${when}.` : `${capital(who.is)} cannot take any of ${whose.has} pieces ${when}.`) }
  can(g, me, them, 'now')
  if (theirs) can(theirs, them, me, 'next')
  return out
}
/** Whether an answer names only pieces that are there and moves that can be made, or were. */
export function answerHolds(text: string, facts: string[], fen: string, played: string[], now: Evaluation, v: Company): boolean {
  const g = new Chess(fen)
  const plain = (s: string) => s.replace(/[+#]/g, '')
  const known: string[] = [...g.moves(), ...played, ...sansIn(facts.join(' '))].map(plain)
  if (sansIn(text).some((s) => !known.includes(plain(s)))) return false
  const pieces = g.board().flat().filter((p) => p !== null)
  for (const o of owned(text, v)) if (!pieces.some((p) => NAMES[p.type] === o.piece && (o.who === 'either' || p.color === o.who) && (!o.square || p.square === o.square)) && !(o.square && owned(facts.join(' '), v).some((h) => h.square === o.square && h.piece === o.piece && (o.who === 'either' || h.who === o.who)))) return false
  for (const m of text.matchAll(new RegExp(`\\b(${PIECE}) on ([a-h][1-8])\\b`, 'gi'))) if (!pieces.some((p) => NAMES[p.type] === m[1].toLowerCase() && p.square === m[2]) && !facts.some((f) => f.includes(m[0].toLowerCase()))) return false
  return standsRight(text, now, v)
}
