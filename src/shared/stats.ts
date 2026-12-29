// The numbers on the Statistics page, for one stretch of days. A change is only called one when chance is an unlikely reason,
// and every number comes with how many games are behind it.
import type { GameRecord } from './api'
import { AREAS, type Area, type Attempt, type EndKind, type GameFindings, type Phase } from './insights'
import { MOTIFS, type Motif } from './motifs'
import { groupBy, openingResults, resultsOf, type OpeningResult, type PlayedGame, type Results } from './results'
import { cardId } from './practice'
import { rateChange, rateOver, type Change, type Rate, type Tally } from './rates'
import { hasLines } from './review'
import { SITE_NAMES } from './sites'
import { describeDetail, detailsOf, paceOfGame, talliesIn, UNSURE, type DetailKey, type DetailReport } from './weakness'

export type Days = 7 | 30 | 90 | null
export const SPANS: [Days, string][] = [[7, '7 days'], [30, '30 days'], [90, '90 days'], [null, 'All time']]
/** Fewest games on each side of a comparison. */
export const FEWEST_GAMES = 5
/** From here on, winning too few endgames is called a struggle. */
const SURE = 12

export type { Change } from './rates'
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
/** One way it goes wrong, before and after. `missed` counts out of the chances there were, and `allowed` out of the person's moves. */
export interface Part { kind: 'missed' | 'allowed'; before: Rate; after: Rate; /** Null when there is too little to compare. */ change: Change }
export interface Compared { /** Analyzed games on each side. */ games: { before: number; after: number }; parts: Part[] }
export interface Training extends Compared {
  key: string
  label: string
  /** Answers on puzzles with this idea, and on the person's own mistakes with it. */
  tried: number
  right: number
  /** When the tenth answer was given. Games are compared before and after it. */
  since: string
  /** The same games, for all ideas the person hardly practiced. Null when there are none. */
  others: (Compared & { labels: string[] }) | null
  /** What else was different after, such as stronger opponents. */
  differs: string[]
}
/** Things answered right that were asked again at least half a day later. */
export interface Returned { kind: 'mistake' | 'puzzle' | 'opening'; asked: number; missed: number }
/** One calendar month. */
export interface Month {
  /** Such as 2026-12. */
  month: string
  games: number
  /** Games behind the next three. */
  reviewed: number
  accuracy: number | null
  lost: number | null
  /** Tactical mistakes per game, counted as in `Stats.mistakes`. */
  tactical: number | null
  /** Answers in any kind of practice. */
  answers: number
}
export interface Advice { text: string; /** The numbers behind it. */ why: string[]; action: { label: string; to: string } | null; /** What it says to work on: `lead`, `detail:…` or `area:…`. The plan for the week works on the same thing. */ focus: string | null }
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
  /** These look at everything, whatever the stretch of days. The newest month comes first. */
  months: Month[]
  training: Training[]
  returned: Returned[]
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
/** Fewest games on each side, chances on each side, and mistakes in all, before anything is said about a change. */
export const FEWEST_TO_COMPARE = 10
export const FEWEST_CHANCES = 8
const FEWEST_WITH_IT = 6

type Reviewed = PlayedGame & { found: GameFindings }
const isReviewed = (g: PlayedGame): g is Reviewed => !!g.found

/** What can be practiced on its own. Taking loose pieces and looking after one's own have different puzzles. */
const SUBJECTS = (Object.keys(MOTIFS) as Motif[]).filter((m) => m !== UNSURE).flatMap((m): { key: string; label: string; theme: string; details: DetailKey[] }[] =>
  m === 'hanging'
    ? (['missed:hanging', 'allowed:hanging'] as const).map((d) => ({ key: d, label: describeDetail(d).label, theme: describeDetail(d).theme!, details: [d] }))
    : [{ key: m, label: MOTIFS[m].label, theme: MOTIFS[m].theme, details: [`missed:${m}`, `allowed:${m}`] }])
export const PRACTICED = 10
/** More answers than this is no longer "hardly practiced". */
const HARDLY = 3
/** Games from long ago say little about now, so only this many on each side of the tenth answer count. */
const NEAREST = 50

export function compareRates(games: Reviewed[], details: DetailKey[], since: string): Compared {
  return compareTallies(games, since, (['missed', 'allowed'] as const).flatMap((kind) => {
    const mine = details.filter((d) => d.startsWith('missed:') === (kind === 'missed'))
    return mine.length ? [{ kind, tally: (list: Reviewed[]) => talliesIn(list, mine) }] : []
  }))
}
export function compareTallies(games: Reviewed[], since: string, kinds: { kind: Part['kind']; tally: (list: Reviewed[]) => Tally[] }[]): Compared {
  const [before, after] = sides(games, since)
  const enough = before.length >= FEWEST_TO_COMPARE && after.length >= FEWEST_TO_COMPARE
  return {
    games: { before: before.length, after: after.length },
    parts: kinds.map(({ kind, tally }): Part => {
      const [was, is] = [tally(before), tally(after)], [b, a] = [rateOver(was), rateOver(is)]
      const sure = enough && b.count + a.count >= FEWEST_WITH_IT && (kind === 'allowed' || Math.min(b.of, a.of) >= FEWEST_CHANCES)
      // Two parts are looked at for each idea, so each has to be clearer than one alone would.
      return { kind, before: b, after: a, change: sure ? rateChange(was, is, 0.01) : null }
    })
  }
}
const sides = <T extends PlayedGame>(games: T[], since: string): [T[], T[]] => [games.filter((g) => g.game.createdAt < since).slice(-NEAREST), games.filter((g) => g.game.createdAt >= since).slice(-NEAREST)]
/** Other things that could be behind a change: who the person played, where, and how fast. */
export function differsOf(games: PlayedGame[], since: string): string[] {
  const [before, after] = sides(games, since), out: string[] = []
  if (before.length < FEWEST_GAMES || after.length < FEWEST_GAMES) return out
  const place = (g: PlayedGame) => (!g.game.imported ? 'ChessLab' : g.game.imported.site === 'pgn' ? 'files' : SITE_NAMES[g.game.imported.site])
  const most = (list: PlayedGame[]) => [...groupBy(list, place)].sort((a, b) => b[1].length - a[1].length)[0][0]
  const [was, is] = [most(before), most(after)]
  // Ratings of different sites cannot be compared.
  if (was !== is) out.push(`Most of the earlier games came from ${was}, and most of the later ones from ${is}.`)
  else {
    const foes = (list: PlayedGame[]) => list.filter((g) => place(g) === was).flatMap((g) => (g.game.imported ? (g.color === 'w' ? g.game.imported.blackRating : g.game.imported.whiteRating) : g.game.botRating) ?? [])
    const [b, a] = [foes(before), foes(after)]
    const by = b.length >= FEWEST_GAMES && a.length >= FEWEST_GAMES ? Math.round((mean(a) - mean(b)) / 10) * 10 : 0
    if (Math.abs(by) >= 100) out.push(`Your later opponents were rated about ${Math.abs(by)} points ${by > 0 ? 'higher' : 'lower'}.`)
  }
  const fast = (list: PlayedGame[]) => Math.round((100 * list.filter((g) => ['Bullet', 'Blitz'].includes(paceOfGame(g.game))).length) / list.length)
  if (Math.abs(fast(after) - fast(before)) >= 25) out.push(`Bullet and blitz were ${fast(before)}% of the earlier games, and ${fast(after)}% of the later ones.`)
  return out
}

const slipsIn = (areas: Area[], g: Reviewed) => g.found.slips.filter((s) => areas.includes(s.area)).length
const MOST_MONTHS = 12
const monthOf = (at: string) => { const d = new Date(at); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` }
/** The last twelve months with a game or an answer in them, newest first. */
export function monthsOf(games: PlayedGame[], attempts: Attempt[]): Month[] {
  const played = groupBy(games, (g) => monthOf(g.game.createdAt)), answered = groupBy(attempts, (a) => monthOf(a.at))
  return [...new Set([...played.keys(), ...answered.keys()])].sort().reverse().slice(0, MOST_MONTHS).map((month) => {
    const list = played.get(month) ?? [], found = list.filter(isReviewed), accuracy = found.flatMap((g) => g.found.accuracy ?? [])
    return { month, games: list.length, reviewed: found.length, accuracy: accuracy.length ? mean(accuracy) : null, lost: found.length ? mean(found.map((g) => pawnsLost(g.game, g.color))) : null, tactical: found.length ? mean(found.map((g) => slipsIn(TACTICAL, g))) : null, answers: answered.get(month)?.length ?? 0 }
  })
}

function trainingOf(games: Reviewed[], attempts: Attempt[]): Training[] {
  const slips = new Map(games.flatMap((g) => g.found.slips.map((s) => [cardId.mistake(g.game.id, s.ply), s.details] as const)))
  const oldest = [...attempts].sort((a, b) => a.at.localeCompare(b.at))
  const all = SUBJECTS.map((s) => ({ ...s, answers: oldest.filter((a) => (a.kind === 'mistake' ? slips.get(a.ref)?.some((d) => s.details.includes(d)) : ['puzzle', 'review', 'rush'].includes(a.kind) && a.themes.includes(s.theme))) }))
  const compare = (details: DetailKey[], since: string): Compared => compareRates(games, details, since)
  const idle = all.filter((s) => s.answers.length <= HARDLY && games.some((g) => g.found.slips.some((x) => x.details.some((d) => s.details.includes(d)))))
  return all.filter((s) => s.answers.length >= PRACTICED).map(({ key, label, details, answers }) => {
    const since = answers[PRACTICED - 1].at
    return { key, label, tried: answers.length, right: answers.filter((a) => a.ok).length, since, ...compare(details, since), differs: differsOf(games, since), others: idle.length ? { labels: idle.map((s) => s.label), ...compare(idle.flatMap((s) => s.details), since) } : null }
  }).sort((a, b) => total(b) - total(a))
}

const total = (t: Compared) => t.parts.reduce((n, p) => n + p.before.count + p.after.count, 0)

/** How often something the person had right was missed the next time. */
export function returnsOf(attempts: Attempt[]): Returned[] {
  const out: Record<Returned['kind'], Returned> = { mistake: { kind: 'mistake', asked: 0, missed: 0 }, puzzle: { kind: 'puzzle', asked: 0, missed: 0 }, opening: { kind: 'opening', asked: 0, missed: 0 } }
  const last = new Map<string, Attempt>()
  for (const a of [...attempts].sort((x, y) => x.at.localeCompare(y.at))) {
    const kind = a.kind === 'review' ? 'puzzle' : a.kind
    if (kind !== 'mistake' && kind !== 'puzzle' && kind !== 'opening') continue
    const id = `${kind} ${a.ref}`, had = last.get(id)
    last.set(id, a)
    if (!had?.ok || Date.parse(a.at) - Date.parse(had.at) < 43200000) continue
    out[kind].asked++
    if (!a.ok) out[kind].missed++
  }
  return Object.values(out).filter((r) => r.asked)
}

const spanText = (days: Days) => (days ? `over the last ${days} days` : 'overall')
const AREA_LINK: Partial<Record<Area, string>> = { opening: '/practice/openings', middlegame: '/practice/positions?kind=middlegame' }

/** The one sentence that matters: what changed, what still goes wrong, and where to work on it. */
function adviceOf(s: Omit<Stats, 'advice'>, areas: { area: Area; perGame: number; examples: number }[]): Omit<Advice, 'focus' | 'why'> & { focus?: string; why?: string[] } {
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
  let still: string | null = null, action: Advice['action'] = null, focus = '', why: string[] = []
  if (lead) {
    focus = 'lead'
    const ahead = lead.lead === 'pawn' ? 'a pawn or two' : 'a piece or more', most = `and most players win about ${Math.round(lead.typical * 10)} in 10`
    // A handful of games can also be bad luck.
    still = lead.games < SURE ? `won only ${lead.wins} of ${lead.games} endgames when you were ${ahead} ahead, ${most}. That is only a few games, but worth some practice` : `struggle to win endgames when you are ${ahead} ahead: you won ${lead.wins} of ${lead.games}, ${most}`
    why = [`In ${lead.games} of your ${s.reviewed} analyzed games you were ${ahead} ahead for three moves in a row in the endgame. You won ${lead.wins} of them, or ${percent(lead.wins, lead.games)}.`,
      `Players from 1000 to 2300 on Lichess win ${Math.round(100 * lead.typical)}% of these. Someone who does just as well would have a result this low about ${LUCK(lead)} ${LUCK(lead) === 1 ? 'time' : 'times'} in 100, so it ${lead.games < SURE ? 'may still be' : 'is less likely to be'} bad luck.`,
      'This comes before single kinds of mistakes, because it decides games that you have already nearly won.']
    action = { label: 'Practice winning endgames', to: '/practice/positions?kind=endgame' }
  } else if (pattern) {
    focus = `detail:${pattern.key}`
    still = `${patternPhrase(pattern.key)}: ${pattern.examples} times in ${s.reviewed} games`
    why = whyPattern(pattern, s)
    action = { label: `Practice: ${describeDetail(pattern.key).label}`, to: `/practice/session?mode=weak&detail=${pattern.key}` }
  } else if (area) {
    focus = `area:${area.area}`
    still = `have the most trouble ${TACTICAL.includes(area.area) ? '' : 'with '}${AREAS[area.area].label.toLowerCase()}: ${area.examples} mistakes in ${s.reviewed} games`
    const next = areas[1]?.examples ? areas[1] : undefined
    why = [`These ${area.examples} mistakes cost you about ${Math.round(area.perGame)}% of your winning chances per game, in ${s.reviewed} analyzed games.`,
      ...(next ? [`Next comes ${AREAS[next.area].label.toLowerCase()}, with ${next.examples} ${next.examples === 1 ? 'mistake' : 'mistakes'} and about ${Math.round(next.perGame)}% per game.`] : []),
      ...(area.examples < 10 ? [`${area.examples} mistakes are not many, so this can still change with your next games.`] : [])]
    action = { label: `Practice: ${AREAS[area.area].label}`, to: AREA_LINK[area.area] ?? `/practice/session?mode=weak&area=${area.area}` }
  }
  if (start && still) return { text: `${start}, but you still ${still}.`, action, focus, why }
  if (worse && still) return { text: `Your ${worse} got worse ${spanText(s.days)}. You also ${still}.`, action, focus, why }
  if (still) return { text: `You ${still}.`, action, focus, why }
  if (start) return { text: `${start}. No clear weak spot stands out right now.`, action: { label: 'Do a daily session', to: '/practice/session?mode=daily' } }
  return { text: 'No clear weak spot stands out in these games. Keep playing, and look again after a few more.', action: { label: 'Do a daily session', to: '/practice/session?mode=daily' } }
}
const LUCK = (c: Conversion) => Math.max(1, Math.round(100 * atMost(c.wins, c.games, c.typical)))
const percent = (n: number, of: number) => `${Math.round((100 * n) / of)}%`
/** Why one kind of mistake comes before the others. */
function whyPattern(p: DetailReport, s: Omit<Stats, 'advice'>): string[] {
  const { count, of, low, high } = p.rate, out: string[] = []
  const about = `The real share is most likely between ${Math.round(100 * low)}% and ${Math.round(100 * high)}%.`
  if (p.chances?.all) {
    out.push(`A chance for this came up ${of} ${of === 1 ? 'time' : 'times'}, and you missed ${count}, or ${percent(count, of)}. ${about}`)
    const others = s.patterns.filter((x) => x !== p && x.chances?.all), all = others.reduce((n, x) => n + x.rate.of, 0)
    if (all >= FEWEST_CHANCES) out.push(`Of the other tactics that you often miss, you missed ${percent(others.reduce((n, x) => n + x.rate.count, 0), all)} of ${all}.`)
  } else if (of) out.push(`It happened ${count} times in ${of} of your own moves, in ${p.games} different games.`)
  const next = s.patterns.find((x) => x !== p && x.key !== 'habit:retreat'), also = next ? ` Also on the list: ${next.label.toLowerCase()}, ${next.examples} times.` : ''
  // The list starts with the most costly. Pieces going to worse squares may cost more, but that is a weaker sign.
  const first = !s.patterns.slice(0, s.patterns.indexOf(p)).some((x) => x.examples >= 5)
  out.push((first ? 'No other kind of mistake with at least 5 examples cost you more winning chances.' : 'Moving pieces to where they do less cost you more, but that says less about how you play.') + also)
  if (p.confidence !== 'high') out.push(`${p.examples} examples are not many, so this can still change with your next games.`)
  return out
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
    mistakes: { tactical: compare((g) => slipsIn(TACTICAL, g)), positional: compare((g) => slipsIn(['opening', 'middlegame', 'endgame'], g)) },
    phases: (['opening', 'middlegame', 'endgame'] as const).map((phase) => ({ phase, figure: compare((g) => per(g.found.lossByPhase[phase])) })),
    endgames: kinds, conversion, color: group((g) => (g.color === 'w' ? 'White' : 'Black')), pace: group((g) => paceOfGame(g.game)),
    openings: openingResults(here), patterns: detailsOf(lined(seen)), months: monthsOf(sorted, attempts), training: trainingOf(lined(sorted.filter(isReviewed)), attempts), returned: returnsOf(attempts)
  }
  const areas = (Object.keys(AREAS) as Area[]).map((area) => {
    const slips = seen.flatMap((g) => g.found.slips.filter((s) => s.area === area))
    return { area, perGame: slips.reduce((n, s) => n + s.loss, 0) / (seen.length || 1), examples: slips.length }
  }).sort((a, b) => b.perGame - a.perGame)
  return { ...stats, advice: { focus: null, why: [], ...adviceOf(stats, areas) } }
}
