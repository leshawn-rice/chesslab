// Sparring: a game that starts just before the person went wrong in one of their own, against a bot whose habits bring that problem up.
// What to work on comes from standsOut in week.ts. Nothing here ranks weaknesses again.
import { Chess } from 'chess.js'
import type { GameRecord } from './api'
import { botNear, type Bot } from './bots'
import type { Style } from './engine'
import { AREAS, importedNames, points, type Area, type GameFindings, type Slip } from './insights'
import { setUp, type PracticePosition } from './practice'
import { winChance, type Evaluation } from './review'
import { describeDetail, type DetailKey } from './weakness'

/** What a sparring game is about: `area:…`, `detail:…` or `lead`, as in the plan for the week. */
export type SparKey = string
export interface Subject { key: SparKey; title: string; about: string }
export interface SparStart {
  startFen: string; moves: string[]; color: 'w' | 'b'; fen: string; area: Area
  /** Kept in the saved game, so that a position is not used twice and the result can be read later. */
  id: string
  title: string; brief: string; plan: string[]
  /** The person's own game it comes from. Null for a set position. */
  from: { gameId: string; opponent: string; date: string } | null
}
export interface SparView {
  subjects: Subject[]
  key: SparKey
  /** Why the first subject is the first. Null when nothing stands out. */
  first: { key: SparKey; text: string } | null
  start: SparStart
  /** Rating points above or below the person's own, from earlier sparring. */
  step: number
  played: number
}

const LEAD: Subject = { key: 'lead', title: 'Winning endgames when you are ahead', about: 'Trade pieces, keep your pawns, and bring your king.' }
export function subjectOf(key: SparKey): Subject | null {
  if (key === 'lead') return LEAD
  const area = AREAS[key.slice(5) as Area]
  if (key.startsWith('area:') && area) return { key, title: area.label, about: area.about }
  if (!key.startsWith('detail:')) return null
  try { const { label, about } = describeDetail(key.slice(7) as DetailKey); return label ? { key, title: label, about } : null } catch { return null }
}

const chanceFor = (e: Evaluation, color: 'w' | 'b') => (color === 'w' ? winChance(e) : 100 - winChance(e))
/** Whether a mistake is of the kind that is being worked on. */
export function isAbout(key: SparKey, s: Slip, color: 'w' | 'b'): boolean {
  if (key === 'lead') return s.phase === 'endgame' && chanceFor(s.before, color) >= AHEAD
  return key.startsWith('area:') ? s.area === key.slice(5) : s.details.includes(key.slice(7) as DetailKey)
}
const AHEAD = 70

/** Half-moves to go back from the mistake, best first. It is far enough that the position does not give the answer away. */
const BACK = [4, 6, 8, 10, 2]
/** Where to start: the person to move, a little before the mistake, with a game that is still worth playing. */
export function startPly(evals: Evaluation[], s: Slip, color: 'w' | 'b', key: SparKey, from = 0): number | null {
  for (const back of BACK) {
    const ply = s.ply - back
    if (ply < from || !evals[ply]) continue
    const chance = chanceFor(evals[ply], color)
    if (key === 'lead' ? chance >= AHEAD : chance >= 30 && chance <= 80) return ply
  }
  return null
}

const MARK = 'spar'
const idOf = (key: SparKey, where: string) => [MARK, key, where].join('|')
export function readId(id: string | undefined): { key: SparKey; where: string } | null {
  const [mark, key, where] = (id ?? '').split('|')
  return mark === MARK && key && where ? { key, where } : null
}
export const sparOf = (g: Pick<GameRecord, 'drill'>) => readId(g.drill?.id)

const when = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })
const TITLE = (s: Subject) => `Sparring: ${s.title}`

/** Positions from the person's own games, the newest 20 with the costliest mistakes first. */
export function ownStarts(key: SparKey, studied: { game: GameRecord; color: 'w' | 'b'; found: GameFindings }[]): SparStart[] {
  const subject = subjectOf(key)
  if (!subject) return []
  const found = studied.flatMap(({ game, color, found }) => {
    // A sparring game must not become the start of the next one.
    if (game.drill || !game.evals) return []
    return found.slips.filter((s) => isAbout(key, s, color)).flatMap((s) => {
      const ply = startPly(game.evals!, s, color, key)
      return ply === null ? [] : [{ game, color, s, ply }]
    })
  }).sort((a, b) => b.game.createdAt.localeCompare(a.game.createdAt)).slice(0, 20).sort((a, b) => b.s.loss - a.s.loss)
  return found.map(({ game, color, s, ply }) => {
    const board = new Chess(game.startFen), moves = game.moves.slice(0, ply)
    for (const m of moves) board.move(m)
    const opponent = game.botId === 'imported' ? importedNames(game)[color === 'w' ? 1 : 0] : game.botName
    return {
      startFen: game.startFen, moves, color, fen: board.fen(), area: s.area, id: idOf(key, `${game.id}:${s.ply}`), title: TITLE(subject),
      brief: `From your game with ${opponent} on ${when(game.createdAt)}. It went wrong soon after this.`, plan: [subject.about],
      from: { gameId: game.id, opponent, date: game.createdAt }
    }
  })
}
/** Set positions, nearest to the person's level first, for when no game of theirs fits. */
export function setStarts(key: SparKey, positions: PracticePosition[], rating: number): SparStart[] {
  const subject = subjectOf(key)
  if (!subject) return []
  const late = key === 'lead' || key === 'area:endgame'
  return positions.filter((p) => p.kind === (late ? 'endgame' : 'middlegame') && (!late || p.goal === 'win'))
    .sort((a, b) => Math.abs(a.level - rating) - Math.abs(b.level - rating))
    .map((p) => {
      const { startFen, moves, fen } = setUp(p)
      return { startFen, moves, fen, color: p.side === 'white' ? 'w' : 'b', area: p.kind, id: idOf(key, `set:${p.id}`), title: TITLE(subject), brief: p.brief, plan: p.plan, from: null }
    })
}
/** The first start that was not used or skipped. When all were, those that were not skipped, and then any. */
export function pickStart(starts: SparStart[], used: Set<string>, skip: string[]): SparStart | null {
  const free = starts.filter((s) => !skip.includes(s.id))
  return free.find((s) => !used.has(s.id)) ?? free[0] ?? starts[0] ?? null
}

const STEP = 75, MOST = 300
/** Winning makes the next opponent stronger, and losing makes it weaker. Games with help do not count. `games` may be in any order. */
export function stepOf(games: GameRecord[]): number {
  return games.filter((g) => sparOf(g) && g.result !== '*' && !g.assisted).sort((a, b) => a.createdAt.localeCompare(b.createdAt)).reduce((step, g) => {
    const p = points(g, g.playerColor)
    // Someone who starts ahead wants the whole point.
    const by = p === 1 ? STEP : p === 0 || sparOf(g)!.key === 'lead' ? -STEP : 0
    return Math.max(-MOST, Math.min(MOST, step + by))
  }, 0)
}

/** Habits that bring a problem up, the most fitting first. */
function stylesFor(key: SparKey): Style[] {
  const [kind, name, motif] = key.split(':')
  if (kind === 'lead' || name === 'endgame') return ['trade', 'defend']
  if (kind === 'detail') {
    if (name === 'habit') return motif === 'queen' ? ['active', 'knights', 'attack'] : ['squeeze', 'active']
    // To find tactics, there have to be some: these bots leave pieces unprotected.
    if (name === 'missed') return ['queen', 'attack', 'grab', 'knights']
    if (motif === 'fork') return ['knights', 'attack']
    if (motif === 'pin' || motif === 'skewer' || motif === 'discovered') return ['bishops', 'attack']
    if (motif === 'hanging' || motif === 'trapped') return ['grab', 'attack', 'knights', 'active']
    return ['attack', 'knights', 'active']
  }
  if (name === 'safety') return ['grab', 'attack', 'knights', 'active']
  if (name === 'threats') return ['attack', 'knights', 'active']
  if (name === 'tactics' || name === 'mates') return ['queen', 'attack', 'grab', 'knights']
  return name === 'opening' ? ['active', 'attack', 'queen'] : ['squeeze', 'defend', 'active', 'trade']
}
/** A bot further away than this would be too easy or too hard, whatever its habits. */
const NEAR = 250
/** A bot with fitting habits close to a rating, or the usual one for that rating. Every bot keeps its measured strength. */
export function sparRival(bots: Bot[], rating: number, key: SparKey): { bot: Bot; rating: number | null; fits: boolean } {
  const styles = stylesFor(key)
  const near = bots.flatMap((bot) => {
    if (bot.kind !== 'house' || bot.rating === undefined || !bot.level.style) return []
    const at = styles.indexOf(bot.level.style), off = Math.abs(bot.rating - rating)
    // The strength matters more than how well the habit fits.
    return at < 0 || off > NEAR ? [] : [{ bot, cost: off + at * 40 }]
  }).sort((a, b) => a.cost - b.cost)[0]
  return near ? { bot: near.bot, rating: near.bot.rating!, fits: true } : { ...botNear(bots, rating), fits: false }
}

export interface SparReport {
  key: SparKey
  title: string
  /** The person's own moves in the game. */
  moves: number
  /** Mistakes of this kind. */
  again: { number: string; san: string; what: string; loss: number }[]
  /** For tactics: how many were there, and how many were found. */
  chances: { found: number; all: number } | null
  /** The costliest mistake of another kind. */
  other: { number: string; san: string; what: string } | null
  text: string
  good: boolean
}
const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`)
/** Fewer moves than this say nothing. */
export const FEWEST_MOVES = 5

/** How the person handled the problem in a finished and analyzed sparring game. */
export function reportOf(g: GameRecord, found: GameFindings): SparReport | null {
  const key = sparOf(g)?.key, subject = key && subjectOf(key)
  if (!key || !subject) return null
  const from = g.drill!.from, color = g.playerColor
  const moves = g.moves.filter((_, i) => i >= from && (new Chess(g.startFen).turn() === color) === (i % 2 === 0)).length
  const show = (s: Slip) => ({ number: `${s.fen.split(' ')[5]}${color === 'w' ? '.' : '...'}`, san: s.san, what: s.what, loss: s.loss })
  const again = found.slips.filter((s) => isAbout(key, s, color)).map(show)
  const rest = found.slips.filter((s) => !isAbout(key, s, color)).sort((a, b) => b.loss - a.loss)[0]
  const wanted = key.startsWith('detail:missed:') ? key.slice(14) : null
  const there = wanted ? found.chances.filter((c) => c.motif === wanted) : key === 'area:tactics' ? found.chances.filter((c) => !['backRank', 'smothered'].includes(c.motif)) : null
  // One move can hold two ideas, and it is one chance all the same.
  const plies = there && [...new Set(there.map((c) => c.ply))]
  const chances = plies?.length ? { all: plies.length, found: plies.filter((p) => there!.some((c) => c.ply === p && c.found)).length } : null
  const won = points(g, color) === 1
  let text: string, good = false
  if (moves < FEWEST_MOVES) text = 'The game was too short to say much. Try another one.'
  else if (key === 'lead') {
    good = won
    text = won ? 'You were ahead, and you won. That is what this was about.' : again.length ? `You were ahead and did not win. The lead slipped ${times(again.length)}.` : 'You were ahead and did not win. No single move gave it away, so look at the whole ending again.'
  } else if (again.length) text = `It happened ${times(again.length)} in ${moves} moves${chances ? `, and you found ${chances.found} of ${chances.all} chances` : ''}.`
  else if (chances) { good = chances.found === chances.all; text = good ? `You found ${chances.all === 1 ? 'the only chance' : `all ${chances.all} chances`} that came up.` : `You found ${chances.found} of ${chances.all} chances. The ones you missed did not cost much.` }
  else if (there) text = 'No chance of this kind came up in this game. Try another position.'
  else { good = true; text = `It did not happen once in ${moves} moves.` }
  return { key, title: subject.title, moves, again, chances, other: rest ? show(rest) : null, text, good }
}
