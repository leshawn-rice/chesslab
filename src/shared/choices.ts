// Questions about moves that have not been played, such as "is Nd2 or c3 better?". ChessLab reads the moves out of the question,
// Stockfish looks at each one, and the answer is put together here, so nothing in it is up to a language model.
import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js'
import { askedAbout } from './answers'
import { NAMES } from './bots'
import type { CoachQuestionAsked, Moment } from './coach'
import { capital, ideasOf, list, nameFor, other, passed, standing, whyBad } from './facts'
import { winChance, type Evaluation } from './review'

/** A move as someone typed it. */
interface Typed { text: string; fits: (m: Move) => boolean; /** The same without the part that says which piece, for "Ndd2" when Nd2 is meant. */ loose?: (m: Move) => boolean; piece?: PieceSymbol; to?: string; /** Only a square, which may not be meant as a move. */ bare: boolean; /** A kind of move, such as any queen move, of which the best one is meant. */ wide?: string; at: number }
/** Several moves that one part of a question could mean, such as every way to trade queens. Stockfish picks the best. */
export interface Kind { label: string; moves: Move[] }
export interface Choices {
  /** Moves that lead to the position the moves are compared in. */
  before: string[]
  moves: Move[]
  kinds: Kind[]
  /** What to say about the moves themselves first: one that is not legal, or could be two moves. */
  notes: string[]
  /** The move that was played there, when the question looks back. */
  played: Move | null
}

const PIECES = Object.fromEntries(Object.entries(NAMES).map(([k, v]) => [v, k])) as Record<string, PieceSymbol>
const from = (m: Move, where = '') => [...where].every((c) => m.from.includes(c))
/** Words before a square that make it a place, not a pawn move. */
const PLACE = /\b(on|at|from|of|to|in|through|via|square|squares|file|pawn on|attack\w*|control\w*|protect\w*|defend\w*|guard\w*|cover\w*|tak\w+|captur\w+|weak|the|my|your|their|his|her|this|that)\s+$/i
const CUE = /\b(or|better|worse|play|playing|push|pushing|move|should|good|bad|best|strong|about|if|try|instead|vs|versus|than|okay|ok|fine|safe|mistake|blunder|inaccura\w*|work|works|idea|legal|allowed|possible|can i|can't i|prefer|compare|between|do|does|happens|after|draw|win|lose)\b/i

export function read(question: string): Typed[] {
  const out: Typed[] = []
  let rest = question.replace(/’/g, "'")
  // Each kind of notation is blanked once read, so that "knight to d2" is not also read as a pawn move.
  const each = (r: RegExp, make: (m: RegExpExecArray) => Omit<Typed, 'at'> | null) => {
    rest = rest.replace(r, (...a) => {
      const index = a.findIndex((x) => typeof x === 'number'), found = make(Object.assign(a.slice(0, index), { index: a[index], input: rest }) as unknown as RegExpExecArray)
      if (!found) return a[0]
      out.push({ ...found, at: a[index] })
      return ' '.repeat(a[0].length)
    })
  }
  each(/\b([a-h][1-8])-?([a-h][1-8])([qrbn])?\b/gi, (m) => { const f = m[1].toLowerCase(), to = m[2].toLowerCase(); return { text: m[0], fits: (x) => x.from === f && x.to === to && (!m[3] || x.promotion === m[3].toLowerCase()), to, bare: false } })
  each(/\b(?:put|place|play|bring|stick|get)\s+(?:my\s+|the\s+|a\s+)?(king|queen|rook|bishop|knight|horse|pawn)\s+(?:on|onto|to|at)\s+([a-h][1-8])\b/gi, (m) => {
    const piece = PIECES[m[1].toLowerCase() === 'horse' ? 'knight' : m[1].toLowerCase()], to = m[2].toLowerCase()
    return { text: `${m[1].toLowerCase()} to ${to}`, piece, to, fits: (x) => x.piece === piece && x.to === to, bare: false }
  })
  each(/\b(king|queen|rook|bishop|knight|horse|pawn)\s+(?:(?:on|from)\s+(?:the\s+)?)?(?:([a-h][1-8]?)(?:[- ]file)?\s+)?(?:(?:goes\s+|move[sd]?\s+)?to|takes?(?:\s+on)?|captures?(?:\s+on)?|x)?\s*([a-h][1-8])\b/gi, (m) => {
    // "My bishop on f5" is where it stands. "Knight d2" and "bishop on f5 to e4" are moves.
    if (!m[2] && /\b(on|from)\b/i.test(m[0]) && !/\b(takes?|captures?)\s+on\b/i.test(m[0])) return null
    const piece = PIECES[m[1].toLowerCase() === 'horse' ? 'knight' : m[1].toLowerCase()], to = m[3].toLowerCase()
    return { text: m[0].trim(), piece, to, fits: (x) => x.piece === piece && x.to === to && (!m[2] || from(x, m[2].toLowerCase())), bare: false }
  })
  each(/(?<![\w-])([O0o]-[O0o](?:-[O0o])?)(?![\w-])/g, (m) => ({ text: m[1].length > 3 ? 'O-O-O' : 'O-O', fits: (x) => (m[1].length > 3 ? x.isQueensideCastle() : x.isKingsideCastle()), piece: 'k', bare: false }))
  if (!/\b(what (is|does|are)|when|how)\b/i.test(rest) && (/\b(should|can|can't|could|may|shall) (i|we)\b|\b(better|or|now|here|good|safe|ok|okay|about|if|have)\b/i.test(rest) || /^\s*castl(e|ing)\W*$/i.test(rest))) each(/\b(?:(kingside|queenside|short|long)\s+)?castl(?:e|ing)\b(?:\s+(kingside|queenside|short|long))?/gi, (m) => {
    const side = (m[1] ?? m[2])?.toLowerCase(), long = side === 'queenside' || side === 'long'
    return { text: 'castling', fits: (x) => (side ? (long ? x.isQueensideCastle() : x.isKingsideCastle()) : x.isQueensideCastle() || x.isKingsideCastle()), piece: 'k', bare: false }
  })
  each(/\b([KQRBNkqrbn])([a-h]?[1-8]?)(x?)([a-h][1-8])(?![\w])[+#]?/g, (m) => {
    const piece = m[1].toLowerCase() as PieceSymbol, to = m[4]
    // A small b may be the pawn: "bxc3".
    const pawn = m[1] === 'b' && !m[2] && m[3]
    return { text: pawn ? m[0] : capital(m[0]), piece, to, bare: false, fits: (x) => x.to === to && ((x.piece === piece && from(x, m[2])) || (!!pawn && x.piece === 'p' && x.from[0] === 'b')), ...(m[2] ? { loose: (x: Move) => x.piece === piece && x.to === to } : {}) }
  })
  each(/\b([a-h])x([a-h][1-8])(?:=?([qrbn]))?(?![\w])[+#]?/gi, (m) => ({ text: m[0], piece: 'p', to: m[2].toLowerCase(), bare: false, fits: (x) => x.piece === 'p' && x.from[0] === m[1].toLowerCase() && x.to === m[2].toLowerCase() && !!x.captured && (!m[3] || x.promotion === m[3].toLowerCase()) }))
  each(/\b([a-h][1-8])=?([QRBNqrbn])?(?![\w])[+#]?/g, (m) => {
    const head = m.input.slice(0, m.index), tail = m.input.slice(m.index + m[0].length)
    if (PLACE.test(head) || /^[-\s]+(square|pawn|knight|bishop|rook|queen|king|file)s?\b/i.test(tail)) return null
    return { text: m[0], piece: 'p', to: m[1], bare: true, fits: (x) => x.piece === 'p' && x.to === m[1] && !x.captured && (!m[2] || x.promotion === m[2].toLowerCase()) }
  })
  for (const w of wide(rest)) out.push(w)
  // A square on its own needs a word that makes it a move, unless there is nothing but moves.
  const cued = CUE.test(question) || !/[a-z]{3,}/i.test(rest)
  return out.filter((t) => !t.bare || cued).sort((a, b) => a.at - b.at)
}

/** Moves that fit. A pawn that promotes becomes a queen unless the question says otherwise. */
const fitting = (all: Move[], fits: (m: Move) => boolean, text: string) => all.filter((m) => fits(m) && (!m.promotion || m.promotion === 'q' || /=?[rbn]$/i.test(text))).sort((a, b) => (a.san < b.san ? -1 : 1))

/** The moves a question asks about, or null when it is not about moves that could be played. */
export function choicesIn(q: CoachQuestionAsked, given?: Typed[]): Choices | null {
  let typed = given ?? read(q.question)
  // "No, I mean for my position" carries on from the question before it.
  if (!typed.length && /\b(which( one)?( is| was)?( better| best)?\??$|i mean|(for|in) my (position|next move))/i.test(q.question.trim())) typed = read(q.earlier.at(-1)?.question ?? '')
  if (!typed.length) return null
  const g = new Chess(q.startFen)
  const played = q.moves.map((m) => g.move(m))
  const legal = g.moves({ verbose: true })
  const last = played.at(-1)
  const ahead = /\b(now|next|(should|shall|can|could|do) i(?! have\b))\b/i.test(q.question)
  // "Why not c3 instead of Nxe5?" is about the moment before Nxe5.
  const gone = (t: Typed) => !fitting(legal, t.fits, t.text).length && played.slice(-2).some((m) => !t.wide && t.fits(m))
  const over = typed.length > 1 && typed.some(gone) && !typed.every(gone) && (!ahead || /\b(instead of|rather than|than|over)\b/i.test(q.question))
  const back = over || !ahead && /\b(was|were|wasn't|did|didn't|had|(should|could) i have|have (played|gone|done|taken|moved|castled|been)|last move)\b/i.test(q.question)
  const canNow = typed.some((t) => fitting(legal, t.fits, t.text).length || (t.loose && fitting(legal, t.loose, t.text).length))

  // Looking back: the move played, against others that could have been played there.
  if (back || (!canNow && !q.playing && !ahead)) {
    const n = askedAbout(q)
    if (n) {
      const h = new Chess(q.startFen)
      for (const m of q.moves.slice(0, n - 1)) h.move(m)
      const was = played[n - 1], all = h.moves({ verbose: true })
      const kinds = typed.filter((t) => t.wide).map((t) => ({ label: t.wide!, moves: fitting(all, t.fits, t.text).filter((m) => m.lan !== was.lan) })).filter((k) => k.moves.length)
      const found = typed.filter((t) => !t.wide).flatMap((t) => { const f = fitting(all, t.fits, t.text); return f.length ? f : t.loose ? fitting(all, t.loose, t.text) : [] }).filter((m) => m.lan !== was.lan)
      if (found.length || kinds.length) return { before: q.moves.slice(0, n - 1), moves: once([was, ...found]), kinds, notes: [], played: was }
    }
    if (back) return null
  }
  // "Why Nf3?" about a move of this game that cannot be played now is about that move.
  if (!canNow && !ahead && typed.some((t) => !t.wide && played.some((m) => t.fits(m)))) return null
  if (g.isGameOver()) return { before: q.moves, moves: [], kinds: [], notes: ['The game is over, so there are no more moves to play.'], played: null }

  const moves: Move[] = [], kinds: Kind[] = [], notes: string[] = []
  const me = nameFor(g.turn(), q), them = nameFor(other(g.turn()), q)
  const theirs = passed(g.fen())?.moves({ verbose: true }) ?? []
  for (const t of typed) {
    if (t.wide) {
      const all = fitting(legal, t.fits, t.text).filter((m) => t.wide !== 'take back' || (last?.captured && m.to === last.to))
      if (q.color && g.turn() !== q.color) notes.push(`It is ${me.has} move now.`)
      else if (all.length) kinds.push({ label: t.wide, moves: all })
      else notes.push(`${capital(me.is)} cannot ${t.wide.replace(/\bmy\b/g, me.own)} right now.`)
      continue
    }
    const found = fitting(legal, t.fits, t.text), near = found.length || !t.loose ? [] : fitting(legal, t.loose, t.text)
    const sans = (xs: Move[]) => list(xs.map((m) => m.san))
    if (found.length > 1) notes.push(t.text === 'castling' ? `${capital(me.is)} can castle on either side.` : `${t.text} could mean ${found.map((m) => m.san).join(' or ')}, so I looked at ${found.length === 2 ? 'both' : 'all of them'}.`)
    else if (!found.length && near.length) notes.push(`${t.text} is not a legal move here, but ${sans(near)} ${near.length > 1 ? 'are' : 'is'}.`)
    else if (!found.length && t.text !== 'castling' && theirs.some(t.fits)) notes.push(`${t.text} is a move for ${them.to}, and it is ${me.has} move now.`)
    else if (!found.length) notes.push(t.text === 'castling' ? `${capital(q.color ? 'you' : me.is)} ${otherSide(g, q) ?? `cannot castle right now${whyNoCastle(g, q)}`}.` : `${t.text} is not a legal move here${whyNot(g, t, q)}.`)
    moves.push(...found, ...near)
  }
  return { before: q.moves, moves: once(moves), kinds, notes: [...new Set(notes)], played: null }
}
const once = (moves: Move[]) => moves.filter((m, i) => moves.findIndex((x) => x.lan === m.lan) === i).slice(0, 4)

const PIECE = '(king|queen|rook|bishop|knight|horse|pawn)s?'
const ANY = '(?:anything|something|material|a piece|pieces?)'
/** Kinds of moves in plain words: "trade queens", "take the pawn on e5 with my knight", "move my queen or my bishop". */
function wide(text: string): Typed[] {
  // Someone else's moves, and questions about how pieces move in general, are not choices.
  if (/\b(can|could|will|would|do|did|are|were|if|when|should) (you|they|he|she|white|black|(my|the) opponent)\b/i.test(text) || /\bhow (do|does) (a|the) /i.test(text)) return []
  if (!/\b(should|shall|can|can't|could|may|do) (i|we)\b|\b(can|could|should) my\b|\b(better|good|okay|ok|smart|wise|worth|safe|time|bad) (to|idea)\b|\bwhat (about|if)\b|\bhow about\b|^\s*(trade|take|swap|capture|exchange|recapture)\b|\bis there (anything|something)\b|\bway to\b|\bif (i|we)\b/i.test(text)) return []
  const out: Typed[] = []
  const type = (w: string) => PIECES[w.toLowerCase().replace(/^horse/, 'knight')]
  const add = (label: string, at: number, fits: (m: Move) => boolean) => out.push({ text: label, wide: label, bare: false, at, fits })
  let verb: 'move' | 'take' | null = null, at = 0
  for (const part of text.split(/(\bor\b|,)/i)) {
    const start = at
    at += part.length
    const t = /\b(?:trad(?:e|ing)|exchang(?:e|ing)|swap(?:ping)?|giv(?:e|ing)(?: up)?(?= .*\bfor (?:a|the|your|their|his|her)\b)|sacrific(?:e|ing)(?= .*\bfor (?:a|the|your|their|his|her)\b))\b(?: off)?(?: (?:my|the|our|a|your|their))?(?: ([a-z]+?)s?\b)?/i.exec(part)
    if (t) {
      const p = t[1] && type(t[1]), into = new RegExp(`\\bfor (?:a|the|your|their|his|her) ${PIECE}`, 'i').exec(part)
      if (p && into) { const w = type(into[1]); add(`trade my ${NAMES[p]} for a ${NAMES[w]}`, start, (m) => m.piece === p && m.captured === w); verb = null; continue }
      if (p) add(`trade ${NAMES[p]}s`, start, (m) => m.piece === p && m.captured === p)
      else add('trade pieces', start, (m) => m.piece !== 'p' && !!m.captured && m.captured !== 'p')
      verb = null
      continue
    }
    const back = /\b(?:take|taking) (?:it |that )?back\b|\brecaptur/i.test(part)
    const c = new RegExp(`\\b(?:tak(?:e|ing)|captur(?:e|ing)|grab(?:bing)?|eat|snatch|win(?:ning)?|get)\\b(.*)`, 'i').exec(part)
    const body = c && c[1].split(/\bwith\b/i), what = body && (new RegExp(`\\b${PIECE}\\b(?: (?:on|at) ([a-h][1-8]))?`, 'i').exec(body[0]) ?? new RegExp(`\\b${ANY}\\b`, 'i').exec(body[0]) ?? /\bon ([a-h][1-8])\b/i.exec(body[0]))
    if (back) { add('take back', start, (m) => !!m.captured); verb = 'take'; continue }
    if (c && what) {
      const p = what[1] && !/^[a-h][1-8]$/.test(what[1]) ? type(what[1]) : undefined, sq = what[2] ?? (/^[a-h][1-8]$/i.test(what[1] ?? '') ? what[1] : undefined)
      // "Can my knight take the pawn?" names the piece before the verb.
      const by = body![1] ? new RegExp(`\\b${PIECE}\\b`, 'i').exec(body![1]) : new RegExp(`\\b(?:can|could|should|will|does|may) (?:my|the|a) ${PIECE}\\s+(?:\\w+\\s+)?$`, 'i').exec(part.slice(0, c.index))
      const w = by && type(by[1])
      add(`${/\bwin/i.test(c[0]) ? 'win' : 'take'} ${p ? `the ${NAMES[p]}`.replace(/^the (?!king|queen)/, sq ? 'the ' : 'a ') : sq ? '' : /\bwin/i.test(c[0]) ? 'material' : 'anything'}${sq ? `${p ? ' ' : ''}on ${sq}` : ''}${w ? ` with my ${NAMES[w]}` : ''}`, start, (m) => !!m.captured && (!p || m.captured === p) && (!sq || m.to === sq) && (!w || m.piece === w))
      verb = 'take'
      continue
    }
    const m = new RegExp(`\\b(?:mov(?:e|ing)|play(?:ing)?|bring(?:ing)?|develop(?:ing)?|block(?:ing)?|us(?:e|ing)|push(?:ing)?|advanc(?:e|ing)|retreat(?:ing)?|get(?:ting)?|activat(?:e|ing)|sacrific(?:e|ing)|put(?:ting)?|recaptur\\w*)\\b.*?(?:\\b([a-h])-|\\b(?:my|the) ([a-h]) )?\\b${PIECE}\\b(?: on ([a-h][1-8]))?`, 'i').exec(part)
      ?? (verb === 'move' || /\bor\b/i.test(text) && !verb && out.length ? new RegExp(`^\\s*(?:(?:with|my|the|a)\\s+)*(?:([a-h])-|(?<=\\b(?:my|the) )([a-h]) )?${PIECE}(?: on ([a-h][1-8]))?\\W*$`, 'i').exec(part) : null)
    if (m) {
      const p = type(m[3]), pawn = (m[1] ?? m[2])?.toLowerCase(), develops = /\bdevelop/i.test(part)
      add(`${develops ? 'develop' : 'move'} ${/\b(a|another)\s+\w+\W*$/i.test(part) ? 'a' : 'my'} ${pawn ? `${pawn}-` : ''}${NAMES[p]}${m[4] ? ` on ${m[4]}` : ''}`, start, (x) => x.piece === p && !x.isKingsideCastle() && !x.isQueensideCastle() && (!pawn || x.from[0] === pawn) && (!m[4] || x.from === m[4]) && (!develops || (p !== 'n' && p !== 'b') || x.from[1] === (x.color === 'w' ? '1' : '8')))
      verb = 'move'
      continue
    }
    if (/\b(give|giving) (a )?check\b|\bcheck (you|them|the king|your king|their king)\b/i.test(part)) add('give check', start, (x) => /[+#]$/.test(x.san))
  }
  return out
}
/** Why castling is not possible, checked from the rules. */
/** Asked about one side of castling when only the other is possible. */
function otherSide(g: Chess, { question, color }: CoachQuestionAsked): string | null {
  const long = /\b(queenside|long)\b/i.test(question), legal = g.moves({ verbose: true })
  if ((color && g.turn() !== color) || (!long && !/\b(kingside|short)\b/i.test(question))) return null
  return legal.some((m) => (long ? m.isKingsideCastle() : m.isQueensideCastle())) ? `cannot castle ${long ? 'queenside' : 'kingside'} right now, but can castle ${long ? 'kingside' : 'queenside'}` : null
}
function whyNoCastle(g: Chess, q: CoachQuestionAsked): string {
  const c = q.color ?? g.turn(), row = c === 'w' ? '1' : '8', foe = other(c), whose = nameFor(c, q)
  if (g.turn() !== c) return `, because it is ${nameFor(g.turn(), q).has} move`
  const rights = g.getCastlingRights(c)
  if (!rights.k && !rights.q) return `, because ${whose.has} king or rooks have already moved`
  if (g.isCheck()) return `, because ${whose.has} king is in check`
  const blocked = (files: string) => [...files].some((f) => g.get(`${f}${row}` as Square))
  const short = rights.k && !blocked('fg'), long = rights.q && !blocked('bcd')
  if (!short && !long) return `, because there are pieces between ${whose.has} king and ${rights.k && rights.q ? 'rooks' : 'rook'}`
  const hit = [...(short ? 'fg' : ''), ...(long ? 'cd' : '')].find((f) => g.attackers(`${f}${row}` as Square, foe).length)
  return hit ? `, because the king would cross or land on ${hit}${row}, which is under attack` : ''
}

/** Why a move cannot be played, when that is plain to see. */
function whyNot(g: Chess, t: Typed, q: CoachQuestionAsked): string {
  const me = nameFor(g.turn(), q)
  if (g.isCheck()) return `, because ${me.has} king is in check`
  const there = t.to && g.get(t.to as Square)
  if (there && there.color === g.turn()) return `, because ${me.own} own ${NAMES[there.type]} is on ${t.to}`
  if (t.piece && t.text !== 'castling' && !g.board().flat().some((p) => p && p.color === g.turn() && p.type === t.piece)) return `, because ${me.is} ${me.is === 'you' || me.is === 'I' ? 'have' : 'has'} no ${NAMES[t.piece]}`
  return ''
}

/** Puts the comparison into words. Each moment is one of the moves, as if it had been played. */
export function compareChoices(c: Pick<Choices, 'notes' | 'played'>, tried: Moment[], q: CoachQuestionAsked, yes = false): string {
  const out = [...c.notes]
  if (!tried.length) return out.join(' ')
  const past = !!c.played, is = past ? 'was' : 'is', are = past ? 'were' : 'are', would = past ? 'would have been' : 'would be'
  const mine = (e: Evaluation) => (tried[0].color === 'w' ? winChance(e) : 100 - winChance(e))
  // Stockfish may like a named move better after looking at it than its first choice before that.
  const top = Math.max(...tried.map((m) => mine(m.now)), mine(tried[0].was))
  const all = tried.map((m) => ({ m, loss: top - mine(m.now), mate: m.ideas[0] === 'is checkmate', fine: m.verdict === 'best' || m.verdict === 'good' }))
    .sort((a, b) => Number(b.mate) - Number(a.mate) || a.loss - b.loss || Number(b.m.verdict === 'best') - Number(a.m.verdict === 'best'))
  const [first, ...others] = all
  const bestSan = first.m.bestSan
  const kind = (x: (typeof all)[number]) => (x.m.verdict === 'inaccuracy' ? 'an inaccuracy' : `a ${x.m.verdict}`)
  const about = (x: (typeof all)[number]) => {
    const it = x.m.san === c.played?.san ? 'was' : would
    if (x.fine) return x.m.ideas.length ? `${x.m.san} ${list(x.m.ideas.slice(0, 2))}.` : ''
    // The better move has its own sentence at the end.
    const why = whyBad({ ...x.m, bestSan: null }, q).slice(0, 2).join(' ')
    return `${x.m.san} ${it} ${kind(x)}. ${past ? why.replace(/\bThat lets\b/, x.m.san === c.played?.san ? 'It let' : 'It would have let').replace('The strongest answer is', 'The strongest answer was') : why.replace(' was shielding ', ' is shielding ').replace(' was already under attack', ' is already under attack').replace(/\bThat lets\b/, 'It lets')}`.trim()
  }
  if (yes && !others.length) out.push(first.mate || first.m.verdict === 'best' || first.loss < 3 ? 'Yes.' : first.fine ? 'You can, but there is something better.' : 'No.')
  if (first.mate) return [...out, `${first.m.san} ${is} checkmate.`].join(' ')
  if (!others.length) {
    if (first.fine) out.push(`${first.m.san} ${is} ${first.m.verdict === 'best' ? 'the best move here' : first.loss < 5 ? 'a good move here' : 'playable, but not the best move here'}.`)
    out.push(about(first))
  } else {
    const names = all.map((x) => x.m.san), close = all.at(-1)!.loss - first.loss < 3
    if (!first.fine) out.push(names.length === 2 ? `Neither ${names[0]} nor ${names[1]} ${is} good here${close ? '' : `, but ${names[0]} ${is} the better of the two`}.` : `None of these moves ${is} good here${close ? '' : `, but ${names[0]} ${is} the best of them`}.`)
    else if (close) out.push(`${list(names)} ${are} about equally good here.`)
    else out.push(names.length === 2 ? `${names[0]} ${is} better than ${names[1]} here.` : `${names[0]} ${is} the best of these moves.`)
    if (first.m.verdict === 'best' && !close) out.push(`It ${is} the best move in this position.`)
    out.push(...all.map(about))
  }
  if (bestSan && first.loss >= 5 && !tried.some((m) => m.san === bestSan)) {
    const ideas = ideasOf(first.m.fenBefore, bestSan, q, first.m.came).slice(0, 2)
    out.push(`The best move ${is} ${bestSan}${ideas.length ? `: it ${list(ideas)}` : ''}.`)
  }
  if (!past) out.push(`After ${first.m.san}, ${standing(first.m.now, q)}.`)
  return out.filter(Boolean).join(' ')
}
