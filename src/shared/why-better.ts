// Explains a mistake from the person's own game in practice: first what the strongest move does, and then what their own move did
// instead. Everything said comes from the board or from Stockfish's look at the two positions. When neither shows a reason, it only
// says how the two moves compare.
import { Chess, type Move } from 'chess.js'
import { capital, gainOf, ideasOf, list, nameFor, other, standing, takes, threatOn, whyBad, type Company } from './facts'
import { NAMES } from './bots'
import { follow, tactic } from './lesson-of'
import { winChance, type Evaluation } from './review'
import { lineWins } from './weakness'

export interface Mistake { fen: string; uci: string; bestUci: string; /** The move before it. */ came: Move | null; was: Evaluation; now: Evaluation }
/** `best` may be empty. Both are whole sentences. */
export interface Why { best: string; yours: string }

const WORTH = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }
const count = (n: number) => `${n} ${n === 1 ? 'move' : 'moves'}`

export function whyBetter({ fen, uci, bestUci, came, was, now }: Mistake): Why {
  const color = new Chess(fen).turn(), foe = other(color), sign = color === 'w' ? 1 : -1, v: Company = { color, playing: false }
  const g = new Chess(fen), mine = g.move(uci), h = new Chess(fen), best = h.move(bestUci)
  const chance = (e: Evaluation) => Math.round(sign === 1 ? winChance(e) : 100 - winChance(e))
  const mates = (e: Evaluation) => e.mate !== undefined && e.mate * sign > 0
  const reply = now.best && !g.isGameOver() ? new Chess(g.fen()).move(now.best) : null

  // What the move lost, if the answer to it takes something and Stockfish's line does not win that back.
  const took = mine.captured ? WORTH[mine.captured] : 0
  const back = (now.line?.length ?? 0) >= 3 && lineWins(g.fen(), now.line!) <= took
  const lost = !now.draw && now.mate === undefined && reply?.captured && !back && gainOf(g.fen(), reply) > took ? reply : null

  const good: string[] = []
  const wins = was.draw || mates(was) ? null : follow(fen, was.line, 0)
  if (h.isCheckmate()) good.push('It is checkmate.')
  else if (mates(was)) good.push(`It forces checkmate in ${count(was.mate! * sign)}.`)
  else {
    // A capture can win a piece on its own square and still give it back elsewhere. Then only the capture itself is a fact.
    const free = best.captured && (was.line?.length ?? 0) >= 3 && lineWins(fen, was.line!) < gainOf(fen, best)
    let ideas = ideasOf(fen, best.san, v, came).slice(0, 3).map((i) => (free && i.startsWith('takes') ? takes(fen, best, v, 'takes', came).replace(/ (for free|in return|for (a|your) \w+)$/, '') : i))
    // The piece that was lost is the reason, so what the better move does for it comes first.
    const at = lost && lost.to !== mine.to && !lost.isEnPassant() ? lost.to : null, p = at ? h.get(at) : null
    if (p?.color === color && at !== best.to && !threatOn(h, at!)) {
      const known = ideas.findIndex((i) => i.endsWith(`${NAMES[p.type]} on ${at}`) && /^(protects|removes)/.test(i))
      const says = known >= 0 ? ideas[known] : h.attackers(at!, color).length > new Chess(fen).attackers(at!, color).length ? `protects your ${NAMES[p.type]} on ${at}` : `keeps your ${NAMES[p.type]} on ${at} safe`
      ideas = [...ideas.filter((_, i) => i !== known).slice(0, 1), says]
    } else if (at === best.from && !best.captured && !ideas.some((i) => i.startsWith('moves'))) ideas = [`moves your ${NAMES[best.piece]} away from ${at}, where it could be taken`, ...ideas]
    if (ideas.length) good.push(`It ${list(ideas.slice(0, 2))}.`)
    const idea = wins ? tactic(fen, was, came && { to: came.to, captured: !!came.captured }) : null
    if (idea) good.push(`It ${idea.motif === 'pin' ? 'uses a pin' : idea.motif === 'trapped' ? 'traps a piece' : `leads to ${idea.what}`}: ${idea.line}.${idea.held(nameFor(foe, v), nameFor(color, v))}`)
    // Taking something for free already says what is won.
    else if (wins && !(best.captured && !free && gainOf(fen, best) >= wins.points)) good.push(`Stockfish expects ${wins.moves}, which wins ${wins.back}${wins.what} for you.`)
  }

  const bad: string[] = []
  if (now.draw || (now.mate !== undefined && !mates(now)) || lost) {
    const said = whyBad({ fenBefore: fen, fenAfter: g.fen(), san: mine.san, color, verdict: 'blunder', bestSan: null, reply: reply?.san ?? null, came, was, now }, v)
    bad.push(`You played ${mine.san}.`, ...said)
  } else if (mates(was) && !mates(now)) bad.push(`You played ${mine.san}, and then there was no forced checkmate.`)
  else {
    const costs = follow(g.fen(), now.line, took), idea = costs ? tactic(g.fen(), now, { to: mine.to, captured: !!mine.captured }) : null
    if (idea) bad.push(`You played ${mine.san}, which ${idea.motif === 'pin' ? 'lets your opponent use a pin' : idea.motif === 'trapped' ? 'lets your opponent trap a piece' : `gives your opponent ${idea.what}`}: ${idea.line}.${idea.held(nameFor(color, v), nameFor(foe, v))}`)
    else if (costs) bad.push(`You played ${mine.san}. Stockfish then expects ${costs.moves}, which wins ${costs.back}${costs.what} for your opponent.`)
  }
  // Without a reason for both moves, how they compare is still known.
  if (!good.length || !bad.length) {
    const [a, b] = [standing(was, v), standing(now, v)]
    const how = a !== b ? `After ${best.san}, ${a}. After ${bad.length ? 'your move' : `your move, ${mine.san}`}, ${b}.` : `Stockfish puts your winning chances at ${chance(was)}% after ${best.san}, and at ${chance(now)}% after ${bad.length ? 'your move' : `your move, ${mine.san}`}.`
    bad.push(how)
  }
  return { best: good.join(' '), yours: bad.map(capital).join(' ') }
}
