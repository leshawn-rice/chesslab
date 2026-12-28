import { describe, expect, it } from 'vitest'
import { Chess } from 'chess.js'
import { coachOpponent } from '@shared/bots'
import { leftOpening, momentOf, plainComment } from '@shared/coach'
import { bookView, describePlan, openingChoices, planMove, planPrompt, readPlan, settleSide, sideFor, type PlanDraft } from '@shared/plan'
import { loadPractice } from '../src/main/content'

const practice = loadPractice('content')
const choices = openingChoices(practice)
const choice = (n: string) => choices.find((c) => c.name === n)!
const none: PlanDraft = { opening: null, position: null, color: null, style: null, level: null }

describe('coach game plans', () => {
  it('knows every opening with legal lines, and the side that chooses it', () => {
    expect(choices.length).toBeGreaterThan(40)
    expect(choice('Italian Game').side).toBe('w')
    expect(choice('Italian Game').lines.length).toBeGreaterThan(4)
    expect(choice('Italian Game').start).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'])
    for (const n of ['Sicilian Defense', 'Caro-Kann Defense', 'Caro-Kann, Advance', 'French Defense', "King's Indian Defense", 'Slav Defense']) expect(choice(n).side).toBe('b')
    for (const n of ['Sicilian Defense, Alapin', 'London System', "King's Gambit", "Queen's Gambit"]) expect(choice(n).side).toBe('w')
  })

  it('always reaches the opening when the player plays along, from either side', () => {
    for (const c of choices) for (let i = 0; i < 5; i++) {
      const g = new Chess()
      while (g.history().length < c.start.length) g.move(planMove(c, g.fen())!)
      expect(g.history()).toEqual(c.start)
    }
  })

  it('accepts another move order, and notices when the player leaves', () => {
    const g = new Chess()
    for (const m of ['e4', 'e5', 'Bc4']) g.move(m)
    g.move('Nc6')
    expect(planMove(choice('Italian Game'), g.fen())).toBe('g1f3')
    const start = new Chess()
    expect(bookView(choice('Italian Game'), start.fen(), 'e2e4').left).toBeUndefined()
    expect(bookView(choice('Italian Game'), start.fen(), 'd2d4').left).toEqual(['e4'])
    const v = { startFen: start.fen(), moves: ['d2d4'], color: 'w' as const, playing: true, opening: 'Italian Game' }
    const m = { ...momentOf(v, { cp: 30, best: 'e2e4' }, { cp: 25, best: 'd7d5' }), book: { left: ['e4'] } }
    expect(leftOpening(m, v) + plainComment(m, v)).toMatch(/^That leaves the Italian Game, where e4 is usual here/)
  })

  it('reads a model answer and drops whatever is not on offer', () => {
    const read = (o: object) => readPlan(`Sure!\n\`\`\`json\n${JSON.stringify(o)}\n\`\`\``, 'the request', choices, practice)
    expect(read({ opening: 'italian game', position: null, color: 'white', style: null, level: 1234, exact: true })).toEqual({ draft: { ...none, opening: 'Italian Game', color: 'w', level: 1200 }, exact: true })
    expect(read({ opening: 'Bongcloud', exact: true })).toEqual({ draft: none, exact: false })
    expect(read({ position: 'rook-active', opening: 'Italian Game', style: 'dance', exact: true })?.draft).toEqual({ ...none, position: 'rook-active' })
    expect(readPlan('I would love to!', 'x', choices, practice)).toBeNull()
    const dragon = JSON.stringify({ opening: 'Sicilian Defense, Dragon', exact: false })
    expect(readPlan(dragon, 'play against the Sicilian Dragon', choices, practice)?.exact).toBe(true)
    expect(readPlan(dragon, 'the Hyperspeed Whatever', choices, practice)?.exact).toBe(false)
    expect(planPrompt('x', choices, practice)[1].content).toContain('Italian Game')
  })

  it('can pick a side at random, except where only one works', () => {
    const d: PlanDraft = { ...none, opening: 'Italian Game', color: 'random' }
    expect(describePlan(d, choices, practice, 900)).toContain('and your side will be random.')
    expect([0.1, 0.9].map((r) => sideFor(settleSide(d, () => r), choices, practice))).toEqual(['w', 'b'])
    expect(describePlan(settleSide(d, () => 0.9), choices, practice, 900)).toContain('and you have Black.')
    const fixed = settleSide({ ...none, position: 'dragon-black', color: 'random' }, () => 0.1)
    expect(sideFor(fixed, choices, practice)).toBe('b')
    expect(describePlan(fixed, choices, practice, 900)).toContain('and you have Black. It only works from that side.')
    expect(readPlan('{"opening":"Italian Game","color":"random","exact":true}', 'x', choices, practice)?.draft.color).toBe('random')
  })

  it('says what will really happen', () => {
    expect(describePlan({ ...none, opening: 'Caro-Kann Defense' }, choices, practice, 900)).toBe("We'll play the Caro-Kann Defense, and you have Black. I'll play at about 900. It starts 1. e4 c6 2. d4 d5.")
    expect(describePlan({ ...none, style: 'attack', level: 2000 }, choices, practice, 900)).toContain('about 1450, going for your king')
    const { bot } = coachOpponent(1450, 'attack')
    expect(bot.kind === 'house' && bot.level).toMatchObject({ depth: 6, style: 'attack', noise: 10, blunder: 0 })
  })
})
