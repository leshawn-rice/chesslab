// Answers questions about the game from the rules and Stockfish alone. Only questions about why a move was good or bad,
// and general ones about chess, are left for the language model (see answers.ts).
import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js'
import { askedAbout, topicsOf, wordFor } from './answers'
import { NAMES } from './bots'
import { choicesIn, compareChoices, read, type Choices } from './choices'
import { momentOf, type CoachQuestionAsked, type Moment } from './coach'
import { aboutChess, tied } from './general'
import { whyBad, capital, gainOf, ideasOf, list, nameFor, other, passed, standing, takes } from './facts'
import { answerGame, gameTopic, plainQuestion } from './game-answers'
import { openingName } from './openings'
import { winChance, type Evaluation } from './review'
import { asksKing, openSubject, type Change } from './open-subjects'
import { equal } from './talk'
import { lineWins } from './weakness'

export interface Tools { look: (fen: string) => Promise<Evaluation>; /** The best of some moves. */ among: (fen: string, moves: string[]) => Promise<string>; /** The best few moves with their scores. */ several?: (fen: string) => Promise<Array<{ cp: number; mate?: number; moves: string[] }>>; /** Whether a lesson has something to say about a question. */ known?: (question: string) => boolean }

const WORTH = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }
const chance = (e: Evaluation, c: Color) => (c === 'w' ? winChance(e) : 100 - winChance(e))
/** About chess at large, or not about chess. */
const GENERAL = /\bhow (do|can|should|could|would) (i|you|we|people|one|beginners) (get|become|improve|learn|study|train|practi[cs]e|calculate|remember|memorize|avoid|stop (making|blundering|hanging))\b|\bhow (long|often|many (hours|games|pieces|squares|moves ahead))\b|\bhow (do|does|can|should) (a |an |the )?(king|queen|rook|bishop|knight|pawn|castling|stalemate|promotion|en passant|clock|rating)s?\b|\bwhat('s| is| are) (a|an|the (point|rule|rules|difference|history|purpose|name|value|elo|rating))\b|\bwhat does \w+ mean\b|\b(in general|generally|usually|endgames|openings|grandmaster|world champion|rating|elo|weather|joke|magnus|stockfish|your name|who (are|made|invented|was)|tell me about)\b|^\s*(hi|hello|hey|thanks|thank you|ok|okay|cool|nice)\W*$/i

/** What holds a piece in place: an enemy piece that would attack something worth more behind it. */
function pin(g: Chess, sq: Square): { pinner: PieceSymbol; from: Square; behind: PieceSymbol } | null {
  const p = g.get(sq)!, h = new Chess(g.fen()), foe = other(p.color)
  const mine = g.board().flat().filter((x) => x !== null).filter((x) => x.color === p.color && (x.type === 'k' || WORTH[x.type] > WORTH[p.type]))
  h.remove(sq)
  for (const x of mine) for (const from of h.attackers(x.square, foe)) if (!g.attackers(x.square, foe).includes(from)) {
    const by = g.get(from)!
    if (x.type === 'k' || WORTH[x.type] > WORTH[by.type]) return { pinner: by.type, from, behind: x.type }
  }
  return null
}

export async function answerNow(q: CoachQuestionAsked, tools: Tools): Promise<string | null> {
  const text = q.question.replace(/’/g, "'")
  const g = new Chess(q.startFen)
  for (const m of q.moves) g.move(m)
  const topic = q.game && gameTopic(plainQuestion(text, q.game.names), q.game.result !== '*')
  if (q.game && topic) {
    const h = new Chess(q.startFen), fens = [h.fen(), ...q.game.moves.map((m) => { h.move(m); return h.fen() })]
    const said = answerGame({ ...q, question: text }, q.game, q.game.evals ?? await Promise.all(fens.map(tools.look)), topic)
    if (said) return said
  }
  if (aboutChess(text) && !await asksHere(q)) return null
  const said = await answerBoard(q, tools, text, g)
  const open = said && await judgment(q, tools.look)
  return open ? `${open} ${said.replace(`${UNSURE} `, '')}` : said
}

/** What ChessLab can say about the subject of a question, such as how safe a king is. */
export async function judgment(q: CoachQuestionAsked, look: Tools['look']): Promise<string | null> {
  // The dots of "...h5" only say that it is a move of Black.
  const text = q.question.replace(/’/g, "'").replace(/\.{2,}|…/g, ' '), g = new Chess(q.startFen), played = q.moves.map((m) => g.move(m))
  // "Does g4 weaken my king?" is about the position after g4, but "is g4 weak?" is about a square. The "ok" makes read() take a lone square for a move.
  const named = read(`${text} ok`).filter((t) => !t.wide && (!t.bare || /\b(does|did|do|would|will|if|after|play(ing|ed)?|push(ing|ed)?)\s*$/i.test(text.slice(0, t.at))))
  const tried = g.moves({ verbose: true }).filter((m) => named.some((t) => t.fits(m))), last = played[askedAbout(q) - 1]
  const before = named.length ? (played.findLast((m) => m.color === (q.color ?? m.color) && named.some((t) => t.fits(m))) ?? played.findLast((m) => named.some((t) => t.fits(m)))) : last
  // "Did Kg2 weaken my king" is about the Kg2 that was played, also when it could be played again.
  const past = !!before && named.length > 0 && /\b(did|was|has|had|weakened|exposed)\b/i.test(text)
  const change: Change | null = past ? { move: before!, tried: false } : tried.length === 1 ? { move: tried[0], tried: true } : before && !tried.length ? { move: before, tried: false } : null
  const said = openSubject(text, g.fen(), q, change, asksKing(text) ? await look(change?.tried ? change.move.after : g.fen()) : null)
  // A move that names where a piece already stands is no move: "is my knight f3 well placed".
  const lost = change ? undefined : named.find((t) => !t.to || g.get(t.to as Square)?.type !== (t.piece ?? 'p'))
  if (!said || !lost || said.startsWith('I cannot')) return said
  return `${tried.length ? `More than one move fits "${lost.text}"` : `${/ |castl/.test(lost.text) ? capital(lost.text) : `The move ${lost.text}`} is not possible right now`}, so this is about the position as it is. ${said}`
}

/** Whether a question is about what the game on the board is like, so that a lesson would miss it: "how safe is my king?", but not "how do I keep my king safe?". */
export async function asksHere(q: CoachQuestionAsked): Promise<boolean> {
  if (!/\b(my|our|your|their|his|her|white|black|who|whose|i|we|you|they|here|this)\b/i.test(q.question) || /^\W*(how (do|can|should|to)|when|what (is|are) an?|what does|why (is|are|do|does) (a|an|the|you|we)|should|where should|how important|what happens (if|when)|can (i|you|we) .*\bif|do (i|you|we) need)\b|\bexplain\b(?!.*\b(my|your|their|here|this)\b)|\bwhen (i|you|we)\b|\b(in general|generally|usually|always)\b/i.test(q.question)) return false
  const said = await judgment(q, async () => ({ cp: 0, best: null }))
  return !!said && !said.startsWith('I cannot')
}

const UNSURE = 'I am not sure what you mean, so here is where the game stands.'
async function answerBoard(q: CoachQuestionAsked, tools: Tools, text: string, g: Chess): Promise<string | null> {
  const fen = g.fen(), over = g.isGameOver()
  const typed = read(text)

  const moment = async (startFen: string, moves: string[]): Promise<Moment> => {
    const h = new Chess(startFen)
    for (const m of moves.slice(0, -1)) h.move(m)
    const before = h.fen()
    h.move(moves.at(-1)!)
    const [was, now] = await Promise.all([tools.look(before), tools.look(h.fen())])
    return momentOf({ startFen, moves, color: q.color, playing: q.playing, colors: q.colors }, was, now)
  }
  /** Weighs moves, after picking the best of each kind. */
  const weigh = async (c: Choices, startFen = q.startFen, yes = false): Promise<string> => {
    const h = new Chess(startFen)
    for (const m of c.before) h.move(m)
    const notes = [...c.notes], moves = [...c.moves]
    for (const k of c.kinds) {
      const best = await tools.among(h.fen(), k.moves.map((m) => m.lan)), m = k.moves.find((x) => x.lan === best) ?? k.moves[0]
      if (k.moves.length > 1) notes.push(`The best way to ${k.label.replace(/\bmy\b/g, nameFor(h.turn(), q).own)} ${c.played ? 'was' : 'is'} ${m.san}.`)
      if (!moves.some((x) => x.lan === m.lan)) moves.push(m)
    }
    const tried = await Promise.all(moves.slice(0, 5).map((m) => moment(startFen, [...c.before, m.lan])))
    // "No." comes before the best way to do something that should not be done.
    if (yes && tried.length === 1 && notes.length) return `${compareChoices({ notes: [], played: c.played }, tried, q, true).replace(/^(\S+\.|You can, but there is something better\.) /, (m) => `${m}${notes.join(' ')} `)}`
    return compareChoices({ notes, played: c.played }, tried, q, yes)
  }
  const bestLine = async (at = fen): Promise<string> => {
    const h = new Chess(at), who = nameFor(h.turn(), q)
    if (h.isGameOver()) return h.isCheckmate() ? `${capital(nameFor(other(h.turn()), q).is)} won by checkmate.` : 'The game is a draw.'
    const { best } = await tools.look(at)
    if (!best) return ''
    const san = h.move(best).san, ideas = ideasOf(at, san, q, at === fen ? g.history({ verbose: true }).at(-1) : null).slice(0, 2)
    return `The best move for ${who.to} is ${san}${ideas.length ? `. It ${list(ideas)}` : ''}.`
  }
  /** The best move, unless the coach would be telling its own plans while it thinks. */
  const advice = async () => (q.playing && !over && g.turn() !== q.color ? '' : bestLine())
  /** Other moves that are about as good as the best one, so that it does not sound like the only one. */
  const alsoGood = async (said: string): Promise<string> => {
    const best = /^The best move for .+? is ([^\s.]+)/.exec(said)?.[1]
    if (!best || best.endsWith('#') || !tools.several) return said
    const rows = await tools.several(fen).catch(() => []), also = rows.filter((r) => equal(rows[0], r, g.turn())).map((r) => new Chess(fen).move(r.moves[0]).san).filter((s) => s !== best.replace(/[.,]$/, '')).slice(0, 2)
    return also.length ? `${said} ${list(also)} ${also.length > 1 ? 'are' : 'is'} about as good.` : said
  }
  const count = (): string => {
    const sum = (c: Color) => g.board().flat().reduce((a, p) => a + (p?.color === c ? WORTH[p.type] : 0), 0)
    const me = q.color ?? 'w', by = sum(me) - sum(other(me)), who = nameFor(by < 0 ? other(me) : me, q)
    return by ? `${capital(who.is)} ${who.is === 'you' ? 'are' : who.is === 'I' ? 'am' : 'is'} ahead by ${Math.abs(by)} ${Math.abs(by) === 1 ? 'point' : 'points'} of material, counting a pawn as 1, a knight or bishop as 3, a rook as 5 and a queen as 9.` : 'Both sides have the same amount of material.'
  }

  /** Whether a side can take something, checked with Stockfish and not only on that square. */
  const canTake = async (at: string, by: Color, fits: (m: Move) => boolean, what: string, after = ''): Promise<string> => {
    const h = new Chess(at), who = nameFor(by, q), mine = h.turn() === by
    const start = after ? `After ${after}, ${who.is}` : capital(who.is)
    if (h.isGameOver()) return bestLine(at)
    const board = mine ? at : passed(at)?.fen()
    if (!board) return `${capital(nameFor(h.turn(), q).has)} king is in check, so that comes first.`
    const hits = new Chess(board).moves({ verbose: true }).filter((m) => m.captured && fits(m))
    if (!hits.length) return `${start} cannot take ${what} right now.`
    const lan = await tools.among(board, hits.map((m) => m.lan)), m = hits.find((x) => x.lan === lan) ?? hits[0]
    const k = new Chess(board)
    k.move(m.lan)
    const [now, then] = await Promise.all([tools.look(at), tools.look(k.fen())])
    const gain = chance(then, by) - chance(now, by), first = mine ? '' : ` It is ${nameFor(h.turn(), q).has} move first.`
    if (k.isCheckmate()) return `${start} can play ${m.san}, which is checkmate.${first}`
    if (mine ? gain > -10 : gain >= 5) return `${start} can play ${m.san}, ${takes(board, m, q, 'taking', mine ? g.history({ verbose: true }).at(-1) : null)}.${first}`
    const reply = then.best ? k.move(then.best) : null
    const cost = gainOf(board, m) <= 0 ? ', but would win nothing by it' : ', but it would not pay off'
    return `${start} could take ${what} with ${m.san}${cost}${reply ? `, because ${nameFor(reply.color, q).is} could answer with ${reply.san}` : ''}.${first}`
  }
  /** What a side is up to: the move it would play if it were its turn, when that would really change something. */
  const threat = async (by: Color): Promise<string> => {
    if (over) return bestLine()
    const who = nameFor(by, q), be = who.is === 'I' ? 'am' : who.is === 'you' ? 'are' : 'is'
    if (g.turn() === by) return bestLine()
    const free = passed(fen)
    if (!free) return `${capital(nameFor(g.turn(), q).has)} king is in check, so that comes first. ${await bestLine()}`
    const [now, then] = await Promise.all([tools.look(fen), tools.look(free.fen())])
    const gain = chance(then, by) - chance(now, by)
    const mates = then.mate !== undefined && Math.sign(then.mate) === (by === 'w' ? 1 : -1)
    if (!then.best || (gain < 12 && !(mates && now.mate === undefined))) return `${capital(who.is)} ${be} not threatening anything serious right now.`
    const at = free.fen(), m = free.move(then.best)
    // Moving out of danger is not a threat.
    const calm = !mates && !m.captured && !ideasOf(at, m.san, q).some((i) => /^(attacks|puts|pins|makes)/.test(i))
    const does = free.isCheckmate() ? ', which is checkmate' : mates ? ', which starts a forced checkmate' : m.captured ? `, ${takes(at, m, q, 'taking')}` : (() => { const i = ideasOf(at, m.san, q).slice(0, 2); return i.length ? `, which ${list(i)}` : '' })()
    return calm ? `${capital(who.is)} ${be} not threatening anything serious, but would like to play ${m.san}${does}.` : `${capital(who.is)} ${be} threatening ${m.san}${does}.`
  }

  const topics = topicsOf(text)
  const me = q.color ?? g.turn(), foe = other(me)
  /** Which side a word such as "you" means. In a review "you" is anybody. */
  const side = (word: string | undefined): Color | null => {
    const w = word?.toLowerCase() ?? ''
    return /^(i|we|my|me)$/.test(w) ? me : w === 'white' ? 'w' : w === 'black' ? 'b' : /^(they|he|she|their|his|her)$|opponent/.test(w) || (/^(you|your)$/.test(w) && q.playing) ? foe : null
  }
  const WHO = /\b(i|we|you|they|he|she|white|black|(?:my|the) opponent)\b/gi
  /** The side named last before a place in the question. */
  const before = (at: number) => side([...text.slice(0, at).split(/[,;.?]/).at(-1)!.matchAll(WHO)].at(-1)?.[1])
  const kinds = (of: string) => (Object.keys(NAMES) as Array<keyof typeof NAMES>).filter((t) => new RegExp(`\\b${NAMES[t]}s?\\b`, 'i').test(of))
  const places = (of: string): string[] => of.match(/\b[a-h][1-8]\b/g) ?? []

  // "Can you take my queen after Nxe5?", "What if you play e5 after Be3?": first the player's move, then what the other side can do.
  const plan = !over && g.turn() === me ? typed.find((t) => !t.wide && /\b(after|(if|when|once) (i|we)( \w+){0,2}|(if|when|once) (i|we)( \w+){0,2} (to|with)|(can|could|should|may) i( \w+)?)\s*$/i.test(text.slice(0, t.at))) : undefined
  const firsts = plan ? g.moves({ verbose: true }).filter(plan.fits) : []
  if (plan && firsts.length === 1) {
    const rest = text.slice(0, plan.at) + ' '.repeat(plan.text.length) + text.slice(plan.at + plan.text.length), m = firsts[0], h = new Chess(fen)
    h.move(m.lan)
    const next = typed.find((t) => t !== plan && !t.wide && h.moves({ verbose: true }).some(t.fits) && before(t.at) === foe)
    if (next) {
      const c: Choices = { before: [...q.moves, m.lan], moves: h.moves({ verbose: true }).filter(next.fits).slice(0, 2), kinds: [], notes: [`After ${m.san} it is ${nameFor(foe, q).has} move.`], played: null }
      return weigh(c)
    }
    const theirs = /\b(can|could|will|would|do|does) (you|they|he|she|white|black|(?:my|the) opponent)\b[^?]*?\b(take|capture|win|grab|get|trap)\b([^?]*)/i.exec(rest)
    const lost = /\b(lose|losing|hang|hanging|drop)\b([^?]*)/i.exec(rest)
    const object = theirs?.[4] ?? lost?.[2]
    if (object !== undefined && (kinds(object).length || places(object).length || /\b(it|that|something|anything)\b/i.test(object))) {
      const type = kinds(object), sq = places(object), it = !type.length && !sq.length && /\b(it|that)\b/i.test(object)
      const fits = (x: Move) => (it ? x.to === m.to : (!type.length || type.includes(x.captured as never)) && (!sq.length || sq.includes(x.to)))
      const label = it ? `${nameFor(me, q).has} ${NAMES[m.promotion ?? m.piece]} on ${m.to}` : type.length ? `${nameFor(me, q).has} ${NAMES[type[0]]}${sq.length ? ` on ${sq[0]}` : ''}` : 'anything'
      return `${await canTake(h.fen(), foe, fits, label, m.san)} ${compareChoices({ notes: [], played: null }, [await moment(q.startFen, [...q.moves, m.lan])], q)}`
    }
    if (/\b(what|how)\b/i.test(rest) && /\b(after|if|when|once)\b/i.test(rest) && typed.length === 1) return `${await weigh({ before: q.moves, moves: [m], kinds: [], notes: [], played: null })} ${(await bestLine(h.fen())).replace(/^The best move for (.+?) is/, h.isGameOver() ? '$&' : 'Then the best move for $1 is')}`.trim()
  }

  // "Can you play Bxd1?" while it is the player's move.
  if (!over && g.turn() === me) {
    const free = passed(fen), theirs = free ? typed.filter((t) => !t.wide && before(t.at) === foe && !/\b(did|why|just|have|has|had)\b/i.test(text) && free.moves({ verbose: true }).some(t.fits)) : []
    if (free && theirs.length && theirs.length === typed.length) {
      const moves = theirs.flatMap((t) => free.moves({ verbose: true }).filter(t.fits)).slice(0, 3)
      return weigh({ before: [], moves, kinds: [], notes: [`It is ${nameFor(me, q).has} move first. This is how things stand if ${nameFor(foe, q).is} could play ${list(moves.map((m) => m.san))} at once.`], played: null }, free.fen())
    }
  }

  const yes = /^\W*(?:(?:so|and|but|ok|okay|then|hey|coach|well|no|hmm|wait|now)\W+)*(?:should|shall|can|could|may) (?:i|we)\b/i.test(text) && !/\bor\b|\bnot\b/i.test(text)
  // "Is it bad to …?" wants the other yes. A question that offers both gets neither.
  const bad = /\b(bad|wrong|hurt\w*|harm\w*|mistake|dumb|stupid|terrible|error)\b/i.test(text), nice = /\b(good|right|help\w*|smart|wise|okay|ok|fine|worth)\b/i.test(text)
  const asked = (answer: string) => (!bad ? answer : answer.replace(/^(Yes|No|Not at that moment|You can, but there is something better)\. ?/, (_, a: string) => (nice || a.startsWith('You') ? '' : a === 'Yes' ? 'No. ' : 'Yes. ')))
  // Winning something back can take more than one move, so this follows Stockfish's line and not only the captures at hand.
  if (!over && /\b(win|get|gain|take|recover|regain|have)\b[^?.]*\bback\b/i.test(text) && !typed.some((t) => !t.wide) && !/\b(take back|get back (in|into|to)|come back|go back|back rank|fight(ing)? back)\b/i.test(text)) {
    // "Can you win it back?" is about the other side.
    const by = side(/\b(?:can|could|will|do|does|did) (i|we|you|they|he|she|white|black|(?:my|the) opponent)\b/i.exec(text)?.[1]) ?? me, them = nameFor(other(by), q)
    const type = kinds(text)[0] as PieceSymbol | undefined, need = type && type !== 'k' ? WORTH[type] : 1, e = await tools.look(fen), h = new Chess(fen)
    const line = (e.line ?? (e.best ? [e.best] : [])).map((u) => h.move(u)), mine = line.findIndex((m) => m.color === by)
    const it = type ? `the ${NAMES[type]}` : 'it', first = g.turn() === by ? '' : `It is ${them.has} move first. `
    const start = line[mine]?.before, wins = start ? lineWins(start, line.slice(mine).map((m) => m.lan)) : 0
    let sum = 0
    const at = line.findIndex((m, i) => i >= mine && (sum += (m.captured ? WORTH[m.captured] : 0) * (m.color === by ? 1 : -1)) >= need && m.color === by)
    const asks = /^\W*(can|could|is|will|do|am)\b/i.test(text), you = nameFor(by, q)
    if (wins >= need && at >= 0) {
      const way = line.slice(mine, at + 1)
      return `${first}${asks ? 'Yes. ' : ''}${way.length === 1 ? `${capital(you.is)} can play ${way[0].san}, ${takes(way[0].before, way[0], q, 'taking', way[0].before === fen ? g.history({ verbose: true }).at(-1) : null)}.` : `${way[0].san} is the way to do it. If ${them.is} ${them.is === 'I' || them.is === 'you' ? 'answer' : 'answers'} ${way[1].san}, ${way.length === 3 ? `then ${way[2].san} takes ${them.has} ${NAMES[way[2].captured!]}.` : `the line goes on with ${list(way.slice(2).map((m) => m.san))}, and ${you.is} ${you.is === 'your opponent' ? 'has' : 'have'} won it back.`}`}`
    }
    return `${first}${asks ? 'No. ' : ''}I do not see a way to win ${it} back by force right now. ${await advice()}`.trim()
  }
  if (/\bwas (it (right|good|bad|wrong) to castle|castling)\b|\bcastling (was )?(a )?(good|bad|right|wrong|mistake)\b/i.test(text)) {
    const h = new Chess(q.startFen), at = q.moves.map((m) => h.move(m)).findLastIndex((m) => m.color === me && (m.isKingsideCastle() || m.isQueensideCastle()))
    if (at < 0) return `${capital(nameFor(me, q).is)} ${nameFor(me, q).is === 'you' ? 'have' : 'has'} not castled in this game.`
    const m = await moment(q.startFen, q.moves.slice(0, at + 1)), n = m.fenBefore.split(' ')[5], good = m.verdict === 'best' || m.verdict === 'good'
    return asked(`${good ? 'Yes' : 'Not at that moment'}. Castling on move ${n} was ${m.verdict === 'best' ? 'the best move' : m.verdict === 'good' ? 'a good move' : m.verdict === 'inaccuracy' ? 'an inaccuracy' : `a ${m.verdict}`}. ${good ? `It put ${nameFor(me, q).own} king in a safer place.` : whyBad(m, q).join(' ')}`.trim())
  }
  // "Is trading queens good for me?"
  const swap = /\b(trading|exchanging|swapping|trade|exchange|swap)( off)?( the| our| my| of)? (queens?|rooks?|bishops?|knights?|pieces)\b|\b(queens?|rooks?|bishops?|knights?|pieces) (trade|exchange|swap)s?\b/i.exec(text)
  if (!over && swap && /\b(good|bad|help\w*|favor|benefit|worth|smart|wise|hurt|okay|ok|fine|idea|mistake|wrong)\b/i.test(text) && !typed.some((t) => !t.wide)) {
    const type = kinds(swap[0])[0], at = g.turn() === me ? g : passed(fen), what = type ? `${NAMES[type]}s` : 'pieces'
    const moves = (at?.moves({ verbose: true }) ?? []).filter((m) => m.captured && (type ? m.piece === type && m.captured === type : m.piece !== 'p' && WORTH[m.piece] === WORTH[m.captured]))
    const diff = g.board().flat().filter((p) => p !== null && p.type !== 'k').reduce((n, p) => n + WORTH[p!.type] * (p!.color === me ? 1 : -1), 0)
    const you = nameFor(me, q), rule = diff >= 2 ? `${capital(you.is)} ${you.is === 'you' ? 'are' : 'is'} ahead in material, and trades usually help the side that is ahead.` : diff <= -2 ? `${capital(you.is)} ${you.is === 'you' ? 'are' : 'is'} behind in material, and trades usually help the side that is ahead.` : 'Material is about even, so it depends on whose pieces are left standing better.'
    if (!moves.length) return `${capital(you.is)} cannot trade ${what} right now. ${rule} ${await advice()}`.trim()
    if (g.turn() !== me) return `It is ${nameFor(foe, q).has} move first. ${rule} ${await advice()}`.trim()
    return `${asked(await weigh({ before: q.moves, moves: [], kinds: [{ label: `trade ${what}`, moves }], notes: [], played: null }, q.startFen, true))} ${rule}`
  }
  // "Can I keep the pawn on c4?", "How do I save my knight?"
  const keep = /\b(keep|save|protect|defend|hold|hold on to|rescue)\b([^?]*)/i.exec(text)
  if (!over && keep && !/\b(was|were|did|had|have (i|we)|(should|could) (i|we) have)\b/i.test(text) && !/\b(king|game|draw|it all)\b/i.test(keep[2]) && !/\b(piece|pieces) safe\b/i.test(keep[2]) && (kinds(keep[2]).length || places(keep[2]).length)) {
    const type = kinds(keep[2]), spots = places(keep[2]), mine = g.board().flat().filter((p) => p !== null).filter((p) => p.color === me && p.type !== 'k')
    // A square that is named with a piece says which one is meant, and a square alone means what stands there.
    let wanted = mine.filter((p) => spots.includes(p.square) || (type.includes(p.type) && !mine.some((x) => x.type === p.type && spots.includes(x.square))))
    const you = nameFor(me, q), them = nameFor(foe, q)
    let called = list(wanted.map((p) => `${NAMES[p.type]} on ${p.square}`))
    /** Which of them the other side can win by taking, when it is their move. */
    const falls = (h: Chess, squares: string[]) => squares.filter((s) => h.moves({ verbose: true }).some((x) => x.to === s && x.captured && gainOf(h.fen(), x) > 0))
    if (wanted.length && wanted.length <= 4) {
      if (g.turn() !== me) { const now = falls(g, wanted.map((p) => p.square)); return now.length ? `It is ${them.has} move, and ${them.is} can win the ${list(wanted.filter((p) => now.includes(p.square)).map((p) => `${NAMES[p.type]} on ${p.square}`))} right now.` : `${capital(you.has)} ${called} cannot be won by taking right now.` }
      const free = passed(fen), first = free ? falls(free, wanted.map((p) => p.square)) : []
      const inCheck: string[] = []
      // Of two rooks, the one in danger is the one that needs saving.
      if (first.length) { wanted = wanted.filter((p) => first.includes(p.square)); called = list(wanted.map((p) => `${NAMES[p.type]} on ${p.square}`)) }
      else if (!free) {
        // In check there is no passing, so what counts is which pieces an answer to the check may lose.
        const may = new Set(g.moves({ verbose: true }).flatMap((m) => { const h = new Chess(fen); h.move(m.lan); return falls(h, wanted.filter((p) => p.square !== m.from).map((p) => p.square)) }))
        inCheck.push(...may)
        if (may.size) { wanted = wanted.filter((p) => may.has(p.square)); called = list(wanted.map((p) => `${NAMES[p.type]} on ${p.square}`)) }
      }
      const least = Math.min(...wanted.map((p) => WORTH[p.type]))
      const still = g.moves({ verbose: true }).filter((m) => { const h = new Chess(fen); h.move(m.lan); return !falls(h, wanted.map((p) => (p.square === m.from ? m.to : p.square))).length })
      const risk = free ? first : inCheck
      // Saving a rook is no use when the queen goes instead.
      const safe = still.filter((m) => { const h = new Chess(fen); h.move(m.lan); return Math.max(0, ...h.moves({ verbose: true }).filter((x) => x.captured).map((x) => gainOf(h.fen(), x))) - (m.captured ? WORTH[m.captured] : 0) < least })
      if (!risk.length) return `${capital(you.has)} ${called} ${wanted.length > 1 ? 'are' : 'is'} not in danger right now. ${await advice()}`.trim()
      const best = (await tools.look(fen)).best
      if (!safe.length) return `${/\bhow\b/i.test(text) ? 'There' : 'No, there'} is no move that keeps ${wanted.length > 1 ? 'all of that' : `the ${called}`} safe${still.length ? ' without losing as much somewhere else' : ''}. ${await advice()}`.trim()
      const pick = safe.find((m) => m.lan === best) ?? safe.find((m) => m.lan === (safe.length === 1 ? m.lan : ''))
      const lan = pick?.lan ?? await tools.among(fen, safe.map((m) => m.lan)), m = safe.find((x) => x.lan === lan) ?? safe[0], as = await moment(q.startFen, [...q.moves, m.lan])
      // Safe for one move is not much of an answer when Stockfish sees it go soon after.
      let took: Move | null = m
      const l = new Chess(as.fenAfter), held = new Set<string>(wanted.map((p) => (p.square === m.from ? m.to : p.square)))
      for (const u of (as.now.line ?? []).slice(0, 7)) {
        const x: Move = l.move(u), paid = took?.captured && took.to === x.to ? WORTH[took.captured] : 0
        took = x
        if (x.color === me && held.delete(x.from)) held.add(x.to)
        else if (x.color === foe && x.captured && WORTH[x.captured] > paid && held.has(x.to) && !l.moves({ verbose: true }).some((r) => r.to === x.to && r.captured && WORTH[x.piece] >= WORTH[x.captured!])) return `Not for long. ${m.san} keeps it for the moment, but Stockfish expects ${them.is === 'you' ? 'you' : them.is === 'I' ? 'me' : them.is} to take the ${NAMES[x.captured]} on ${x.to} with ${x.san} soon after.${m.lan === best ? ` ${m.san} is still the best move.` : ` ${await advice()}`}`
      }
      const good = as.verdict === 'best' || as.verdict === 'good', lost = chance(as.now, me) < 35
      return `${/\bhow\b/i.test(text) ? '' : 'Yes. '}${m.san} keeps the ${called} safe for now${m.lan === best ? ', and it is also the best move' : good && !lost ? ', and it is a good move' : ''}.${m.lan === best ? '' : ` ${good ? '' : `But it costs too much elsewhere. `}${await advice()}`}`.trim()
    }
  }
  // "Did I just lose a pawn for nothing?"
  const gone = /\bdid (i|we) (\w+ )?(lose|drop|hang|give away|give up) (a|my|the) (queen|rook|bishop|knight|pawn|piece)\b|\bhow did (i|we) (\w+ ){0,3}(lose|drop|hang) (a|my|the) (queen|rook|bishop|knight|piece|pawn)\b/i.exec(text)
  if (gone && q.moves.length) {
    const word = (gone[5] ?? gone[10]).toLowerCase(), type = kinds(word)[0] as PieceSymbol | undefined, h = new Chess(q.startFen), played = q.moves.map((m) => h.move(m)), you = nameFor(me, q), them = nameFor(foe, q)
    const i = played.findLastIndex((m) => m.color === foe && m.captured && (type ? m.captured === type : WORTH[m.captured] >= 3))
    if (i < 0) return `${capital(you.is)} ${you.is === 'you' ? 'have' : 'has'} not lost a ${word} in this game.`
    const balance = (c: Chess) => c.board().flat().reduce((sum, p) => sum + (p ? WORTH[p.type] * (p.color === me ? 1 : -1) : 0), 0)
    const x = played[i], down = balance(new Chess(q.startFen)) - balance(g), n = x.before.split(' ')[5]
    const out = [`${capital(them.is)} took ${you.own} ${NAMES[x.captured!]} with ${x.san} on move ${n}.`]
    // Asked whether it was for nothing, the answer starts with yes or no.
    const plain = /\bfor (nothing|free)\b/i.test(text) && !/^\W*how\b/i.test(text), say = (yes: boolean) => { if (plain) out[0] = `${yes ? 'Yes' : 'No'}. ${out[0]}` }
    if (down <= 0) say(false)
    if (down <= 0) out.push(`${capital(you.is)} got as much for it, so nothing is lost.`)
    else if (!over) {
      const e = await tools.look(fen), line = e.line ?? [], from = g.turn() === me ? 0 : 1, l = new Chess(fen)
      if (from && line[0]) l.move(line[0])
      if (line.length > from && lineWins(l.fen(), line.slice(from)) >= Math.min(down, WORTH[x.captured!])) { l.move(line[from]); say(false); out.push(`${capital(you.is)} can win it back, starting with ${l.history().at(-1)}.`) }
      else {
        // A side that stands well anyway got something else for it, as in a gambit.
        const fine = chance(e, me) >= 45
        say(!fine)
        out.push(`I do not see a way to win it back by force${plain && fine ? `, but ${standing(e, q)}` : ''}.`)
      }
    }
    const slip = i > 0 && played[i - 1].color === me ? await moment(q.startFen, q.moves.slice(0, i)) : null
    if (slip && slip.verdict !== 'best' && slip.verdict !== 'good') out.push(`The move before it, ${slip.san}, was ${slip.verdict === 'inaccuracy' ? 'an inaccuracy' : `a ${slip.verdict}`}.${slip.bestSan ? ` ${slip.bestSan} was better.` : ''}`)
    return out.join(' ')
  }
  const choices = choicesIn(q)
  if (choices) {
    const only = !choices.moves.length && !choices.kinds.length
    if (only) return over ? choices.notes.join(' ') : `${choices.notes.join(' ')} ${await advice()}`.trim()
    const said = await weigh(choices, q.startFen, yes && choices.moves.length + choices.kinds.length === 1)
    // "…or do I lose my queen?"
    const risk = /\b(?:lose|losing|hang|drop) (?:my|the) (king|queen|rook|bishop|knight|pawn)\b/i.exec(text), named = /\b([KQRBN]?[a-h]?[1-8]?x?[a-h][1-8]|O-O(?:-O)?)[+#]?(?= (?:is|would|was)\b)/.exec(said)?.[0]
    if (risk && named && !choices.played) {
      const h = new Chess(fen)
      try { h.move(named) } catch { return said }
      const type = kinds(risk[1])[0]
      return `${said} ${await canTake(h.fen(), foe, (m) => m.captured === type, `${nameFor(me, q).has} ${NAMES[type]}`, named)}`
    }
    return said
  }

  const has = (r: RegExp) => r.test(text)
  if (has(/\b(what|which|is this|name)\b.*\bopening\b/i) && !has(/\b(should|best|good for|learn|play against)\b/i) && q.moves.length) {
    const name = openingName(q.moves)
    return `${name ? `This is the ${name.replace(/^The /, '')}.` : 'This does not follow an opening I know by name.'}${over ? '' : ` Right now, ${standing(await tools.look(fen), q)}.`}`
  }
  if (has(/\bposition\b/i) && topics.includes('move') && !has(/\b(move|was|did|were|have)\b/i)) topics.splice(0, topics.length, 'standing')
  if (/\b(is|was) (this|it|that) (a )?(win|won|draw|drawn|loss|lost|equal)\b.*\bor\b/i.test(text)) topics.splice(0, topics.length, 'standing')
  if (topics.includes('standing') && !has(/\b(moves?|play(ed)?|mistake|blunder|did|was|were|[KQRBN]?x?[a-h][1-8])\b/)) topics.splice(0, topics.length, 'standing')
  // Why a move was good or bad is for the model, as long as there is a move.
  if (topics.includes('move') && q.moves.length && !has(/\bpinned\b|\bearlier\b/i)) return null
  if (has(/\b(check)?mate\b/i) && has(/\b(is there|can|could|do|have|see|find|any|close to|how (do|can))\b/i) && !has(/\bwhat('s| is)\b/i) && !over) {
    const e = await tools.look(fen)
    if (e.mate === undefined) return `${has(/\bhow\b/i) ? 'I do not see a forced checkmate right now' : 'No, I do not see a forced checkmate right now'}. ${await advice()}`.trim()
    const by: Color = e.mate > 0 ? 'w' : 'b', n = Math.abs(e.mate), who = nameFor(by, q)
    return `${capital(who.is)} can force checkmate in ${n} ${n === 1 ? 'move' : 'moves'}. ${await advice()}`.trim()
  }
  if (has(/\b(trapped|stuck|have (any )?(safe )?(squares|moves)|escape|get out)\b/i) && !over && kinds(text).length) {
    const type = kinds(text), spots = places(text), owner = has(/\b(your|their|his|her|opponent's)\b/i) ? foe : me
    const at = g.turn() === owner ? fen : passed(fen)?.fen()
    if (at) {
      const all = new Chess(at).moves({ verbose: true })
      return g.board().flat().filter((p) => p !== null).filter((p) => p.color === owner && (spots.length ? spots.includes(p.square) : type.includes(p.type))).map((p) => {
        const its = `${capital(nameFor(owner, q).has)} ${NAMES[p.type]} on ${p.square}`, mine = all.filter((m) => m.from === p.square)
        // A square is safe when the other side wins nothing by taking there.
        const safe = mine.filter((m) => { const h = new Chess(at); h.move(m.lan); return !h.moves({ verbose: true }).some((x) => x.captured && x.to === m.to && gainOf(h.fen(), x) > (m.captured ? WORTH[m.captured] : 0)) })
        return !mine.length ? `${its} cannot move right now.` : safe.length ? `${its} has ${safe.length} safe ${safe.length === 1 ? 'move' : 'moves'}: ${list(safe.slice(0, 5).map((m) => m.san))}${safe.length > 5 ? ' among them' : ''}.` : `${its} has no safe square to go to.`
      }).join(' ') || `${capital(nameFor(owner, q).is)} ${owner === me && q.color ? 'have' : 'has'} no such piece.`
    }
  }
  if (has(/\bthreat\w*\b|\bwhat (do|does|are|is) (you|they|he|she|my opponent|the opponent|white|black) (want|wants|trying|planning|plan|up to|doing|going|after|aiming)\b|\b(worried|worry|watch out|careful|look out)\b|\b(your|their|opponent's) (plan|idea|threat|attack|aim|goal)\b/i)) {
    const own = has(/\b(am i|do i|can i|are we) (\w+ )?threaten|\bmy threat/i)
    const named = /\b(?:are|is|do|does|can|could) (white|black)\b/i.exec(text)?.[1]
    const by = named ? side(named)! : own ? me : foe
    const said = await threat(by)
    return by === foe && g.turn() === me && !said.includes('The best move') ? `${said} ${await bestLine()}` : said
  }
  if (topics.includes('standing')) {
    if (over) return bestLine()
    const e = await tools.look(fen), out = [`Right now, ${standing(e, q)}.`]
    if (has(/\b(much|far|many|points|material|up|down|count|pieces|pawns)\b/i)) out.unshift(count())
    if (has(/\b(can|should|resign|give up|over|win|save|hold|lost|hopeless)\b/i)) {
      const mine = chance(e, me), lost = e.mate !== undefined && Math.sign(e.mate) !== (me === 'w' ? 1 : -1)
      out.push(q.color === null ? '' : lost || mine < 10 ? 'It will be hard to save against good play, but opponents make mistakes too.' : mine < 35 ? 'You can still fight back.' : mine < 65 ? 'Either side can still win.' : 'You have good chances to win.')
    }
    out.push(await advice())
    return out.filter(Boolean).join(' ')
  }
  if (has(/\bpinned\b/i) && !over) {
    const type = kinds(text), spots = places(text), owner = has(/\b(your|their|his|her|opponent's)\b/i) ? foe : me
    const said = g.board().flat().filter((p) => p !== null).filter((p) => p.type !== 'k' && p.color === owner && (spots.length ? spots.includes(p.square) : type.length ? type.includes(p.type) : true)).flatMap((p) => {
      const its = `${nameFor(p.color, q).has} ${NAMES[p.type]} on ${p.square}`, by = pin(g, p.square)
      return by ? [`${capital(its)} is pinned to ${nameFor(p.color, q).own} ${NAMES[by.behind]} by ${nameFor(other(p.color), q).has} ${NAMES[by.pinner]} on ${by.from}.`] : type.length || spots.length ? [`${capital(its)} is not pinned.`] : []
    })
    return said.length ? said.join(' ') : 'Nothing is pinned right now.'
  }
  if (topics.includes('danger') && !has(/\bdid (i|we) (\w+ )?(win|get|gain|take|grab)\b/i) && !has(/\bhow did\b/i) && !has(/\bshould (i|we) (attack|defend|go for)\b/i)) {
    if (over) return bestLine()
    const low = text.toLowerCase(), spots = places(low)
    const object = /\b(?:take|takes|capture|captures|win|grab)\b(.*)/.exec(low)?.[1]
    const type = object !== undefined && kinds(object).length ? kinds(object) : object !== undefined && kinds(low).length ? [] : kinds(low)
    // Whose piece it is: "my queen" is the player's, and "can I take the queen" is about the other side's.
    const taker = side(/\b(?:can|could|will|would|do|does|may) (?:\w+ )??(i|we|you|they|he|she|white|black|(?:my|the) opponent)\b/i.exec(text)?.[1])
    const owner = object !== undefined && taker ? other(taker) : /\bmy\b/.test(low) ? me : /\b(their|your|his|her|opponent's)\b/.test(low) ? foe : null
    const fits = g.board().flat().filter((p) => p !== null).filter((p) => (spots.length ? spots.includes(p.square) : type.includes(p.type)) && (!owner || p.color === owner || spots.length > 0)).slice(0, 3)
    const out: string[] = []
    if (fits.length) for (const p of fits) {
      const its = `${nameFor(p.color, q).has} ${NAMES[p.type]} on ${p.square}`
      if (p.type === 'k') { const hit = g.isCheck() && p.color === g.turn(); out.push(`${capital(its)} is ${hit ? '' : 'not '}in check.`); if (!hit && g.turn() === p.color) out.push(await threat(other(p.color))); continue }
      out.push(await canTake(fen, other(p.color), (m) => (m.isEnPassant() ? `${m.to[0]}${m.from[1]}` : m.to) === p.square, its))
      // Of two knights, the one that can be taken is the one that matters.
      if (p === fits.at(-1) && out.some((o) => !/ cannot take /.test(o))) out.splice(0, out.length, ...out.filter((o) => !/ cannot take /.test(o)))
    } else {
      // What can be won: the side to move first, then what the other side is after.
      const captures = g.moves({ verbose: true }).filter((m) => m.captured && gainOf(fen, m) > 0)
      const mover = nameFor(g.turn(), q)
      if (captures.length) {
        const lan = await tools.among(fen, captures.map((m) => m.lan)), m = await moment(q.startFen, [...q.moves, lan])
        const move = captures.find((x) => x.lan === lan)!
        if (m.verdict === 'best' || m.verdict === 'good') out.push(`${capital(mover.is)} can play ${m.san}, ${takes(fen, move, q, 'taking', g.history({ verbose: true }).at(-1))}.`)
      }
      if (!out.length) out.push(`${capital(mover.is)} cannot safely win anything by taking right now.`)
      if (g.isCheck()) out.unshift(`${capital(mover.has)} king is in check.`)
      else out.push(await threat(other(g.turn())))
    }
    // Asked how to deal with it, the best move is part of the answer.
    if (has(/\b(how|should|what)\b/i)) out.push(await bestLine())
    return [...new Set(out)].join(' ')
  }
  // A question that looks back is not one about the next move, whatever words it shares with one.
  const past = has(/\b(was|were|did|had|have (i|we|they|you))\b/i) && !has(/\b(now|next|(should|can|could|shall|do) (i|we)(?! have\b))\b/i)
  if (!past && (topics.includes('next') || topics.includes('danger'))) return `${q.playing && !over && g.turn() === me && has(/\byour (next )?move\b|\b(will|would|are) you (going to )?(play|do|move)\b/i) ? 'That depends on what you play. ' : ''}${q.color && g.turn() !== q.color && !over ? `It is ${nameFor(g.turn(), q).has} move now. ` : ''}${await alsoGood(await advice())}`.trim()
  if (await asksHere(q)) return `Right now, ${standing(await tools.look(fen), q)}. ${await advice()}`.trim()
  if ((wordFor(text) && !q.color) || (wordFor(text) && !has(/\b(i|my|this|here|now)\b/i)) || has(GENERAL)) return null
  if (tools.known?.(text) && !tied(text)) return null
  // Nothing fits, so this says so and gives what is most often wanted.
  return over ? `I am not sure what you mean. ${await bestLine()}` : `${UNSURE} Right now, ${standing(await tools.look(fen), q)}. ${await advice()}`.trim()
}

