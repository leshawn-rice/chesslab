// Explains a mistake from the person's own game in practice: first what the strongest move does, and then what their own move did
// instead. Everything said comes from the board or from Stockfish's look at the two positions. When neither shows a reason, it only
// says how the two moves compare.
import { Chess, type Move, type Square } from 'chess.js'
import { between, capital, gainOf, ideasOf, nameFor, other, passed, standing, takes, threatOn, whyBad, type Company } from './facts'
import { NAMES } from './bots'
import { follow, tactic } from './lesson-of'
import { winChance, type Evaluation } from './review'
import { lineWins } from './weakness'

export interface Mistake { fen: string; uci: string; bestUci: string; /** The move before it. */ came: Move | null; was: Evaluation; now: Evaluation }
/** `best` may be empty. Both are whole sentences. */
export interface Why { best: string; yours: string }

const WORTH = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }
const FREE = / (for free|in return|for (a|your|White's|Black's) \w+)$/
/** Two reasons as one sentence. A reason that has a comma in it gets one after it, too. */
const both = ([a, b]: string[]) => (b ? `${a}${a.includes(', ') ? ',' : ''} and ${b}` : a)
/** What a line wins. Too many moves are hard to follow, above all when they are read aloud, so then only the first one is named. */
const said = (w: NonNullable<ReturnType<typeof follow>>, who: string) => (w.later ? `a longer line that starts with ${w.moves.split(/,? and |, /)[0]} and wins ${w.back}${w.what} for ${who}.` : `${w.moves}, which wins ${w.back}${w.what} for ${who}.`)
const count = (n: number) => `${n} ${n === 1 ? 'move' : 'moves'}`

/** Whether the side that starts a line has lost nothing at its end, also when the other side can still take something there. */
function holds(fen: string, line: string[]): boolean {
  const g = new Chess(fen), me = g.turn()
  let sum = 0
  for (const uci of line) {
    const x = g.move(uci)
    sum += ((x.captured ? WORTH[x.captured] : 0) + (x.promotion ? WORTH[x.promotion] - 1 : 0)) * (x.color === me ? 1 : -1)
  }
  const next = g.turn() === me ? null : threatOn(g)
  return sum - (next ? gainOf(g.fen(), next) : 0) >= 0
}

export function whyBetter({ fen, uci, bestUci, came, was, now }: Mistake): Why {
  const color = new Chess(fen).turn(), foe = other(color), sign = color === 'w' ? 1 : -1, v: Company = { color, playing: false, colors: true }, them = nameFor(foe, v)
  const g = new Chess(fen), mine = g.move(uci), h = new Chess(fen), best = h.move(bestUci)
  const chance = (e: Evaluation) => Math.round(sign === 1 ? winChance(e) : 100 - winChance(e))
  const mates = (e: Evaluation) => e.mate !== undefined && e.mate * sign > 0
  const reply = now.best && !g.isGameOver() ? new Chess(g.fen()).move(now.best) : null

  // What the move lost, if the answer to it takes something and Stockfish's line does not win that back.
  const took = mine.captured ? WORTH[mine.captured] : 0, answer = now.line ?? []
  const back = answer.length >= 3 && lineWins(g.fen(), answer) <= took
  // The same capture may win as much after the better move. Then it is not what was wrong with this one.
  const anyway = !!reply?.captured && !h.isGameOver() && h.moves({ verbose: true }).some((x) => x.to === reply.to && x.captured === reply.captured && gainOf(h.fen(), x) >= gainOf(g.fen(), reply))
  const lost = !now.draw && now.mate === undefined && reply?.captured && !back && !anyway && gainOf(g.fen(), reply) > took ? reply : null

  const costs = lost || anyway || now.draw || now.mate !== undefined ? null : follow(g.fen(), now.line, took)

  const good: string[] = []
  const wins = was.draw || mates(was) ? null : follow(fen, was.line, 0)
  if (h.isCheckmate()) good.push('It is checkmate.')
  else if (mates(was)) good.push(`It forces checkmate in ${count(was.mate! * sign)}.`)
  else {
    // A capture can win a piece on its own square and still give it back elsewhere. Then only the capture itself is a fact.
    const free = best.captured && (was.line?.length ?? 0) >= 3 && lineWins(fen, was.line!) < gainOf(fen, best)
    // When Stockfish's line takes back at once, what the capture costs belongs to it.
    const on = (k: number) => was.line?.[k]?.slice(2, 4) === best.to
    const mark = best.captured ? `${them.has} ${NAMES[best.captured]} on ${best.to}` : ''
    const swap = !best.captured || best.promotion || best.isEnPassant() || (came?.captured && came.to === best.to) || !on(1) || (!free && gainOf(fen, best) === WORTH[best.captured]) ? ''
      : best.piece === best.captured ? `trades ${NAMES[best.piece]}s on ${best.to}`
      : on(2) ? (gainOf(fen, best) >= 2 ? `takes ${mark} for your ${NAMES[best.piece]}` : `starts an exchange on ${best.to}`)
      : WORTH[best.piece] === WORTH[best.captured] ? `trades your ${NAMES[best.piece]} for ${mark}`
      : WORTH[best.piece] > WORTH[best.captured] ? `gives your ${NAMES[best.piece]} for ${mark}` : `takes ${mark} for your ${NAMES[best.piece]}`
    /** Taking back what was just taken, when it wins nothing else for sure. */
    const again = came?.captured && came.to === best.to && best.captured && (free || gainOf(fen, best) - WORTH[came.captured] < 1) ? `takes back on ${best.to}` : ''
    const guards = (sq: Square) => h.attackers(sq, color).length > new Chess(fen).attackers(sq, color).length
    const also = ideasOf(fen, mine.san, v, came)
    /** Whether the move that was played did the same. Then it is no reason to prefer the other one. */
    const shared = (i: string): boolean => {
      const squares = (i.match(/\b[a-h][1-8]\b/g) ?? []) as Square[]
      if (/^(protects|removes)/.test(i)) return g.get(squares[0])?.color === color && !threatOn(g, squares[0])
      if (i.startsWith('attacks')) { const same = also.find((x) => x.startsWith('attacks')); return !!same && squares.every((q) => same.includes(q)) }
      if (i.endsWith('out of danger')) return mine.from === best.from ? also.includes(i) : !threatOn(g, best.from)
      return also.includes(i)
    }
    // What a piece attacks or pins is no reason for a capture when that piece is taken next.
    const gone = !!best.captured && on(1)
    let ideas = ideasOf(fen, best.san, v, came).filter((i) => !shared(i) && !(gone && /^(attacks|pins)/.test(i))).slice(0, 3).map((i) => {
      if (i.startsWith(`takes ${them.has}`)) return again || swap || (free ? i.replace(FREE, '') : i)
      const kept = /^protects your (\w+) on (..)$/.exec(i)
      return kept && !guards(kept[2] as Square) ? `keeps your ${kept[1]} on ${kept[2]} safe` : i
    })
    // The piece that was lost is the reason, so what the better move does for it comes first.
    const at = lost && lost.to !== mine.to && !lost.isEnPassant() ? lost.to : null, p = at ? h.get(at) : null
    if (p?.color === color && at !== best.to && !threatOn(h, at!)) {
      const known = ideas.findIndex((i) => i.includes(`${NAMES[p.type]} on ${at}`) && /^(protects|keeps|removes)/.test(i))
      const says = known >= 0 ? ideas[known] : guards(at!) ? `protects your ${NAMES[p.type]} on ${at}` : `keeps your ${NAMES[p.type]} on ${at} safe`
      ideas = [...ideas.filter((_, i) => i !== known).slice(0, 1), says]
    } else if (at === best.from && !best.captured && !ideas.some((i) => i.startsWith('moves'))) {
      const before = passed(fen)
      ideas = [`moves your ${NAMES[best.piece]} away from ${at}${before && threatOn(before, at) ? ', where it could be taken' : ''}`, ...ideas]
    }
    // What the other move allowed, and this one does not, is the best reason there is.
    const matedIn = !now.draw && now.mate !== undefined && !mates(now) && (was.mate === undefined || mates(was))
    if (matedIn) good.push(reply?.san.endsWith('#') ? `It stops ${reply.san}.` : 'It prevents a forced checkmate.')
    if (ideas.length) good.push(`It ${both(ideas)}.`)
    const idea = wins ? tactic(fen, was, came && { to: came.to, captured: !!came.captured }) : null
    if (idea) good.push(`It ${idea.motif === 'pin' ? 'uses a pin' : idea.motif === 'trapped' ? 'traps a piece' : `leads to ${idea.what}`}: ${idea.line}.${idea.held(nameFor(foe, v), nameFor(color, v))}`)
    // Taking something for free already says what is won.
    else if (wins && !(best.captured && !free && gainOf(fen, best) >= wins.points)) good.push(`Stockfish expects ${said(wins, 'you')}`)
    else if (swap.startsWith('gives') && ideas.includes(swap)) good.push('It gives up material, but Stockfish still prefers it.')
    if (!good.length && reply && (lost || (costs && !costs.back))) {
      // After the better move, the line must not lose anything either, beyond what that move took itself.
      const kept = (was.line?.length ?? 0) >= 4 && lineWins(h.fen(), was.line!.slice(1)) <= (best.captured ? WORTH[best.captured] : 0) && holds(fen, was.line!)
      const full = lost && gainOf(g.fen(), lost) === WORTH[lost.captured!] && !took
      if (kept) good.push(`It avoids losing ${full ? `your ${NAMES[lost.captured!]}` : lost ? 'material' : costs!.what}.`)
      else if (!h.isGameOver() && !h.moves({ verbose: true }).some((x) => x.from === reply.from && x.to === reply.to)) good.push(`It stops ${reply.san}.`)
    }
    if (!good.length) {
      // If the other side did nothing, what could be taken next? It has to be new, and not what the other move threatened as well.
      const next = passed(h.fen()), other = passed(g.fen()), threat = next && threatOn(next)
      const old = (from: Chess | null) => !!from && from.moves({ verbose: true }).some((x) => x.to === threat!.to && x.captured && (x.from === threat!.from || gainOf(from.fen(), x) >= gainOf(next!.fen(), threat!)))
      if (threat && gainOf(next!.fen(), threat) >= 2 && !old(new Chess(fen)) && !old(other)) good.push(`It threatens ${threat.san}.`)
    }
  }

  const bad: string[] = []
  if (now.draw || (now.mate !== undefined && !mates(now))) {
    const what = whyBad({ fenBefore: fen, fenAfter: g.fen(), san: mine.san, color, verdict: 'blunder', bestSan: null, reply: reply?.san ?? null, came, was, now }, v)
    bad.push(`You played ${mine.san}.`, ...what)
  } else if (lost) {
    // It is only free if the move did not take something first, and nothing of it is won back later.
    const sure = lost.to === mine.to || !took, all = answer.length < 3 || lineWins(g.fen(), answer) >= gainOf(g.fen(), lost)
    const words = takes(g.fen(), lost, v, 'taking', mine), taking = sure && all ? words : words.replace(FREE, ''), piece = NAMES[lost.captured!], before = passed(fen)
    const left = lost.to !== mine.to && !lost.isEnPassant() && !!before && !!threatOn(before, lost.to)
    const open = lost.to !== mine.to && between(lost.from, lost.to, mine.from)
    if (open) bad.push(`You played ${mine.san}. Your ${NAMES[mine.piece]} was shielding your ${piece} on ${lost.to} from ${them.has} ${NAMES[lost.piece]} on ${lost.from}. That lets ${them.to} play ${lost.san}, ${taking}.`)
    else if (left) bad.push(`You played ${mine.san}, which left your ${piece} on ${lost.to} under attack. ${them.is} can take it${taking.endsWith(' for free') ? ' for free' : ''} with ${lost.san}.`)
    else bad.push(`You played ${mine.san}. That lets ${them.to} play ${lost.san}, ${taking}.`)
  } else if (mates(was) && !mates(now)) bad.push(`You played ${mine.san}, and then there was no forced checkmate.`)
  else {
    const idea = costs ? tactic(g.fen(), now, { to: mine.to, captured: !!mine.captured }) : null
    if (idea) bad.push(`You played ${mine.san}, which ${idea.motif === 'pin' ? `lets ${them.to} use a pin` : idea.motif === 'trapped' ? `lets ${them.to} trap a piece` : `gives ${them.to} ${idea.what}`}: ${idea.line}.${idea.held(nameFor(color, v), nameFor(foe, v))}`)
    else if (costs) bad.push(`You played ${mine.san}. Stockfish then expects ${said(costs, them.to)}`)
  }
  // Without a reason for both moves, how they compare is still known.
  if (!good.length || !bad.length) {
    const [a, b] = [standing(was, v), standing(now, v)]
    const how = a !== b ? `After ${best.san}, ${a}. After ${bad.length ? 'your move' : `your move, ${mine.san}`}, ${b}.` : `Stockfish puts your winning chances at ${chance(was)}% after ${best.san}, and at ${chance(now)}% after ${bad.length ? 'your move' : `your move, ${mine.san}`}.`
    bad.push(how)
  }
  return { best: good.join(' '), yours: bad.map(capital).join(' ') }
}
