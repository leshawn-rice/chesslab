// Finds what a player should work on. Everything here comes from their own games, puzzles,
// lessons and practice, and each finding says what it is based on.
import { Chess, type Move, type PieceSymbol } from 'chess.js'
import type { GameRecord } from './api'
import { expectedScore } from './rating'
import { openingResults, type OpeningResult } from './results'
import type { Motif } from './motifs'
import { detailsOf, giftIn, giftsOf, habitsOf, lineWins, paceOfGame, winningMotifs, type DetailKey, type DetailReport, type Gift, type GiftReport } from './weakness'
import { accuracyOf, classify, labelOf, missesWin, moveAccuracy, winChance, withRepetition, type Evaluation, type Label } from './review'
import { WORTH, WORTH_IN_ATTACK } from './worth'

export type Area = 'safety' | 'tactics' | 'mates' | 'threats' | 'opening' | 'middlegame' | 'endgame'
export type Phase = 'opening' | 'middlegame' | 'endgame'
/** `themes` are puzzles that train it. `lessons` are subjects of lessons that help too, though their puzzles train something else. */
export const AREAS: Record<Area, { label: string; about: string; themes: string[]; lessons?: string[] }> = {
  safety: { label: 'Keeping pieces safe', about: 'Before each move, check what your opponent could take.', themes: ['keepSafe'], lessons: ['hangingPiece', 'trappedPiece'] },
  tactics: { label: 'Spotting tactics', about: 'Look for checks, captures and threats, yours first.', themes: ['hangingPiece', 'trappedPiece', 'fork', 'pin', 'skewer', 'discoveredAttack', 'deflection', 'attraction', 'sacrifice', 'quietMove', 'capturingDefender', 'intermezzo', 'clearance', 'interference', 'xRayAttack', 'doubleCheck'] },
  mates: { label: 'Finding checkmate', about: 'When their king is short of squares, look at every check.', themes: ['mateIn1', 'mateIn2', 'mateIn3', 'mateIn4', 'backRankMate', 'smotheredMate', 'operaMate', 'anastasiaMate', 'arabianMate', 'bodenMate', 'blindSwineMate', 'dovetailMate', 'swallowstailMate', 'epauletteMate', 'hookMate', 'morphysMate', 'pillsburysMate', 'doubleBishopMate'] },
  threats: { label: 'Defending your king', about: 'After each of their moves, ask what it threatens.', themes: ['defensiveMove', 'equality'] },
  opening: { label: 'Opening moves', about: 'Develop, castle early, and know the first ideas of your openings.', themes: [] },
  middlegame: { label: 'Middlegame plans', about: 'With no tactic on the board, improve your worst piece.', themes: [] },
  endgame: { label: 'Endgames', about: 'Bring the king out, and know the basic wins and draws.', themes: ['endgame', 'pawnEndgame', 'rookEndgame', 'bishopEndgame', 'knightEndgame', 'queenEndgame', 'queenRookEndgame', 'promotion', 'underPromotion', 'zugzwang'] }
}

/**
 * What the Statistics page gives an accuracy for. Opening and endgame are parts of a game. Tactics are moves in any part of it where
 * something could be won by force, not only taken back, or where the move let the opponent win something. Strategy is the rest of the middlegame.
 */
export type Skill = 'opening' | 'tactics' | 'strategy' | 'endgame'
export const SKILLS: readonly Skill[] = ['opening', 'tactics', 'strategy', 'endgame']
/**
 * Moves only count while the game is open: with more than this chance of winning, and of losing. Nearly every move keeps a game that is
 * already won or lost as it is. With those moves in it, the endgame accuracy of 2,335 Lichess games was the same at 800 and at 2300.
 */
export const OPEN = 10

/** One answer to a puzzle, lesson question or practice task. */
export interface Attempt { at: string; kind: 'puzzle' | 'review' | 'rush' | 'lesson' | 'mistake' | 'opening'; ref: string; themes: string[]; ok: boolean; rating: number | null; mine: number | null
  /** How it was answered. Null for answers from before this was kept. `gap` is the days since it was last answered. */
  ms?: number | null; hints?: number | null; idea?: boolean | null; tries?: number | null; shown?: boolean | null; gap?: number | null }

/** A move in one of the player's games that gave away winning chances. */
export interface Slip { ply: number; area: Area; phase: Phase; what: string; loss: number; fen: string; san: string; uci: string; bestSan: string; bestUci: string; before: Evaluation; previous: string | null
  /** What the engine's lines show about it. Often empty. */
  details: DetailKey[]
  /** Set when the opponent's move before it was a mistake that this one let pass. */
  gift: Gift | null }
export interface GameFindings { accuracy: number | null; slips: Slip[]; lossByPhase: Record<Phase, { moves: number; loss: number }>; wasWinning: boolean; afterOpening: number | null
  /** Every tactic that was there for the person, and whether they kept its gain. */
  chances: { motif: Motif; ply: number; found: boolean }[]
  /** The opponent's mistakes that offered something. */
  gifts: { kind: Gift; ply: number; taken: boolean }[]
  /** Loss by kind of endgame, and the biggest lead the person kept for three moves in one. */
  endgame: { kinds: Partial<Record<EndKind, { moves: number; loss: number }>>; ahead: 'pawn' | 'piece' | null }
  /** The accuracies of the moves that count toward each skill, added up. */
  skills: Record<Skill, { moves: number; sum: number }>
  /** The person's moves by how good they were. */
  verdicts: Record<Judged, number>
  /** Like `wasWinning`, for the opponent. */
  wasLosing: boolean }
export const noSkills = (): GameFindings['skills'] => ({ opening: { moves: 0, sum: 0 }, tactics: { moves: 0, sum: 0 }, strategy: { moves: 0, sum: 0 }, endgame: { moves: 0, sum: 0 } })
/** Book moves count by how good they were, like all others. */
export type Judged = Exclude<Label, 'book'>
export const noVerdicts = (): GameFindings['verdicts'] => ({ best: 0, good: 0, inaccuracy: 0, mistake: 0, missed: 0, blunder: 0 })
export type EndKind = 'pawn' | 'rook' | 'minor' | 'queen' | 'mixed'

const officers = (fen: string) => fen.split(' ')[0].replace(/[^qrbnQRBN]/g, '').length
export const phaseOf = (fen: string): Phase => (officers(fen) <= 4 ? 'endgame' : Number(fen.split(' ')[5]) <= 10 ? 'opening' : 'middlegame')

export function endKind(fen: string): EndKind {
  const left = new Set(fen.split(' ')[0].toLowerCase().replace(/[^qrbn]/g, '').replace(/[bn]/g, 'm'))
  return left.size > 1 ? 'mixed' : left.has('r') ? 'rook' : left.has('q') ? 'queen' : left.has('m') ? 'minor' : 'pawn'
}
/** Material lead for White, in pawns. */
const lead = (fen: string) => [...fen.split(' ')[0]].reduce((n, x) => { const v = WORTH[x.toLowerCase() as PieceSymbol]; return !v ? n : n + (x === x.toLowerCase() ? -v : v) }, 0)

/** Points a capture wins, counting only a single recapture. */
function gain(m: Move): number {
  if (!m.captured) return 0
  const back = new Chess(m.after).moves({ verbose: true }).some((r) => r.to === m.to)
  return WORTH_IN_ATTACK[m.captured] - (back ? WORTH_IN_ATTACK[m.piece] : 0)
}

function classifySlip(fen: string, after: string, was: Evaluation, now: Evaluation, mine: number, best: Move): Pick<Slip, 'area' | 'what'> {
  if (was.mate !== undefined && was.mate * mine > 0) return { area: 'mates', what: was.mate * mine === 1 ? 'You had checkmate in one.' : `You had a forced checkmate in ${was.mate * mine}.` }
  if (now.mate !== undefined && now.mate * mine < 0) return { area: 'threats', what: 'This let your opponent force checkmate.' }
  const reply = now.best ? new Chess(after).move(now.best) : null
  if (reply && gain(reply) >= 1) return { area: 'safety', what: `This let your opponent take your ${NAMES[reply.captured!]} on ${reply.to}.` }
  if (gain(best) >= 1) return { area: 'tactics', what: `You could have won a ${NAMES[best.captured!]}.` }
  if (Math.abs(was.cp - now.cp) >= 200 || (was.mate === undefined) !== (now.mate === undefined)) return { area: 'tactics', what: 'A tactic was missed here.' }
  const phase = phaseOf(fen)
  return { area: phase, what: { opening: 'A better developing move was available.', middlegame: 'A better plan was available.', endgame: 'The endgame called for a different move.' }[phase] }
}
const NAMES: Record<string, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' }

/** Raise this whenever studyGame can find something else in the same game. Findings saved by an earlier version are then made again. */
export const STUDY = 8
/** Changes when a game is analyzed again or its side changes. */
export function studyStamp(g: Pick<GameRecord, 'moves' | 'evals' | 'drill'>, color: 'w' | 'b'): string {
  let h = 0
  for (const e of g.evals!) h = Math.imul(h ^ (e.cp + (e.mate ?? 0) * 7919 + (e.line ? e.line.length + 1 : 0) * 104729 + (e.best ? (e.best.charCodeAt(2) * 8 + e.best.charCodeAt(3)) * 65537 : 0)), 16777619) + 1
  return [STUDY, color, g.moves.length, g.drill?.from ?? 0, h].join(' ')
}

/** Studies one analyzed game from the player's side. */
export function studyGame(g: Pick<GameRecord, 'startFen' | 'moves' | 'evals' | 'drill'>, color: 'w' | 'b'): GameFindings {
  const evals = withRepetition(g.startFen, g.moves, g.evals!)
  const mine = color === 'w' ? 1 : -1
  const chance = (e: Evaluation) => (mine === 1 ? winChance(e) : 100 - winChance(e))
  const game = new Chess(g.startFen)
  const slips: Slip[] = []
  const lossByPhase: GameFindings['lossByPhase'] = { opening: { moves: 0, loss: 0 }, middlegame: { moves: 0, loss: 0 }, endgame: { moves: 0, loss: 0 } }
  const losses: number[] = []
  let winning = 0
  let losing = 0
  let wasWinning = false, wasLosing = false
  const skills = noSkills(), verdicts = noVerdicts()
  /** Whether the engine's line wins material or mates for the side to move, beyond the `owed` points that it only takes back. Null when no line was kept. */
  const wins = (fen: string, e: Evaluation, owed: number): boolean | null => (e.mate !== undefined ? (e.mate > 0) === (fen.split(' ')[1] === 'w') : e.line ? lineWins(fen, e.line) - owed >= 2 : null)
  /** Points that the side to move has to take back to be even again, when the last moves were captures. */
  let owed = 0
  let afterOpening: number | null = null
  const chances: GameFindings['chances'] = []
  const endgame: GameFindings['endgame'] = { kinds: {}, ahead: null }
  let kept = 0
  let keeping: 'pawn' | 'piece' | null = null
  const gifts: GameFindings['gifts'] = []
  let last: { to: string; captured: boolean } | undefined
  const from = g.drill?.from ?? 0
  g.moves.forEach((uci, ply) => {
    const fen = game.fen()
    if (afterOpening === null && Number(fen.split(' ')[5]) === 11) afterOpening = chance(evals[ply])
    winning = chance(evals[ply]) >= 85 ? winning + 1 : 0
    // Three positions in a row, so that a single engine blip does not count.
    if (winning >= 3) wasWinning = true
    losing = chance(evals[ply]) <= 100 - 85 ? losing + 1 : 0
    if (losing >= 3) wasLosing = true
    const own = game.turn() === color && ply >= from
    const m = game.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
    const before = last
    last = { to: m.to, captured: !!m.captured }
    const due = owed
    owed = Math.max(0, (m.captured ? WORTH_IN_ATTACK[m.captured] : 0) + (m.promotion ? WORTH_IN_ATTACK[m.promotion] - 1 : 0) - due)
    const by = phaseOf(m.after) === 'endgame' ? lead(m.after) * (color === 'w' ? 1 : -1) : 0
    const size = by >= 3 ? 'piece' : by >= 1 ? 'pawn' : null
    kept = size && size === keeping ? kept + 1 : size ? 1 : 0
    keeping = size
    if (kept === 6 && endgame.ahead !== 'piece') endgame.ahead = size
    if (!own) return
    const loss = game.isCheckmate() || (uci === evals[ply].best && !evals[ply + 1].draw) ? 0 : Math.max(0, chance(evals[ply]) - chance(evals[ply + 1]))
    losses.push(loss)
    const phase = phaseOf(fen)
    lossByPhase[phase].moves++
    lossByPhase[phase].loss += loss
    verdicts[labelOf(classify(loss, game.isCheckmate() || uci === evals[ply].best && loss < 10), false, !game.isCheckmate() && missesWin(fen, uci, evals[ply], evals[ply + 1])) as Judged]++
    const open = chance(evals[ply])
    if (open > OPEN && open < 100 - OPEN) {
      const count = (skill: Skill) => { skills[skill].moves++; skills[skill].sum += moveAccuracy(loss) }
      if (phase !== 'middlegame') count(phase)
      const tactic = wins(fen, evals[ply], due) || (loss >= 10 && !game.isGameOver() ? wins(m.after, evals[ply + 1], owed) : evals[ply].line ? false : null)
      if (tactic) count('tactics')
      else if (tactic === false && phase === 'middlegame') count('strategy')
    }
    if (phase === 'endgame') { const k = (endgame.kinds[endKind(fen)] ??= { moves: 0, loss: 0 }); k.moves++; k.loss += loss }
    const bestUci = evals[ply].best
    const there = winningMotifs(fen, evals[ply], before)
    for (const motif of there) chances.push({ motif, ply, found: loss < 10 || uci === bestUci })
    // The opponent's move just before was a mistake too, and offered something.
    const was = ply > from ? chance(evals[ply - 1]) : null
    const gift = was !== null && g.moves[ply - 1] !== evals[ply - 1].best && chance(evals[ply]) - was >= 10 ? giftIn(fen, evals[ply], was, before) : null
    if (gift) gifts.push({ kind: gift, ply, taken: loss < 10 })
    if (loss < 10 || !bestUci || bestUci === uci) return
    const now = evals[ply + 1]
    const allowed = game.isGameOver() ? [] : winningMotifs(m.after, now, last)
    const quiet = !!evals[ply].line && !!now.line && evals[ply].mate === undefined && now.mate === undefined && lineWins(fen, evals[ply].line!) < 2 && lineWins(m.after, now.line!) < 2
    const details: DetailKey[] = [...there.map((x) => `missed:${x}` as const), ...allowed.map((x) => `allowed:${x}` as const), ...(quiet ? habitsOf(fen, uci, bestUci).map((x) => `habit:${x}` as const) : [])]
    const best = new Chess(fen).move(bestUci)
    slips.push({ ply, phase, loss, fen, san: m.san, uci, bestSan: best.san, bestUci, before: evals[ply], previous: g.moves[ply - 1] ?? null, details, gift, ...classifySlip(fen, m.after, evals[ply], evals[ply + 1], mine, best) })
  })
  return { accuracy: accuracyOf(losses.map((loss) => ({ loss }))), slips, lossByPhase, wasWinning, wasLosing, afterOpening, chances, gifts, endgame, skills, verdicts }
}

export const importedNames = (g: GameRecord): string[] => (g.botId === 'imported' ? g.botName.split(' vs. ') : [])
/** Who the person played, or null when an imported game does not say which side was theirs, or gives no name. */
export const opponentName = (g: GameRecord): string | null => {
  if (g.botId !== 'imported') return g.botName
  const me = myColor(g), name = me && importedNames(g)[me === 'w' ? 1 : 0]
  return name && name !== '?' ? name : null
}
/** The name that most imported games share, once it is clear whose games they are. */
export function guessName(games: GameRecord[]): string | null {
  const imported = games.filter((g) => g.botId === 'imported')
  const count = new Map<string, number>()
  for (const g of imported) for (const n of new Set(importedNames(g))) count.set(n, (count.get(n) ?? 0) + 1)
  const [top] = [...count].filter(([n]) => n !== '?').sort((a, b) => b[1] - a[1])
  return top && top[1] >= 3 && top[1] >= imported.length * 0.8 ? top[0] : null
}
/** The person's color, or null when an imported game does not say who they were. The store works out the side. */
export const myColor = (g: GameRecord): 'w' | 'b' | null => (g.botId === 'imported' ? g.side ?? null : g.playerColor)
export const points = (g: GameRecord, color: 'w' | 'b') => (g.result === '1/2-1/2' ? 0.5 : (g.result === '1-0') === (color === 'w') ? 1 : 0)
export const reachedGoal = (g: GameRecord): boolean => points(g, g.playerColor) >= (g.drill?.goal === 'draw' ? 0.5 : 1)

export interface AreaReport {
  area: Area
  /** Winning chances lost per analyzed game, in percentage points. */
  lostPerGame: number
  slips: number
  /** Puzzle themes tried in this area, weakest first. */
  themes: { theme: string; tried: number; right: number; expected: number }[]
  /** How much this needs work. Only good for putting areas in order. */
  need: number
  evidence: string[]
}
export interface Insights {
  gamesStudied: number
  answers: number
  areas: AreaReport[]
  accuracy: { label: string; value: number }[]
  phases: { phase: Phase; moves: number; lossPerMove: number }[]
  openings: OpeningResult[]
  habits: string[]
  details: DetailReport[]
  gifts: GiftReport
  /** Winning chances lost per move, by color and by time control. */
  splits: { color: LossSplit[]; pace: LossSplit[] }
}
export interface LossSplit { label: string; games: number; lossPerMove: number }

const times = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
/** Areas a theme list belongs to. "Endgame" tags half of all puzzles, so it counts only when it stands alone. */
export function areasOf(themes: string[]): Area[] {
  const specific = themes.filter((t) => t !== 'endgame')
  const found = (Object.keys(AREAS) as Area[]).filter((a) => themes.includes(a) || specific.some((t) => AREAS[a].themes.includes(t)))
  return found.length ? found : themes.includes('endgame') ? ['endgame'] : []
}

export function buildInsights(studied: { game: GameRecord; color: 'w' | 'b'; found: GameFindings }[], attempts: Attempt[], drills: GameRecord[], details = studied): Insights {
  // Practice positions start from set situations, so they say little about whole games.
  const real = studied.filter((s) => !s.game.drill)
  const n = real.length
  const areas = (Object.keys(AREAS) as Area[]).map((area): AreaReport => {
    const slips = real.flatMap((s) => s.found.slips.filter((x) => x.area === area))
    const lostPerGame = n ? slips.reduce((a, s) => a + s.loss, 0) / n : 0
    const evidence: string[] = []
    if (slips.length) evidence.push(`${times(slips.length, 'mistake')} in your last ${n === 1 ? 'game' : `${n} games`}, costing about ${Math.round(lostPerGame)}% of your winning chances per game.`)

    const byTheme = new Map<string, { theme: string; tried: number; right: number; expected: number }>()
    let tried = 0, right = 0, expected = 0
    for (const a of attempts) {
      if (a.kind === 'review' || a.kind === 'mistake' || !areasOf(a.themes).includes(area)) continue
      // Lesson questions have no rating. Most people get about four in five.
      const e = a.rating !== null && a.mine !== null ? expectedScore(a.mine, a.rating) : 0.8
      tried++; right += a.ok ? 1 : 0; expected += e
      for (const theme of a.themes.filter((t) => AREAS[area].themes.includes(t))) {
        const t = byTheme.get(theme) ?? byTheme.set(theme, { theme, tried: 0, right: 0, expected: 0 }).get(theme)!
        t.tried++; t.right += a.ok ? 1 : 0; t.expected += e
      }
    }
    // Adding four average answers keeps a couple of misses from looking like a pattern.
    const shortfall = (t: { tried: number; right: number; expected: number }) => (t.expected - t.right) / (t.tried + 4)
    const themes = [...byTheme.values()].sort((a, b) => shortfall(b) - shortfall(a))
    const behind = Math.max(0, shortfall({ tried, right, expected }))
    if (tried >= 4) evidence.push(`${right} of ${tried} questions right on the first try${behind > 0.08 ? ', below what your rating suggests' : ''}.`)

    const played = drills.filter((d) => d.result !== '*' && d.drill!.area === area && d.drill!.goal !== 'play')
    const missed = played.filter((d) => !reachedGoal(d)).length
    if (played.length) evidence.push(`Goal reached in ${played.length - missed} of ${times(played.length, 'practice position')}.`)
    return { area, lostPerGame, slips: slips.length, themes, evidence, need: lostPerGame + behind * 60 + (missed / (played.length + 2)) * 15 }
  }).sort((a, b) => b.need - a.need)

  const phases = (['opening', 'middlegame', 'endgame'] as const).map((phase) => {
    const t = real.reduce((a, s) => ({ moves: a.moves + s.found.lossByPhase[phase].moves, loss: a.loss + s.found.lossByPhase[phase].loss }), { moves: 0, loss: 0 })
    return { phase, moves: t.moves, lossPerMove: t.moves ? t.loss / t.moves : 0 }
  })

  const split = (label: (s: (typeof real)[number]) => string): LossSplit[] => [...new Set(real.map(label))].map((l) => {
    const list = real.filter((s) => label(s) === l)
    const total = list.flatMap((s) => Object.values(s.found.lossByPhase)).reduce((a, p) => ({ moves: a.moves + p.moves, loss: a.loss + p.loss }), { moves: 0, loss: 0 })
    return { label: l, games: list.length, lossPerMove: total.moves ? total.loss / total.moves : 0 }
  }).sort((a, b) => b.lossPerMove - a.lossPerMove)

  const habits: string[] = []
  const finished = real.filter((s) => s.game.result !== '*')
  const winning = finished.filter((s) => s.found.wasWinning)
  const slipped = winning.filter((s) => points(s.game, s.color) < 1)
  if (slipped.length) habits.push(`You did not win ${slipped.length} of the ${times(winning.length, 'game')} where you had a winning position. When you are ahead, trade pieces and keep your king safe.`)
  const flagged = finished.filter((s) => s.game.ending === 'Out of time' && points(s.game, s.color) === 0)
  if (flagged.length) habits.push(`You ran out of time in ${times(flagged.length, 'game')}. Try a longer clock, or move faster in positions you know.`)
  // Move numbers start again in every game, so each game is looked at on its own.
  const streaks = real.reduce((n, s) => { const bad = s.found.slips.filter((x) => x.loss >= 30); return n + bad.filter((x, i) => bad[i + 1] && bad[i + 1].ply - x.ply === 2).length }, 0)
  if (streaks >= 2) habits.push(`${streaks} times, one blunder came right after another. After a mistake, take a moment before your next move.`)

  return {
    gamesStudied: n,
    answers: attempts.length,
    areas,
    accuracy: [...real].sort((a, b) => a.game.createdAt.localeCompare(b.game.createdAt)).filter((s) => s.found.accuracy !== null).map((s) => ({ label: s.game.botName, value: s.found.accuracy! })),
    phases, openings: openingResults(real), habits, details: detailsOf(details.filter((s) => !s.game.drill)), gifts: giftsOf(real), splits: { color: split((s) => (s.color === 'w' ? 'White' : 'Black')), pace: split((s) => paceOfGame(s.game)) }
  }
}

/** The longest streak at any time, counted like `dayStreak`. */
export function longestStreak(stamps: string[], rest: number[] = []): number {
  const days = [...new Set(stamps.filter((s) => !Number.isNaN(Date.parse(s))).map((s) => { const d = new Date(s); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000 }))].sort((a, b) => a - b)
  // Day 0 was a Thursday.
  const off = (d: number) => rest.length < 7 && rest.includes((d + 3) % 7)
  const follows = (d: number, last: number) => { for (let x = last + 1; x < d; x++) if (!off(x)) return false; return true }
  let run = 0, longest = 0
  days.forEach((d, i) => { run = i && follows(d, days[i - 1]) ? run + 1 : 1; longest = Math.max(longest, run) })
  return longest
}

/** Days with some practice, one after the other up to today or yesterday. Days are the person's own. Planned days off, from 0 for Monday, do not end it and do not count. */
export function dayStreak(stamps: string[], now: Date, rest: number[] = []): number {
  const day = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
  const days = new Set(stamps.map((s) => day(new Date(s))))
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12)
  if (!days.has(day(d))) d.setDate(d.getDate() - 1)
  let n = 0
  while (days.has(day(d)) || (rest.length < 7 && rest.includes((d.getDay() + 6) % 7))) { if (days.has(day(d))) n++; d.setDate(d.getDate() - 1) }
  return n
}
