import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import type { GameRecord } from '@shared/api'
import { buildInsights, endKind, noSkills, noVerdicts, studyGame, type Attempt, type GameFindings } from '@shared/insights'
import { cardId } from '@shared/practice'
import { fewerBy, rateChange, rateOf, rateOver } from '@shared/rates'
import { ratingsBefore } from '@shared/game-rating'
import { atMost, buildStats, changeOf, differsOf, mistakesByMove, pawnsLost, puzzlesOf, returnsOf, usualAt } from '@shared/stats'
import { fromLichess, toLichess } from '@shared/double'

const now = new Date('2026-12-28T12:00:00Z')
const ago = (days: number) => new Date(now.getTime() - days * 86400000).toISOString()
let n = 0
const make = (days: number, accuracy: number, more: Partial<GameFindings> = {}, result = '1-0') => ({
  game: { id: `g${n++}`, createdAt: ago(days), startFen: new Chess().fen(), moves: ['e2e4'], evals: [{ cp: 0, best: 'e2e4', line: ['e2e4'] }, { cp: 0, best: null }], result, clock: null, botId: 'pip', botName: 'Pip' } as unknown as GameRecord,
  color: 'w' as const,
  found: { accuracy, slips: [], lossByPhase: { opening: { moves: 10, loss: 5 }, middlegame: { moves: 0, loss: 0 }, endgame: { moves: 0, loss: 0 } }, chances: [], gifts: [], wasWinning: false, afterOpening: null, endgame: { kinds: {}, ahead: null }, skills: noSkills(), verdicts: noVerdicts(), wasLosing: false, ...more } as GameFindings
})
const stats = (games: ReturnType<typeof make>[], days: 7 | 30 | 90 | null = 30, attempts: Attempt[] = []) => buildStats({ games, attempts, days, now })

describe('changes', () => {
  it('are only named when there are enough games and chance is unlikely', () => {
    expect(changeOf([50, 51, 52, 50], [90, 91, 92, 90, 91], true)).toBeNull()
    expect(changeOf([50, 60, 70, 55, 65], [52, 68, 66, 58, 63], true)).toBe('steady')
    expect(changeOf([50, 51, 52, 50, 49], [90, 91, 92, 90, 91], true)).toBe('better')
    expect(changeOf([50, 51, 52, 50, 49], [90, 91, 92, 90, 91], false)).toBe('worse')
    expect(changeOf([50, 50, 50, 50, 50], [50, 50, 50, 50, 50], true)).toBe('steady')
  })
  it('compare with the same number of days before, not with everything', () => {
    const s = stats([...[1, 5, 9, 14, 20].map((d, i) => make(d, 90 + i)), ...[31, 35, 40, 50, 59].map((d, i) => make(d, 60 + i)), make(61, 5)])
    expect(s.accuracy).toEqual({ now: 92, games: 5, before: 62, gamesBefore: 5, change: 'better' })
    expect(stats([make(1, 80), make(200, 20)], null).accuracy).toMatchObject({ now: 50, games: 2, before: null, change: null })
  })
})

describe('blunders in a row', () => {
  const bad = (...plies: number[]) => make(1, 80, { slips: plies.map((ply) => ({ ply, loss: 40, area: 'safety', details: [], gift: null })) as unknown as GameFindings['slips'] })
  const said = (...games: ReturnType<typeof make>[]) => buildInsights(games, [], []).habits.join(' ')
  it('are counted inside each game, not from one game to the next', () => {
    expect(said(bad(10), bad(12), bad(14))).not.toContain('right after another')
    expect(said(bad(10, 12), bad(14), bad(20, 22))).toContain('2 times, one blunder came right after another.')
  })
})

describe('the accuracy chart', () => {
  it('names a day once when all games of a point are from that day', () => {
    const line = stats(Array.from({ length: 90 }, () => make(3, 80))).line
    expect(new Set(line.map((x) => x.label))).toEqual(new Set(['Dec 25, 3 games']))
  })
})

describe('advice', () => {
  it('says when there are too few games', () => {
    expect(stats([make(1, 80), make(2, 80)]).advice.text).toContain('Not enough games yet. This needs at least 5 analyzed games from the last 30 days, and there are 2.')
  })
  it('joins what improved with what still goes wrong, and links to the practice', () => {
    const rook = (loss: number) => ({ endgame: { kinds: { rook: { moves: 10, loss } }, ahead: 'pawn' as const } })
    const s = stats([...[1, 2, 3, 4, 5, 6].map((d, i) => make(d, 80, rook(10 + i), i ? '0-1' : '1-0')), ...[31, 32, 33, 34, 35].map((d, i) => make(d, 80, rook(60 + i)))])
    expect(s.advice.text).toBe('Your rook endgames improved over the last 30 days, but you still won only 1 of 6 endgames when you were a pawn or two ahead, and most players win about 6 in 10. That is only a few games, but worth some practice.')
    expect(s.advice.action?.to).toBe('/practice/positions?kind=endgame')
  })
  it('names no weak spot without evidence', () => {
    expect(stats([1, 2, 3, 4, 5].map((d) => make(d, 95))).advice.text).toContain('No clear weak spot')
  })
})

describe('practice', () => {
  const slips = (...details: string[]) => ({ slips: [{ ply: 0, details, area: 'tactics', loss: 20, phase: 'middlegame' }], chances: details.flatMap((d) => (d.startsWith('missed:') ? [{ motif: d.slice(7), ply: 0, found: false }] : [])) }) as unknown as Partial<GameFindings>
  const puzzles = (theme: string, count: number) => Array.from({ length: count }, (_, i) => ({ at: ago(20 - i * 0.01), kind: 'puzzle', ref: `${theme}${i}`, themes: [theme], ok: i > 3 }) as Attempt)
  const span = (from: number, count: number, more?: Partial<GameFindings>) => Array.from({ length: count }, (_, i) => make(from - i * 0.1, 80, more))
  const took = (motif: string) => ({ chances: [{ motif, ply: 0, found: true }] }) as unknown as Partial<GameFindings>
  it('compares chances and moves before and after, next to what was not practiced', () => {
    const games = [...span(30, 6, slips('missed:fork', 'allowed:pin')), ...span(28, 6, took('fork')), ...span(10, 6, { ...slips('allowed:pin'), ...took('fork') }), ...span(8, 6, took('fork'))]
    expect(stats(games, 7, puzzles('fork', 12)).training).toMatchObject([{ key: 'fork', tried: 12, right: 8, games: { before: 12, after: 12 },
      parts: [{ kind: 'missed', before: { count: 6, of: 12 }, after: { count: 0, of: 12 }, change: 'better' }, { kind: 'allowed', before: { count: 0, of: 120 }, after: { count: 0, of: 120 }, change: null }],
      others: { labels: ['Pins'], parts: [{ kind: 'missed', before: { of: 0 }, change: null }, { kind: 'allowed', before: { count: 6, of: 120 }, after: { count: 6, of: 120 }, change: 'steady' }] } }])
    // Some practice on pins makes them neither one nor the other.
    expect(stats(games, 7, [...puzzles('fork', 12), ...puzzles('pin', 5)]).training[0].others).toBeNull()
    expect(stats(games, 7, puzzles('fork', 9)).training).toEqual([])
  })
  it('says nothing with too few games, or when it hardly ever came up', () => {
    expect(stats([...span(30, 9, slips('missed:fork')), ...span(10, 30, took('fork'))], 7, puzzles('fork', 12)).training[0].parts[0].change).toBeNull()
    expect(stats([...span(30, 20), make(29, 80, slips('missed:fork')), ...span(10, 30, took('fork'))], 7, puzzles('fork', 12)).training[0].parts[0].change).toBeNull()
    // Missed less often in all, but only because the chances did not come up.
    expect(stats([...span(30, 20, slips('missed:fork')), ...span(10, 5, slips('missed:fork')), ...span(9, 25)], 7, puzzles('fork', 12)).training[0].parts[0]).toMatchObject({ after: { count: 5, of: 5 }, change: null })
  })
  it('keeps taking pieces apart from looking after them, and counts own mistakes as practice', () => {
    const games = span(30, 12, slips('allowed:hanging'))
    const own = games.map((g, i) => ({ at: ago(20 - i * 0.01), kind: 'mistake', ref: cardId.mistake(g.game.id, 0), themes: [], ok: true }) as unknown as Attempt)
    expect(stats(games, 7, own).training.map((t) => [t.key, t.tried])).toEqual([['allowed:hanging', 12]])
    expect(stats(games, 7, puzzles('hangingPiece', 12)).training.map((t) => t.key)).toEqual(['missed:hanging'])
  })
  it('takes a tactic that stays on the board as one chance', () => {
    const chances = [0, 2, 4, 20, 22, 40].map((ply) => ({ motif: 'fork', ply, found: ply !== 2 && ply !== 40 }))
    expect(stats([make(30, 80, { chances } as Partial<GameFindings>)], 7, puzzles('fork', 12)).training[0].parts[0].before).toMatchObject({ count: 2, of: 3 })
  })
  it('says what else was different', () => {
    const at = (days: number, rating: number, more = {}) => { const g = make(days, 80); Object.assign(g.game, { botRating: rating, ...more }); return g }
    const list = (after: number, more = {}) => [...Array(6)].map((_, i) => at(20 + i, 1000)).concat([...Array(6)].map((_, i) => at(5 + i, after, more)))
    expect(differsOf(list(1040), ago(15))).toEqual([])
    expect(differsOf(list(1200), ago(15))).toEqual(['Your later opponents were rated about 200 points higher.'])
    expect(differsOf(list(1000, { clock: { minutes: 3, increment: 0 } }), ago(15))).toEqual(['Bullet and blitz were 0% of the earlier games, and 100% of the later ones.'])
    expect(differsOf(list(1500, { imported: { site: 'lichess', whiteRating: 1500, blackRating: 1500 } }), ago(15))).toEqual(['Most of the earlier games came from ChessLab, and most of the later ones from Lichess.'])
  })
  it('rarely sees a change where there is none', () => {
    let seed = 7, wrong = 0
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    for (let i = 0; i < 400; i++) {
      const games = [30, 10].flatMap((d) => Array.from({ length: 30 }, (_, k) => make(d - k * 0.1, 80, random() < 0.3 ? slips('missed:fork', 'allowed:fork') : took('fork'))))
      if (stats(games, 7, puzzles('fork', 12)).training[0].parts.some((p) => p.change !== 'steady')) wrong++
    }
    expect(wrong / 400).toBeLessThan(0.04)
  })
  it('sees no change when mistakes bunch in a few bad games', () => {
    let seed = 5
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    // In three games of ten, mistakes are six times as common.
    const game = () => { const p = random() < 0.3 ? 0.18 : 0.03; return { count: Array.from({ length: 35 }, () => random() < p).filter(Boolean).length, of: 35 } }
    let wrong = 0, inside = 0
    const real = 0.3 * 0.18 + 0.7 * 0.03
    for (let i = 0; i < 400; i++) {
      const [a, b] = [Array.from({ length: 50 }, game), Array.from({ length: 50 }, game)], r = rateOver(a)
      if (rateChange(a, b, 0.01) !== 'steady') wrong++
      if (r.low <= real && r.high >= real) inside++
    }
    expect(wrong / 400).toBeLessThan(0.04)
    expect(inside / 400).toBeGreaterThan(0.9)
    // A real change is still seen, and the answer is the same each time.
    const [bad, good] = [Array.from({ length: 50 }, game), Array.from({ length: 50 }, game).map((g) => ({ ...g, count: Math.floor(g.count / 4) }))]
    expect([rateChange(bad, good, 0.01), rateChange(good, bad, 0.01), rateChange(bad, good, 0.01)]).toEqual(['better', 'worse', 'better'])
  })
  it('gives the exact chance of an uneven split', () => {
    expect(fewerBy(0, 2, 2, 4)).toBeCloseTo(1 / 6)
    expect(fewerBy(1, 2, 2, 4)).toBeCloseTo(5 / 6)
    expect(fewerBy(2, 2, 2, 4)).toBeCloseTo(1)
  })
  it('gives ranges that hold the real share most of the time', () => {
    let seed = 11, inside = 0
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    for (let i = 0; i < 2000; i++) { const share = random(), r = rateOf(Array.from({ length: 15 }, () => random() < share).filter(Boolean).length, 15); if (r.low <= share && r.high >= share) inside++ }
    expect(inside / 2000).toBeGreaterThan(0.92)
    expect(rateOf(0, 0)).toMatchObject({ low: 0, high: 1 })
  })
  it('looks back month by month', () => {
    const s = stats([make(1, 80, slips('missed:fork')), make(2, 90, took('fork')), make(40, 60), ...span(500, 1)], 7, puzzles('fork', 12))
    expect(s.months.map((m) => [m.month, m.games, m.accuracy, m.tactical, m.answers])).toEqual([['2026-12', 2, 85, 0.5, 12], ['2026-11', 1, 60, 0, 0], ['2025-08', 1, 80, 0, 0]])
  })
  it('gives the numbers behind the advice', () => {
    const s = stats([...span(20, 6, slips('missed:fork')), ...span(10, 4, took('fork'))])
    expect(s.advice).toMatchObject({ focus: 'detail:missed:fork', why: ['A chance for this came up 10 times, and you missed 6, or 60%. The real share is most likely between 31% and 83%.', 'No other kind of mistake with at least 5 examples cost you more winning chances.', '6 examples are not many, so this can still change with your next games.'] })
    expect(stats([1, 2, 3, 4, 5].map((d) => make(d, 95))).advice.why).toEqual([])
  })
  it('counts what was right and then missed on a later day', () => {
    const answer = (kind: string, ref: string, day: number, ok: boolean) => ({ at: ago(day), kind, ref, themes: [], ok }) as unknown as Attempt
    expect(returnsOf([
      answer('mistake', 'a', 1, false), answer('mistake', 'a', 5, true), answer('mistake', 'a', 9, false), answer('mistake', 'b', 5, true), answer('mistake', 'b', 4.9, false),
      answer('puzzle', 'p', 9, false), answer('review', 'p', 6, true), answer('review', 'p', 2, true), answer('rush', 'p', 1, false)
    ])).toEqual([{ kind: 'mistake', asked: 1, missed: 1 }, { kind: 'puzzle', asked: 1, missed: 0 }])
  })
})

it('adds up pawns given away by one side', () => {
  const g = { startFen: new Chess().fen(), moves: ['e2e4', 'e7e5', 'd1h5'], evals: [{ cp: 20, best: 'd2d4' }, { cp: -30, best: 'c7c5' }, { cp: 70, best: 'g1f3' }, { cp: 0, mate: -1, best: null }] } as unknown as GameRecord
  expect(pawnsLost(g, 'w')).toBeCloseTo(0.5 + 10.7)
  expect(pawnsLost(g, 'b')).toBeCloseTo(1)
})
it('knows how likely a run of results is', () => { expect(atMost(1, 2, 0.5)).toBeCloseTo(0.75); expect(atMost(0, 5, 0.6)).toBeCloseTo(0.4 ** 5) })

it('notices kinds of endgames and a lead that was kept', () => {
  expect(['4k3/p7/8/8/8/8/P7/4K3', '4k3/r7/8/8/8/8/R7/4K3', '4k3/n7/8/8/8/8/B7/4K3', '4k3/n7/8/8/8/8/R7/4K3'].map((f) => endKind(`${f} w - - 0 1`))).toEqual(['pawn', 'rook', 'minor', 'mixed'])
  const moves = ['e1d1', 'e8d8', 'd1e1', 'd8e8', 'e1f1', 'e8f8']
  const g = { startFen: '4k3/8/8/8/8/8/P7/4K3 w - - 0 1', moves, evals: Array.from({ length: 7 }, () => ({ cp: 100, best: null })) } as unknown as GameRecord
  expect(studyGame(g, 'w').endgame).toEqual({ kinds: { pawn: { moves: 3, loss: 0 } }, ahead: 'pawn' })
  expect(studyGame(g, 'b').endgame.ahead).toBeNull()
})

describe('skills', () => {
  const FEN = '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 30'
  const study = (startFen: string, moves: string[], evals: object[]) => studyGame({ startFen, moves, evals } as never, 'w')
  it('leaves out moves of games that are already decided', () => {
    const at = (cp: number) => study(FEN, ['d1d2'], [{ cp, best: 'd1d3', line: ['d1d3'] }, { cp, best: null }]).skills
    expect(at(100).endgame.moves).toBe(1)
    expect(at(900).endgame.moves).toBe(0)
    expect(at(-900).endgame.moves).toBe(0)
  })
  it('counts a move as tactics when something could be won, and otherwise as strategy in the middlegame', () => {
    // Black's queen on d5 can be taken for free.
    const fen = 'r1b1kbnr/ppp1pppp/2n5/3q4/8/2N2N2/PPPP1PPP/R1BQKB1R w KQkq - 0 15'
    const line = ['c3d5', 'e7e6', 'd5c3'], won = study(fen, ['c3d5'], [{ cp: 200, best: 'c3d5', line }, { cp: 200, best: 'e7e6', line: line.slice(1) }]).skills
    expect(won).toMatchObject({ tactics: { moves: 1, sum: expect.closeTo(100, 2) }, strategy: { moves: 0 } })
    const quiet = ['a2a3', 'd5d8', 'd2d4'], calm = study(fen, ['a2a3'], [{ cp: 20, best: 'a2a3', line: quiet }, { cp: 20, best: 'd5d8', line: quiet.slice(1) }]).skills
    expect(calm).toMatchObject({ tactics: { moves: 0 }, strategy: { moves: 1 } })
    // Without the engine's line nobody knows which it is.
    expect(study(fen, ['a2a3'], [{ cp: 20, best: 'a2a3' }, { cp: 20, best: 'd5d8' }]).skills).toMatchObject({ tactics: { moves: 0 }, strategy: { moves: 0 } })
  })
  it('does not count taking back what was just taken', () => {
    // White takes the knight on c6, and Black takes back.
    const fen = 'r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 15', back = ['d7c6', 'e1g1', 'g8f6']
    const s = studyGame({ startFen: fen, moves: ['b5c6', 'd7c6'], evals: [{ cp: 30, best: 'b5c6', line: ['b5c6', ...back] }, { cp: 30, best: 'd7c6', line: back }, { cp: 30, best: 'e1g1', line: back.slice(1) }] } as never, 'b').skills
    expect(s).toMatchObject({ tactics: { moves: 0 }, strategy: { moves: 1 } })
  })
  it('adds up moves, not games, and compares with the days before', () => {
    const skill = (sum: number, moves: number) => ({ skills: { ...noSkills(), tactics: { sum, moves } } })
    const s = stats([make(1, 80, skill(900, 10)), make(2, 80, skill(0, 1)), make(3, 80)])
    const tactics = s.skills.find((x) => x.skill === 'tactics')!
    expect(tactics.figure.now).toBeCloseTo(900 / 11)
    expect(tactics).toMatchObject({ moves: 11, usual: null, figure: { games: 2, change: null } })
    const better = stats([1, 2, 3, 4, 5, 6].flatMap((d) => [make(d, 80, skill(900 + d, 10)), make(d + 31, 80, skill(500 + d, 10))]))
    expect(better.skills.find((x) => x.skill === 'tactics')!.figure.change).toBe('better')
    expect(better.skills.find((x) => x.skill === 'opening')!.figure).toMatchObject({ now: null, games: 0 })
  })
  it('counts mistakes by move number, also when Black starts', () => {
    const slips = [{ ply: 0, loss: 25 }, { ply: 20, loss: 40 }, { ply: 22, loss: 12 }] as never
    const white = mistakesByMove({ startFen: new Chess().fen(), moves: Array(24).fill('') }, 'w', { slips })
    expect(white.slice(0, 3)).toEqual([{ count: 1, of: 10 }, { count: 1, of: 2 }, { count: 0, of: 0 }])
    const black = mistakesByMove({ startFen: '4k3/8/8/8/8/8/8/4K3 b - - 0 10', moves: ['', '', ''] }, 'b', { slips: [] })
    expect(black.slice(0, 2)).toEqual([{ count: 0, of: 1 }, { count: 0, of: 1 }])
  })
})
describe('what is usual', () => {
  it('grows between the ratings that were measured and stays the same beyond them', () => {
    expect(usualAt('tactics', 500)).toBe(usualAt('tactics', 900))
    expect(usualAt('tactics', 1250)).toBeGreaterThan(usualAt('tactics', 900))
    expect(usualAt('tactics', 2600)).toBe(usualAt('tactics', 2300))
  })
  it('turns ratings into Lichess ratings and back', () => { for (const r of [700, 1000, 1200, 1300, 1400, 1450, 1900]) expect(Math.abs(fromLichess(toLichess(r)) - r)).toBeLessThanOrEqual(1) })
  it('is only shown for a rating that is known', () => {
    const of = (level?: { rating: number; from: string; guess?: true }) => buildStats({ games: [make(1, 80)], attempts: [], days: 30, now, level })
    expect(of({ rating: 1200, from: 'x' })).toMatchObject({ level: { rating: 1200, nearest: null } })
    expect(of({ rating: 400, from: 'x' }).level!.nearest).toBe(900)
    expect(of({ rating: 600, from: 'x', guess: true })).toMatchObject({ level: null, skills: [{ usual: null }, {}, {}, {}] })
  })
})
it('compares results with what both ratings predict', () => {
  const s = buildStats({ games: [make(1, 80), make(2, 80, {}, '0-1')].map((g, i) => ({ ...g, ratings: { mine: 1200, theirs: i ? 1250 : 1500 } })), attempts: [], days: 30, now })
  expect(s.versus).toMatchObject([{ gap: 'stronger', wins: 1 }, { gap: 'even', losses: 1 }])
  expect(s.versus[0].expected).toBeCloseTo(15.1, 1)
})
it('takes ratings from before each game, and none from games with hints', () => {
  const g = (id: string, day: number, more = {}) => ({ id, createdAt: ago(day), botId: 'pip', botRating: 600, playerColor: 'w', result: '1-0', moves: ['e2e4', 'e7e5'], assisted: false, ...more }) as unknown as GameRecord
  const rated = (n: number) => Array.from({ length: n }, (_, i) => g(`r${i}`, 20 - i)), of = (all: GameRecord[]) => [...ratingsBefore(all.map((game) => ({ game, color: 'w' as const })), all).keys()]
  // The first games say too little about how strong someone is.
  expect(of([g('c', 1), g('b', 2, { assisted: true }), ...rated(4)])).toEqual([])
  expect(of([g('c', 1), g('b', 2, { assisted: true }), ...rated(5)])).toEqual(['c'])
})
it('sums up puzzles, without the ones that were asked again', () => {
  const a = (days: number, kind: string, ok: boolean, mine: number) => ({ at: ago(days), kind, ref: `${days}`, themes: [], ok, mine }) as unknown as Attempt
  expect(puzzlesOf([a(1, 'puzzle', true, 830), a(3, 'puzzle', false, 800), a(2, 'review', true, 815), a(50, 'puzzle', true, 700)], ago(30))).toMatchObject({ tried: 2, right: 1, line: [{ value: 800 }, { value: 830 }] })
  expect(puzzlesOf([], '')).toBeNull()
})
