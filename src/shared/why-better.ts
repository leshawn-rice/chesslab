// Explains a mistake from the person's own game in practice: first what the strongest move does, and then what their own move did
// instead. Everything said comes from the board or from Stockfish's look at the two positions. When neither shows a reason, it only
// says how the two moves compare.
import { Chess, type Move, type Square } from 'chess.js'
import { capital, gainOf, ideasOf, nameFor, other, passed, standing, takes, threatOn, whyBad, type Company } from './facts'
import { NAMES } from './bots'
import { follow, tactic } from './lesson-of'
import { winChance, type Evaluation } from './review'
import { lineWins } from './weakness'

export interface Mistake { fen: string; uci: string; bestUci: string; /** The move before it. */ came: Move | null; was: Evaluation; now: Evaluation }
/** `best` may be empty. Both are whole sentences. */
export interface Why { best: string; yours: string }

const WORTH = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }
const FREE = / (for free|in return|for (a|your|your opponent's) \w+)$/
/** Two reasons as one sentence. A reason that has a comma in it gets one after it, too. */
const both = ([a, b]: string[]) => (b ? `${a}${a.includes(', ') ? ',' : ''} and ${b}` : a)
/** What a line wins. Too many moves are hard to follow, above all when they are read aloud, so then only the first one is named. */
const said = (w: NonNullable<ReturnType<typeof follow>>, who: string) => (w.later ? `a longer line that starts with ${w.moves.split(/,? and |, /)[0]} and wins ${w.back}${w.what} for ${who}.` : `${w.moves}, which wins ${w.back}${w.what} for ${who}.`)
const count = (n: number) => `${n} ${n === 1 ? 'move' : 'moves'}`

export function whyBetter({ fen, uci, bestUci, came, was, now }: Mistake): Why {
  const color = new Chess(fen).turn(), foe = other(color), sign = color === 'w' ? 1 : -1, v: Company = { color, playing: false }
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

  const good: string[] = []
  const wins = was.draw || mates(was) ? null : follow(fen, was.line, 0)
  if (h.isCheckmate()) good.push('It is checkmate.')
  else if (mates(was)) good.push(`It forces checkmate in ${count(was.mate! * sign)}.`)
  else {
    // A capture can win a piece on its own square and still give it back elsewhere. Then only the capture itself is a fact.
    const free = best.captured && (was.line?.length ?? 0) >= 3 && lineWins(fen, was.line!) < gainOf(fen, best)
    // Taking something that is taken back at once is a trade.
    const trade = best.captured && !best.promotion && came?.to !== best.to && gainOf(fen, best) === 0 && was.line?.[1]?.slice(2, 4) === best.to
    const swap = !trade ? '' : best.piece === best.captured ? `trades ${NAMES[best.piece]}s on ${best.to}` : `trades your ${NAMES[best.piece]} for your opponent's ${NAMES[best.captured!]} on ${best.to}`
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
    let ideas = ideasOf(fen, best.san, v, came).filter((i) => !shared(i)).slice(0, 3).map((i) => {
      if (i.startsWith('takes your')) return swap || (free ? i.replace(FREE, '') : i)
      const kept = /^protects your (\w+) on (..)$/.exec(i)
      return kept && !guards(kept[2] as Square) ? `keeps your ${kept[1]} on ${kept[2]} safe` : i
    })
    // The piece that was lost is the reason, so what the better move does for it comes first.
    const at = lost && lost.to !== mine.to && !lost.isEnPassant() ? lost.to : null, p = at ? h.get(at) : null
    if (p?.color === color && at !== best.to && !threatOn(h, at!)) {
      const known = ideas.findIndex((i) => i.endsWith(`${NAMES[p.type]} on ${at}`) && /^(protects|keeps|removes)/.test(i))
      const says = known >= 0 ? ideas[known] : guards(at!) ? `protects your ${NAMES[p.type]} on ${at}` : `keeps your ${NAMES[p.type]} on ${at} safe`
      ideas = [...ideas.filter((_, i) => i !== known).slice(0, 1), says]
    } else if (at === best.from && !best.captured && !ideas.some((i) => i.startsWith('moves'))) {
      const before = passed(fen)
      ideas = [`moves your ${NAMES[best.piece]} away from ${at}${before && threatOn(before, at) ? ', where it could be taken' : ''}`, ...ideas]
    }
    if (ideas.length) good.push(`It ${both(ideas)}.`)
    const idea = wins ? tactic(fen, was, came && { to: came.to, captured: !!came.captured }) : null
    if (idea) good.push(`It ${idea.motif === 'pin' ? 'uses a pin' : idea.motif === 'trapped' ? 'traps a piece' : `leads to ${idea.what}`}: ${idea.line}.${idea.held(nameFor(foe, v), nameFor(color, v))}`)
    // Taking something for free already says what is won.
    else if (wins && !(best.captured && !free && gainOf(fen, best) >= wins.points)) good.push(`Stockfish expects ${said(wins, 'you')}`)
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
    if (left) bad.push(`You played ${mine.san}, which left your ${piece} on ${lost.to} under attack. Your opponent can take it${taking.endsWith(' for free') ? ' for free' : ''} with ${lost.san}.`)
    else bad.push(`You played ${mine.san}. That lets your opponent play ${lost.san}, ${taking}.`)
  } else if (mates(was) && !mates(now)) bad.push(`You played ${mine.san}, and then there was no forced checkmate.`)
  else if (!anyway) {
    const costs = follow(g.fen(), now.line, took), idea = costs ? tactic(g.fen(), now, { to: mine.to, captured: !!mine.captured }) : null
    if (idea) bad.push(`You played ${mine.san}, which ${idea.motif === 'pin' ? 'lets your opponent use a pin' : idea.motif === 'trapped' ? 'lets your opponent trap a piece' : `gives your opponent ${idea.what}`}: ${idea.line}.${idea.held(nameFor(color, v), nameFor(foe, v))}`)
    else if (costs) bad.push(`You played ${mine.san}. Stockfish then expects ${said(costs, 'your opponent')}`)
  }
  // Without a reason for both moves, how they compare is still known.
  if (!good.length || !bad.length) {
    const [a, b] = [standing(was, v), standing(now, v)]
    const how = a !== b ? `After ${best.san}, ${a}. After ${bad.length ? 'your move' : `your move, ${mine.san}`}, ${b}.` : `Stockfish puts your winning chances at ${chance(was)}% after ${best.san}, and at ${chance(now)}% after ${bad.length ? 'your move' : `your move, ${mine.san}`}.`
    bad.push(how)
  }
  return { best: good.join(' '), yours: bad.map(capital).join(' ') }
}
