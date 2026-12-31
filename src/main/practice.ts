// Turns stored games and answers into a report and practice sessions.
import { Chess, type Move } from 'chess.js'
import type { GameRecord, How, PracticeReport, Puzzle, SessionItem, SessionMode } from '@shared/api'
import { AREAS, buildInsights, dayStreak, importedNames, myColor, noSkills, noVerdicts, studyGame, studyStamp, type Area, type GameFindings, type Slip } from '@shared/insights'
import { buildGoals, playedGames, type Goals } from '@shared/goals'
import { after, worthThinking, type Problem } from '@shared/calculate'
import { OWN } from '@shared/exercise'
import { FEWEST_PIECES, isDiscovery, MOST_PIECES } from '@shared/drills'
import { doubleMove, learn, levelOf, rivalGames, viewDouble, viewRival, type DoubleView, type Habits } from '@shared/double'
import { type OpeningCourse, cardId, type PracticePosition } from '@shared/practice'
import { buildStats, type Days, type Stats } from '@shared/stats'
import { hasLines, withRepetition } from '@shared/review'
import { reportOn, type RepReport } from '@shared/rep-report'
import { isMine, type Side } from '@shared/repertoire'
import { openingResults, type OpeningResult, type PlayedGame } from '@shared/results'
import { unclaimedNames } from '@shared/imports'
import { describeDetail, type DetailKey } from '@shared/weakness'
import type { Course } from '@shared/content'
import { byColor } from '@shared/facts'
import { readPlacement } from '@shared/placement'
import { firstOf, planWeek, readWeek, viewWeek, type WeekChange, type WeekFacts, type WeekView } from '@shared/week'
import { ownStarts, pickStart, reportOf, setStarts, sparOf, stepOf, subjectOf, type SparReport, type SparView } from '@shared/spar'
import { ratingsBefore } from '@shared/game-rating'
import { ratingHistory } from '@shared/rating'
import { whyBetter, type Why } from '@shared/why-better'
import type { Store } from './store'

/** What a game shows. Errors from a damaged game are caught here, so that practice and statistics still work. */
function findingsOf(game: GameRecord, color: 'w' | 'b'): GameFindings {
  try { return studyGame(game, color) } catch {
    const none = () => ({ moves: 0, loss: 0 })
    return { accuracy: null, slips: [], lossByPhase: { opening: none(), middlegame: none(), endgame: none() }, wasWinning: false, wasLosing: false, afterOpening: null, chances: [], gifts: [], endgame: { kinds: {}, ahead: null }, skills: noSkills(), verdicts: noVerdicts() }
  }
}

type Mistake = Extract<SessionItem, { kind: 'mistake' }>
/** Why the better move was better. A damaged game still says what is known about the mistake. */
function whyOf(game: GameRecord, slip: Slip): Why {
  try {
    const evals = withRepetition(game.startFen, game.moves, game.evals!), g = new Chess(game.startFen)
    let came: Move | null = null
    for (const m of game.moves.slice(0, slip.ply)) came = g.move(m)
    return whyBetter({ fen: slip.fen, uci: slip.uci, bestUci: slip.bestUci, came, was: evals[slip.ply], now: evals[slip.ply + 1] })
  } catch { return { best: '', yours: `You played ${slip.san}. ${byColor(slip.what, { color: slip.fen.split(' ')[1] as 'w' | 'b', playing: false, colors: true })}` } }
}

/** Enough games to show a pattern, and recent enough to match how the person plays now. */
const RECENT = 30
/** Detailed patterns and trends need more games, and older ones still count. */
const PATTERNS = 100
/** Starts the name of an answer in "Think it through". */
const CALC = 'calc:'
type Studied = { game: GameRecord; color: 'w' | 'b'; found: GameFindings }

const isReviewed = (g: GameRecord) => g.evals?.length === g.moves.length + 1

/** Good first themes, easiest first, for someone with no history yet. */
const FIRST_THEMES: [number, string[]][] = [[900, ['mateIn1', 'hangingPiece']], [1300, ['fork', 'mateIn2', 'hangingPiece']], [1700, ['pin', 'discoveredAttack', 'mateIn2']], [9999, ['deflection', 'defensiveMove', 'quietMove']]]

export class Trainer {
  private known: Map<string, { stamp: string; found: GameFindings }> | null = null
  private getting: Promise<void> | null = null

  constructor(private readonly store: Store, private readonly puzzles: () => Puzzle[], private readonly now: () => Date = () => new Date(), private readonly random: () => number = Math.random) {}

  /**
   * Studies the games that were reviewed since the last time, a few at a time so that the app keeps answering. Everything below
   * is quick once this is done. The findings are saved, so each game is studied only once.
   */
  ready(): Promise<void> {
    return (this.getting ??= this.studyAll().finally(() => { this.getting = null }))
  }
  private async studyAll(): Promise<void> {
    const saved = this.saved()
    const waiting = this.finished(this.store.ownGames()).filter((x) => isReviewed(x.game) && saved.get(x.game.id)?.stamp !== studyStamp(x.game, x.color))
    let batch: { id: string; stamp: string; found: GameFindings }[] = []
    const save = () => { this.store.saveFindings(batch); batch = [] }
    let since = performance.now()
    for (const { game, color } of waiting) {
      const f = { stamp: studyStamp(game, color), found: findingsOf(game, color) }
      saved.set(game.id, f)
      batch.push({ id: game.id, ...f })
      if (batch.length >= 20) save()
      if (performance.now() - since < 10) continue
      await new Promise((r) => setImmediate(r))
      since = performance.now()
    }
    save()
  }
  private saved() { return (this.known ??= this.store.findings()) }

  private finished(all: GameRecord[]): Omit<Studied, 'found'>[] {
    return all.flatMap((game) => {
      const color = myColor(game)
      return color && (game.result !== '*' || game.botId === 'imported') && game.moves.length - (game.drill?.from ?? 0) >= 6 ? [{ game, color }] : []
    })
  }
  private look() {
    const all = this.store.ownGames()
    const finished = this.finished(all)
    const recent = [...finished.filter((x) => !x.game.drill).slice(0, RECENT), ...finished.filter((x) => x.game.drill).slice(0, RECENT)]
    return { all, finished, recent, studied: this.study(recent), everything: this.study(finished) }
  }

  private study(games: Omit<Studied, 'found'>[]): Studied[] {
    return games.filter((x) => isReviewed(x.game)).map((x) => {
      const stamp = studyStamp(x.game, x.color), had = this.saved().get(x.game.id)
      if (had?.stamp === stamp) return { ...x, found: had.found }
      const found = findingsOf(x.game, x.color)
      this.saved().set(x.game.id, { stamp, found })
      return { ...x, found }
    })
  }

  /** Big mistakes ready to try, worst first. Pass every game, because old mistakes come back too. */
  private mistakes(studied: Studied[], least = 20): Omit<Mistake, 'why'>[] {
    const cards = this.store.cards()
    const now = this.now().toISOString()
    return studied.flatMap(({ game, color, found }) => found.slips
      .filter((s) => s.loss >= least)
      .filter((s) => { const c = cards.get(cardId.mistake(game.id, s.ply)); return !c || (c.due !== null && c.due <= now) })
      .map((slip) => ({ kind: 'mistake' as const, slip, gameId: game.id, opponent: game.botId === 'imported' ? importedNames(game)[color === 'w' ? 1 : 0] : game.botName, date: game.createdAt, color })))
      .sort((a, b) => b.slip.loss - a.slip.loss)
  }

  openingResults(): OpeningResult[] {
    const { finished, everything } = this.look()
    const found = new Map(everything.map((x) => [x.game.id, x.found]))
    return openingResults(finished.filter((x) => !x.game.drill).map((x) => ({ ...x, found: found.get(x.game.id) })))
  }

  repertoireReport(side: Side, courses: OpeningCourse[]): RepReport {
    const { all, finished } = this.look()
    const rating = ratingHistory([...all].reverse(), readPlacement(this.store.settings().placement)).at(-1)!
    return reportOn(this.store.repertoire(), side, finished.filter((x) => !x.game.drill), rating, courses)
  }

  private habits: Habits | null = null
  /** The games the double learns from, newest first. Practice positions were not the person's own choice. */
  private doubleGames() {
    const { all, finished, everything } = this.look()
    const found = new Map(everything.map((x) => [x.game.id, x.found]))
    const games = finished.filter((x) => !x.game.drill).map((x) => ({ ...x, found: found.get(x.game.id) ?? null }))
    this.habits = learn(games)
    return { all, games, habits: this.habits }
  }
  private readonly rivals = new Map<string, Habits>()
  /** Read again when a game starts, as for the double. */
  private rivalHabits(id: string, again: boolean): Habits {
    let had = this.rivals.get(id)
    if (!had || again) { const r = this.store.rival(id); this.rivals.set(id, (had = learn(r ? rivalGames(r) : []))) }
    return had
  }
  rival(id: string): DoubleView {
    const r = this.store.rival(id)
    if (!r) throw new Error('That player is no longer here.')
    return viewRival(r)
  }
  double(): DoubleView {
    const { all, games, habits } = this.doubleGames()
    return viewDouble(habits, games, all, this.store.settings().placement)
  }
  /** The double's move after these, or null once it has left the person's games. What it knows is read again when a game starts. */
  doubleMove(id: string, moves: string[]): ReturnType<typeof doubleMove> {
    if (id !== 'double') return doubleMove(this.rivalHabits(id, moves.length < 2), moves, this.random)
    return doubleMove(moves.length < 2 || !this.habits ? this.doubleGames().habits : this.habits, moves, this.random)
  }

  private openings() {
    // Positions that have left the repertoire are no longer asked.
    const kept = new Set(this.store.repertoire().filter(isMine).map((m) => cardId.repertoire(m.side, m.key)))
    return [...this.store.cards()].filter(([id]) => id.startsWith('opening:') && (!id.startsWith('opening:rep:') || kept.has(id)))
  }
  private dueNow(cards: ReturnType<Trainer['openings']>): string[] {
    const now = this.now().toISOString()
    return cards.filter(([, c]) => c.due !== null && c.due <= now).map(([id]) => id)
  }

  report(): PracticeReport {
    const { all, recent, studied, everything } = this.look()
    const due = this.mistakes(everything)
    const dueByArea: PracticeReport['dueByArea'] = {}
    for (const { slip } of due) dueByArea[slip.area] = (dueByArea[slip.area] ?? 0) + 1
    const openings = this.openings()
    const stamps = this.store.answers().map((a) => a.at)
    const start = this.now()
    start.setHours(0, 0, 0, 0)
    return {
      first: firstOf(this.stats(30), () => this.stats(null)),
      insights: buildInsights(studied, this.store.attempts(), all.filter((g) => g.drill && !g.drill.id.startsWith(OWN)), everything.filter((x) => hasLines(x.game.evals!)).slice(0, PATTERNS)),
      unstudied: recent.filter((x) => !x.game.evals && !x.game.drill).map((x) => x.game.id),
      unlined: recent.filter((x) => x.game.evals && !x.game.drill && x.game.evals.length === x.game.moves.length + 1 && !hasLines(x.game.evals)).map((x) => x.game.id),
      giftsDue: this.mistakes(everything, 10).filter((m) => m.slip.gift).length,
      mistakesDue: due.length,
      dueByArea,
      openingsDue: this.dueNow(openings),
      openingsSeen: openings.map(([id]) => id),
      today: stamps.filter((s) => s >= start.toISOString()).length,
      streak: dayStreak([...stamps, ...playedGames(all).map((g) => g.updatedAt)], this.now(), readWeek(this.store.settings().weekPlan)?.rest),
      best: this.store.bestScores(),
      memory: this.store.memory(),
      names: unclaimedNames(all)
    }
  }

  private whole(): PlayedGame[] {
    const { finished } = this.look(), games = finished.filter((x) => !x.game.drill)
    const found = new Map(this.study(games).map((x) => [x.game.id, x.found]))
    return games.map((x) => ({ ...x, found: found.get(x.game.id) ?? null }))
  }
  /** Numbers for the Statistics page. Imported games count, and practice positions do not. */
  stats(days: Days): Stats {
    const games = this.whole(), all = this.store.ownGames(), { placement } = this.store.settings(), ratings = ratingsBefore(games, all, placement)
    return buildStats({ games: games.map((g) => ({ ...g, ratings: ratings.get(g.game.id) ?? null })), attempts: this.store.attempts(20000), days, now: this.now(), level: levelOf(games, all, placement) })
  }

  /** The training plan for this week, brought up to date and saved. */
  week(courses: Course[], change?: WeekChange): WeekView {
    const { all, everything } = this.look()
    const settings = this.store.settings(), saved = readWeek(settings.weekPlan), reviewed = this.store.reviews()
    const facts: WeekFacts = {
      now: this.now(), recent: this.stats(30), all: () => this.stats(null), placement: readPlacement(settings.placement), courses, lessons: this.store.progress().lessons,
      attempts: this.store.attempts(5000), games: playedGames(all).map((g) => ({ id: g.id, at: g.updatedAt, drill: g.drill?.area ?? null, reviewed: reviewed.has(g.id) })),
      // The findings name ideas only where the engine's lines are known, as on the Statistics page.
      studied: this.whole().filter((g) => hasLines(g.game.evals ?? [])).sort((a, b) => a.game.createdAt.localeCompare(b.game.createdAt)),
      mistakesDue: this.mistakes(everything).length, linesDue: this.dueNow(this.openings()).length
    }
    const plan = planWeek(saved, facts, change)
    const text = JSON.stringify(plan)
    if (text !== settings.weekPlan) this.store.setSetting('weekPlan', text)
    return viewWeek(plan, facts)
  }

  goals(courses: { done: number; of: number }[]): Goals {
    return buildGoals({ now: this.now(), games: this.store.games(), answers: this.store.answers(), puzzlesSolved: this.store.progress().puzzlesSolved, openingsLearned: this.store.openingsLearned(), best: this.store.bestScores(), courses, rest: readWeek(this.store.settings().weekPlan)?.rest })
  }

  /** Themes to practice, weakest first, each with the reason it was chosen. */
  private weakThemes(studied: Studied[], area?: Area): { theme: string; why: string }[] {
    const rating = this.store.puzzleRating()
    const first = FIRST_THEMES.find(([max]) => rating < max)![1]
    const { areas } = buildInsights(studied, this.store.attempts(), [])
    const out = areas.filter((a) => (area ? a.area === area : a.need > 0.5) && AREAS[a.area].themes.length).flatMap((a) => {
      const known = a.themes.filter((t) => t.right < t.expected).slice(0, 2).map((t) => t.theme)
      const usual = AREAS[a.area].themes.filter((t) => !known.includes(t))
      const start = usual.filter((t) => first.includes(t))
      return [...known, ...(start.length ? start : usual)].slice(0, 3).map((theme) => ({ theme, why: AREAS[a.area].label }))
    })
    return out.length ? out : first.map((theme) => ({ theme, why: 'A good place to start' }))
  }

  /** Adds why the better move is better. Only for the mistakes that are asked, because each one takes a few milliseconds. */
  private explained(list: Omit<Mistake, 'why'>[]): Mistake[] {
    const games = new Map(this.look().everything.map((x) => [x.game.id, x.game]))
    return list.map((m) => ({ ...m, why: whyOf(games.get(m.gameId)!, m.slip) }))
  }

  session(mode: SessionMode, area?: Area, detail?: DetailKey): SessionItem[] {
    const { studied, everything } = this.look()
    // A narrow subject has few examples, so smaller mistakes count as well.
    if (mode === 'gifts') return this.explained(this.mistakes(everything, 10).filter((m) => m.slip.gift).slice(0, 10))
    if (detail) {
      const { label, theme } = describeDetail(detail)
      const items: SessionItem[] = this.explained(this.mistakes(everything, 10).filter((m) => m.slip.details.includes(detail)).slice(0, !theme ? 10 : detail.startsWith('allowed') ? 7 : 4))
      const used = new Set<string>()
      while (theme && items.length < 10) {
        const puzzle = this.store.nextPuzzle(this.puzzles().filter((p) => !used.has(p.id)), { theme }, this.random)
        if (!puzzle) break
        used.add(puzzle.id)
        items.push({ kind: 'puzzle', puzzle, why: label, review: false })
      }
      return items
    }
    const own = this.mistakes(everything).filter((m) => !area || m.slip.area === area)
    if (mode === 'mistakes') return this.explained(own.slice(0, 10))
    const items: SessionItem[] = []
    const used = new Set<string>()
    const add = (p: Puzzle | null, why: string, review: boolean) => { if (p && !used.has(p.id)) { used.add(p.id); items.push({ kind: 'puzzle', puzzle: p, why, review }) } }
    if (mode === 'daily') {
      items.push(...this.explained(own.slice(0, 3)))
      for (const p of this.store.duePuzzles(this.puzzles()).slice(0, 3)) add(p, 'You missed this one before', true)
    }
    const themes = this.weakThemes(studied, area)
    for (let i = 0; items.length < 10 && i < 40; i++) {
      // The weakest theme comes up most often.
      const t = themes[Math.min(Math.floor(this.random() ** 1.6 * themes.length), themes.length - 1)]
      add(this.store.nextPuzzle(this.puzzles().filter((p) => !used.has(p.id)), { theme: t.theme }, this.random), t.why, false)
    }
    return items
  }

  /** A short puzzle near a rating, for placing someone new. */
  placementPuzzle(rating: number, skip: string[]): Puzzle | null {
    const pool = this.puzzles().filter((p) => p.moves.length <= 6 && !skip.includes(p.id)).sort((a, b) => Math.abs(a.rating - rating) - Math.abs(b.rating - rating)).slice(0, 15)
    return pool.length ? pool[Math.floor(this.random() * pool.length)] : null
  }

  /** Positions for the drills: short and long lines, nearest to the person's puzzle rating first. */
  drill(): Puzzle[] {
    const mine = this.store.puzzleRating()
    const near = this.puzzles().filter((p) => p.fen.split(' ')[0].replace(/[^a-z]/gi, '').length > 6).sort((a, b) => Math.abs(a.rating - mine) - Math.abs(b.rating - mine))
    return [...new Set([...near.slice(0, 600), ...near.filter((p) => p.moves.length >= 6).slice(0, 300), ...near.filter((p) => p.moves.length >= 8).slice(0, 300), ...near.filter(isDiscovery).slice(0, 300)])]
  }

  /** A few positions from real games for each number of pieces, for rebuilding them from memory. */
  boards(): Record<number, string[]> {
    const out: Record<number, string[]> = {}
    for (const p of this.puzzles().map((x) => ({ x, at: this.random() })).sort((a, b) => a.at - b.at)) {
      const n = p.x.fen.split(' ')[0].replace(/[^a-z]/gi, '').length
      if (n >= FEWEST_PIECES && n <= MOST_PIECES && (out[n] ??= []).length < 12) out[n].push(p.x.fen)
    }
    return out
  }

  /** Twelve positions to think about: the person's own games and puzzles in turn, leaving out those of the last month. */
  problems(): Problem[] {
    const since = new Date(this.now().getTime() - 30 * 86400000).toISOString()
    const seen = new Set(this.store.attempts(20000).filter((a) => a.kind === 'rush' && a.ref.startsWith(CALC) && a.at >= since).map((a) => a.ref))
    const mix = <T>(all: T[]) => all.map((x) => ({ x, at: this.random() })).sort((a, b) => a.at - b.at).map(({ x }) => x)
    // Newer games match the person's current play better.
    const own = mix(this.look().everything.flatMap(({ game, color, found }) => found.slips
      .filter((s) => s.loss >= 10 && s.ply > 0 && !seen.has(`${CALC}${game.id}:${s.ply}`) && worthThinking(s.fen, s.before))
      .map((s): Problem => ({
        ref: `${CALC}${game.id}:${s.ply}`, fen: s.fen, before: { fen: after(game.startFen, game.moves.slice(0, s.ply - 1)).fen(), uci: game.moves[s.ply - 1] },
        game: { id: game.id, opponent: game.botId === 'imported' ? importedNames(game)[color === 'w' ? 1 : 0] : game.botName, date: game.createdAt, played: s.san, ply: s.ply }
      }))).slice(0, 40)).slice(0, 12)
    const mine = this.store.puzzleRating()
    // After a checkmate in one there is nothing to compare.
    const all = this.puzzles().filter((p) => p.moves.length >= 2 && !p.themes.includes('mateIn1') && !seen.has(`${CALC}p:${p.id}`))
    const near = mix(all.sort((a, b) => Math.abs(a.rating - mine + 100) - Math.abs(b.rating - mine + 100)).slice(0, 80))
    const puzzles: Problem[] = []
    for (const p of near) {
      if (puzzles.length === 12) break
      const fen = after(p.fen, p.moves.slice(0, 1)).fen()
      if (worthThinking(fen)) puzzles.push({ ref: `${CALC}p:${p.id}`, fen, before: { fen: p.fen, uci: p.moves[0] }, game: null })
    }
    return Array.from({ length: 12 }, (_, i) => [own[i], puzzles[i]]).flat().filter(Boolean).slice(0, 12)
  }

  /** A sparring position: what stands out most, or what the person chose instead. */
  spar(positions: PracticePosition[], chosen?: string, skip: string[] = []): SparView {
    const { all, studied, everything } = this.look()
    const { areas, details } = buildInsights(studied, this.store.attempts(), [], everything.filter((x) => hasLines(x.game.evals!)).slice(0, PATTERNS))
    const first = firstOf(this.stats(30), () => this.stats(null))
    const keys = [...new Set([...(first ? [first.key] : []), ...details.slice(0, 5).map((d) => `detail:${d.key}`), ...areas.map((a) => `area:${a.area}`)])]
    const worst = areas.find((a) => a.slips > 0)
    // Without any data, start with a middlegame.
    const key = [chosen, first?.key, worst && `area:${worst.area}`].find((k) => k && subjectOf(k)) ?? 'area:middlegame'
    const games = all.filter(sparOf)
    const rating = ratingHistory([...all].reverse(), readPlacement(this.store.settings().placement)).at(-1)!
    const own = ownStarts(key, everything)
    const start = pickStart(own.length ? own : setStarts(key, positions, rating), new Set(games.map((g) => g.drill!.id)), skip)
    if (!start) throw new Error('There is no position to spar from.')
    return { subjects: keys.flatMap((k) => subjectOf(k) ?? []), key, first: first && { key: first.key, text: first.text }, start, step: stepOf(games), played: games.filter((g) => g.result !== '*').length }
  }
  /** Null while the game is not finished or not analyzed yet. */
  sparred(id: string): SparReport | null {
    const game = this.store.game(id)
    return game && isReviewed(game) && game.result !== '*' ? reportOf(game, this.study([{ game, color: game.playerColor }])[0].found) : null
  }

  /** Puzzles that start easy and get harder, for solving against the clock. */
  rush(): Puzzle[] {
    const all = this.puzzles()
    const low = Math.max(400, Math.min(1000, this.store.puzzleRating() - 400))
    const used = new Set<string>()
    const out: Puzzle[] = []
    for (let i = 0; i < 100; i++) {
      const target = low + i * 25
      const near = all.filter((p) => !used.has(p.id) && Math.abs(p.rating - target) <= 60)
      const pool = near.length ? near : all.filter((p) => !used.has(p.id) && p.rating >= 1900)
      if (!pool.length) break
      const p = pool[Math.floor(this.random() * pool.length)]
      used.add(p.id)
      out.push(p)
    }
    return out
  }

  record(a: { kind: 'lesson' | 'mistake' | 'opening' | 'rush'; ref: string; themes: string[]; ok: boolean; rating?: number } & How): { due: string | null } {
    // Going back or taking a lesson again is not a first try.
    if (a.kind === 'lesson' && this.store.hasAttempt('lesson', a.ref)) return { due: null }
    this.store.addAttempt({ kind: a.kind, ref: a.ref, themes: a.themes, ok: a.ok, rating: a.rating ?? null, mine: a.rating === undefined ? null : this.store.puzzleRating() }, a, this.store.card(a.ref)?.seen)
    if (a.kind !== 'mistake' && (a.kind !== 'opening' || a.ref.startsWith('opening:odd:'))) return { due: null }
    // Repertoire moves never count as learned for good, because they are played in games.
    return { due: this.store.recordCard(a.ref, a, a.ref.startsWith('opening:rep:') ? Infinity : undefined) }
  }
}
