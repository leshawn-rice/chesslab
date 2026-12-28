// The numbers on the Statistics page, for one stretch of days. A change is only called one when chance is an unlikely reason,
// and every number comes with how many games are behind it.
import type { GameRecord } from './api'
import { AREAS, type Area, type Attempt, type EndKind, type GameFindings, type Phase } from './insights'
import { MOTIFS, type Motif } from './motifs'
import { groupBy, openingResults, resultsOf, type OpeningResult, type PlayedGame, type Results } from './results'
import { hasLines } from './review'
import { describeDetail, detailsOf, paceOfGame, UNSURE, type DetailKey, type DetailReport } from './weakness'

export type Days = 7 | 30 | 90 | null
export const SPANS: [Days, string][] = [[7, '7 days'], [30, '30 days'], [90, '90 days'], [null, 'All time']]
/** Fewest games on each side of a comparison. */
export const FEWEST_GAMES = 5
/** From here on, winning too few endgames is called a struggle. */
const SURE = 12

export type Change = 'better' | 'worse' | 'steady' | null
/** One number for this stretch and the same number for the stretch of the same length before it. */
export interface Figure {
  now: number | null
  /** Games behind `now`. */
  games: number
  before: number | null
  gamesBefore: number
  /** Null when either side has too few games. */
  change: Change
}
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length
const spread = (v: number[]) => { const m = mean(v); return v.reduce((a, x) => a + (x - m) ** 2, 0) / (v.length - 1) }

/**
 * Compares two sets of games by Welch's t-test. A page shows about a dozen of these at once, so the bar is higher than usual:
 * roughly one in fifty for each when nothing has changed.
 */
export function changeOf(before: number[], now: number[], moreIsBetter: boolean): Change {
  if (before.length < FEWEST_GAMES || now.length < FEWEST_GAMES) return null
  const [a, b] = [spread(before) / before.length, spread(now) / now.length]
  const gap = mean(now) - mean(before)
  if (a + b === 0) return gap === 0 ? 'steady' : (gap > 0) === moreIsBetter ? 'better' : 'worse'
  const df = (a + b) ** 2 / (a ** 2 / (before.length - 1) + b ** 2 / (now.length - 1))
  if (Math.abs(gap) / Math.sqrt(a + b) < 2.33 + 4.5 / df) return 'steady'
  return (gap > 0) === moreIsBetter ? 'better' : 'worse'
}
const figure = (before: number[], now: number[], moreIsBetter: boolean): Figure => ({
  now: now.length ? mean(now) : null, games: now.length, before: before.length ? mean(before) : null, gamesBefore: before.length, change: changeOf(before, now, moreIsBetter)
})

export interface Group extends Results { label: string; /** Average over `reviewed` games. */ accuracy: number | null; reviewed: number }
export interface Conversion { lead: 'pawn' | 'piece'; games: number; wins: number; /** What players from 1000 to 2300 on Lichess win. */ typical: number; below: boolean }
export interface Training {
  motif: Motif
  label: string
  /** First tries on puzzles with this idea. */
  tried: number
  right: number
  /** The day of the tenth puzzle. Games are compared before and after it. */
  since: string
  before: { examples: number; games: number }
  after: { examples: number; games: number }
  change: Change
}
export interface Advice { text: string; action: { label: string; to: string } | null; /** What it says to work on: `lead`, `detail:…` or `area:…`. The plan for the week works on the same thing. */ focus: string | null }
export interface Stats {
  days: Days
  results: Results
  imported: number
  /** Games that Stockfish has looked at. */
  reviewed: number
  /** Games it has not, or not with its lines. */
  waiting: string[]
  accuracy: Figure
  /** Pawns given away per game. */
  lost: Figure
  /** One point for each game, or for a few in a row when there are many. */
  line: { label: string; value: number }[]
  mistakes: { tactical: Figure; positional: Figure }
  phases: { phase: Phase; figure: Figure }[]
  endgames: { kind: EndKind; figure: Figure }[]
  conversion: Conversion[]
  color: Group[]
  pace: Group[]
  openings: OpeningResult[]
  patterns: DetailReport[]
  training: Training[]
  advice: Advice
}

const TACTICAL: Area[] = ['safety', 'tactics', 'mates', 'threats']
export const END_KINDS: Record<EndKind, string> = { pawn: 'Pawn endgames', rook: 'Rook endgames', minor: 'Bishop and knight endgames', queen: 'Queen endgames', mixed: 'Other endgames' }
export const PHASE_NAMES: Record<Phase, string> = { opening: 'Openings', middlegame: 'Middlegames', endgame: 'Endgames' }
/** Fewer moves than this in one phase of one game say too little. */
const FEWEST_MOVES = 4
const MOST_POINTS = 30
/** Share of games won by the side ahead for three moves in an endgame: 1,969 and 2,206 rated Lichess games, much the same at every rating. */
const TYPICAL = { pawn: 0.59, piece: 0.81 }

/** Pawns the person's moves gave away. Anything beyond ten pawns counts as ten. */
export function pawnsLost(g: GameRecord, color: 'w' | 'b'): number {
  const at = (i: number) => { const e = g.evals![i]; const v = e.mate === undefined ? e.cp : e.mate > 0 ? 1000 : -1000; return Math.max(-1000, Math.min(1000, v)) * (color === 'w' ? 1 : -1) }
  const first = g.startFen.split(' ')[1]
  return g.moves.reduce((n, uci, i) => (((i % 2 === 0) === (first === color)) && uci !== g.evals![i].best ? n + Math.max(0, at(i) - at(i + 1)) / 100 : n), 0)
}

/** The chance of at most `k` successes in `n` tries. */
export function atMost(k: number, n: number, p: number): number {
  let term = (1 - p) ** n, sum = 0
  for (let i = 0; i <= k; i++) { sum += term; term = (term * (n - i) * p) / ((i + 1) * (1 - p)) }
  return Math.min(1, sum)
}
function ratesDiffer(before: { examples: number; games: number }, after: { examples: number; games: number }): Change {
  const n = before.examples + after.examples
  if (before.games < FEWEST_GAMES || after.games < FEWEST_GAMES || n < 6) return null
  const share = after.games / (before.games + after.games)
  if (atMost(after.examples, n, share) < 0.02) return 'better'
  return atMost(before.examples, n, 1 - share) < 0.02 ? 'worse' : 'steady'
}

type Reviewed = PlayedGame & { found: GameFindings }
const isReviewed = (g: PlayedGame): g is Reviewed => !!g.found

function trainingOf(games: Reviewed[], attempts: Attempt[]): Training[] {
  return (Object.keys(MOTIFS) as Motif[]).filter((m) => m !== UNSURE).flatMap((motif) => {
    const { theme, label } = MOTIFS[motif]
    const mine = attempts.filter((a) => (a.kind === 'puzzle' || a.kind === 'rush') && a.themes.includes(theme)).sort((a, b) => a.at.localeCompare(b.at))
    if (mine.length < 10) return []
    const since = mine[9].at
    const count = (list: Reviewed[]) => ({ games: list.length, examples: list.reduce((n, g) => n + g.found.slips.filter((s) => s.details.includes(`missed:${motif}`) || s.details.includes(`allowed:${motif}`)).length, 0) })
    const before = count(games.filter((g) => g.game.createdAt < since)), after = count(games.filter((g) => g.game.createdAt >= since))
    return [{ motif, label, tried: mine.length, right: mine.filter((a) => a.ok).length, since, before, after, change: ratesDiffer(before, after) }]
  }).sort((a, b) => b.before.examples + b.after.examples - a.before.examples - a.after.examples)
}

const spanText = (days: Days) => (days ? `over the last ${days} days` : 'overall')
const AREA_LINK: Partial<Record<Area, string>> = { opening: '/practice/openings', middlegame: '/practice/positions?kind=middlegame' }

/** The one sentence that matters: what changed, what still goes wrong, and where to work on it. */
function adviceOf(s: Omit<Stats, 'advice'>, areas: { area: Area; perGame: number; examples: number }[]): Omit<Advice, 'focus'> & { focus?: string } {
  if (s.reviewed < FEWEST_GAMES) {
    return s.waiting.length + s.reviewed >= FEWEST_GAMES
      ? { text: 'Let Stockfish analyze these games, and you will see here what to work on.', action: null }
      : { text: `Not enough games yet. This needs at least ${FEWEST_GAMES} analyzed games${s.days ? ` from the last ${s.days} days` : ''}, and there ${s.reviewed === 1 ? 'is 1' : `are ${s.reviewed}`}.`, action: { label: 'Play a game', to: '/play' } }
  }
  const watched: [string, Change][] = [
    ...s.endgames.map((e): [string, Change] => [e.kind === 'mixed' ? '' : END_KINDS[e.kind].toLowerCase(), e.figure.change]),
    ...s.phases.map((p): [string, Change] => [PHASE_NAMES[p.phase].toLowerCase(), p.figure.change]),
    ['accuracy', s.accuracy.change]
  ]
  const named = (c: Change) => watched.find(([name, change]) => name && change === c)?.[0]
  const better = named('better'), worse = named('worse')
  const start = better ? `Your ${better} improved ${spanText(s.days)}` : null

  const lead = s.conversion.find((c) => c.below)
  // Pieces going to worse squares are only weakly tied to mistakes, so that is never the headline.
  const pattern = s.patterns.find((p) => p.examples >= 5 && p.key !== 'habit:retreat')
  const area = areas[0]?.examples >= 3 ? areas[0] : undefined
  let still: string | null = null, action: Advice['action'] = null, focus = ''
  if (lead) {
    focus = 'lead'
    const ahead = lead.lead === 'pawn' ? 'a pawn or two' : 'a piece or more', most = `and most players win about ${Math.round(lead.typical * 10)} in 10`
    // A handful of games can also be bad luck.
    still = lead.games < SURE ? `won only ${lead.wins} of ${lead.games} endgames when you were ${ahead} ahead, ${most}. That is only a few games, but worth some practice` : `struggle to win endgames when you are ${ahead} ahead: you won ${lead.wins} of ${lead.games}, ${most}`
    action = { label: 'Practice winning endgames', to: '/practice/positions?kind=endgame' }
  } else if (pattern) {
    focus = `detail:${pattern.key}`
    still = `${patternPhrase(pattern.key)}: ${pattern.examples} times in ${s.reviewed} games`
    action = { label: `Practice: ${describeDetail(pattern.key).label}`, to: `/practice/session?mode=weak&detail=${pattern.key}` }
  } else if (area) {
    focus = `area:${area.area}`
    still = `have the most trouble ${TACTICAL.includes(area.area) ? '' : 'with '}${AREAS[area.area].label.toLowerCase()}: ${area.examples} mistakes in ${s.reviewed} games`
    action = { label: `Practice: ${AREAS[area.area].label}`, to: AREA_LINK[area.area] ?? `/practice/session?mode=weak&area=${area.area}` }
  }
  if (start && still) return { text: `${start}, but you still ${still}.`, action, focus }
  if (worse && still) return { text: `Your ${worse} got worse ${spanText(s.days)}. You also ${still}.`, action, focus }
  if (still) return { text: `You ${still}.`, action, focus }
  if (start) return { text: `${start}. No clear weak spot stands out right now.`, action: { label: 'Do a daily session', to: '/practice/session?mode=daily' } }
  return { text: 'No clear weak spot stands out in these games. Keep playing, and look again after a few more.', action: { label: 'Do a daily session', to: '/practice/session?mode=daily' } }
}
function patternPhrase(key: DetailKey): string {
  const [kind, name] = key.split(':')
  if (kind === 'habit') return name === 'queen' ? 'bring the queen out too early' : 'move pieces to where they do less'
  if (name === 'hanging') return kind === 'missed' ? 'miss pieces you could take' : 'leave pieces hanging'
  const what = MOTIFS[name as Motif].label.toLowerCase()
  return kind === 'missed' ? `miss ${what}` : `walk into ${what}`
}

/** `games` are finished whole games, without practice positions, in any order. */
export function buildStats({ games, attempts, days, now }: { games: PlayedGame[]; attempts: Attempt[]; days: Days; now: Date }): Stats {
  const sorted = [...games].sort((a, b) => a.game.createdAt.localeCompare(b.game.createdAt))
  const from = (n: number) => new Date(now.getTime() - n * 86400000).toISOString()
  const here = days ? sorted.filter((g) => g.game.createdAt >= from(days)) : sorted
  const earlier = days ? sorted.filter((g) => g.game.createdAt >= from(2 * days) && g.game.createdAt < from(days)) : []
  const [seen, was] = [here.filter(isReviewed), earlier.filter(isReviewed)]
  const compare = (value: (g: Reviewed) => number | null, moreIsBetter = false) => figure(was.flatMap((g) => value(g) ?? []), seen.flatMap((g) => value(g) ?? []), moreIsBetter)
  const per = (t?: { moves: number; loss: number }) => (t && t.moves >= FEWEST_MOVES ? t.loss / t.moves : null)
  const count = (areas: Area[], g: Reviewed) => g.found.slips.filter((s) => areas.includes(s.area)).length
  const lined = (list: Reviewed[]) => list.filter((g) => hasLines(g.game.evals ?? []))

  const accurate = seen.filter((g) => g.found.accuracy !== null)
  const step = Math.ceil(accurate.length / MOST_POINTS) || 1
  const day = (g: PlayedGame) => new Date(g.game.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  const line = Array.from({ length: Math.ceil(accurate.length / step) }, (_, i) => accurate.slice(i * step, (i + 1) * step)).map((part) => ({
    label: part.length === 1 ? day(part[0]) : `${day(part[0])} to ${day(part.at(-1)!)}, ${part.length} games`, value: Math.round(mean(part.map((g) => g.found.accuracy!)))
  }))

  const group = (key: (g: PlayedGame) => string): Group[] => [...groupBy(here, key)].map(([label, list]) => {
    const values = list.flatMap((g) => g.found?.accuracy ?? [])
    return { label, ...resultsOf(list), accuracy: values.length ? Math.round(mean(values)) : null, reviewed: values.length }
  }).filter((g) => g.games).sort((a, b) => b.games - a.games)

  const conversion = (['pawn', 'piece'] as const).flatMap((lead): Conversion[] => {
    const r = resultsOf(seen.filter((g) => g.found.endgame.ahead === lead))
    return r.games ? [{ lead, games: r.games, wins: r.wins, typical: TYPICAL[lead], below: r.games >= FEWEST_GAMES && atMost(r.wins, r.games, TYPICAL[lead]) < 0.1 }] : []
  })
  const kinds = (Object.keys(END_KINDS) as EndKind[]).map((kind) => ({ kind, figure: compare((g) => per(g.found.endgame.kinds[kind])) })).filter((e) => e.figure.games)

  const stats: Omit<Stats, 'advice'> = {
    days, results: resultsOf(here), imported: here.filter((g) => g.game.botId === 'imported').length, reviewed: seen.length,
    waiting: here.filter((g) => !g.found || !hasLines(g.game.evals ?? [])).reverse().map((g) => g.game.id),
    accuracy: compare((g) => g.found.accuracy, true), lost: compare((g) => pawnsLost(g.game, g.color)), line,
    mistakes: { tactical: compare((g) => count(TACTICAL, g)), positional: compare((g) => count(['opening', 'middlegame', 'endgame'], g)) },
    phases: (['opening', 'middlegame', 'endgame'] as const).map((phase) => ({ phase, figure: compare((g) => per(g.found.lossByPhase[phase])) })),
    endgames: kinds, conversion, color: group((g) => (g.color === 'w' ? 'White' : 'Black')), pace: group((g) => paceOfGame(g.game)),
    openings: openingResults(here), patterns: detailsOf(lined(seen)), training: trainingOf(lined(sorted.filter(isReviewed)), attempts)
  }
  const areas = (Object.keys(AREAS) as Area[]).map((area) => {
    const slips = seen.flatMap((g) => g.found.slips.filter((s) => s.area === area))
    return { area, perGame: slips.reduce((n, s) => n + s.loss, 0) / (seen.length || 1), examples: slips.length }
  }).sort((a, b) => b.perGame - a.perGame)
  return { ...stats, advice: { focus: null, ...adviceOf(stats, areas) } }
}
