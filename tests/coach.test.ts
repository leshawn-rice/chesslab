import { describe, expect, it } from 'vitest'
import { coachOpponent } from '@shared/bots'
import { Chess } from 'chess.js'
import { afterLead, answerIsTrue, commentPrompt, factsOf, leadOf, momentOf, plainRest, questionFacts, questionPrompt, STOCK_LINES, staysOnFacts, tidy, type CoachView } from '@shared/coach'
import { gainOf, ideasOf, standing } from '@shared/facts'
import { ratingHistory } from '@shared/rating'

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const view = (moves: string[], playing = true): CoachView => ({ startFen: START, moves, color: 'w', playing })

describe('coach', () => {
  it('finds a player for every level', () => {
    const kinds = Array.from({ length: 19 }, (_, i) => coachOpponent(400 + i * 100).bot.kind)
    expect(kinds.slice(0, 6)).toEqual(Array(6).fill('house'))
    expect(kinds.slice(6, 17)).toEqual(Array(11).fill('maia'))
    expect(kinds.slice(17)).toEqual(['stockfish', 'stockfish'])
    const blunders = [400, 500, 600, 700, 800, 900].map((r) => { const { bot } = coachOpponent(r); return bot.kind === 'house' ? bot.level.blunder : 0 })
    expect([...blunders].sort((a, b) => b - a)).toEqual(blunders)
  })

  it('says what a move does from the rules', () => {
    const white = { color: 'w' as const, playing: false }, black = { color: 'b' as const, playing: false }, nobody = { color: null, playing: false }
    expect(ideasOf(START, 'Nf3', white)).toEqual(['brings your knight into the game'])
    expect(ideasOf('4k3/8/8/3q4/8/8/2N5/4K3 w - - 0 1', 'Nb4', black)).toEqual(['attacks your queen on d5'])
    expect(ideasOf('6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', 'Rd8#', nobody)).toEqual(['is checkmate'])
    expect(ideasOf('4k3/8/2n5/8/8/8/8/4KB2 w - - 0 1', 'Bb5', nobody)).toEqual(["attacks Black's knight on c6", "pins Black's knight on c6 to Black's king", "brings White's bishop into the game"])
    expect(ideasOf('4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1', 'Rxd5', white)).toEqual(["takes your opponent's knight on d5 for free"])
    expect(ideasOf('4k3/8/2p5/3q4/8/8/8/3RK3 w - - 0 1', 'Rxd5', white)).toEqual(["takes your opponent's queen on d5 for your rook"])
    expect(ideasOf('4k3/8/8/2b5/8/4N3/8/4K3 w - - 0 1', 'Nd5', { color: 'w', playing: true })).toEqual(['moves your knight out of danger'])
  })

  it('explains a blunder without a model', () => {
    const v = view(['e2e4', 'e7e5', 'd1h5', 'b8c6', 'h5e5'])
    const m = momentOf(v, { cp: 20, best: 'f1c4' }, { cp: -800, best: 'c6e5' })
    const text = plainRest(m, v)
    expect(STOCK_LINES).toContain(leadOf(m, v))
    expect(commentPrompt(m, v)[0].content).toContain(leadOf(m, v))
    expect(text).toContain('That lets me play Nxe5, taking your queen on e5 for free.')
    expect(text).toContain('Bc4 was better')
    expect(m.verdict).toBe('blunder')
  })

  it('opens with a verdict and needs no model for checkmate', () => {
    const v = view(['e2e4', 'e7e5', 'd1h5', 'b8c6', 'f1c4', 'g8f6', 'h5f7'])
    const m = momentOf(v, { cp: 900, mate: 1, best: 'h5f7' }, { cp: 100000, best: null })
    expect([leadOf(m, v), plainRest(m, v), m.over]).toEqual(["That's checkmate.", 'Well done!', true])
    expect(new Set([1, 3, 5].map((n) => leadOf({ ...m, ideas: [], verdict: 'good' }, { ...v, moves: Array(n).fill('') }))).size).toBe(3)
  })

  it('keeps comments to the moves it was told about', () => {
    const v = view(['e2e4'])
    const m = momentOf(v, { cp: 30, best: 'e2e4' }, { cp: 30, best: 'e7e5' })
    expect(staysOnFacts('Your pawn on e4 takes space.', m, v)).toBe(true)
    expect(staysOnFacts('Next, play Nf3 and castle.', m, v)).toBe(false)
    expect(commentPrompt(m, v)[1].content).toContain('the position is about equal')
    expect(questionPrompt({ ...v, question: 'Why?', earlier: [] }, ['A fact.'])[1].content).toContain('Question: Why?')
    expect(standing({ cp: 0, mate: -2, best: null }, { color: null, playing: false })).toBe('Black can force checkmate')
    expect(['That', "That's good. It wins", 'It wins'].map((t) => afterLead(t, "That's good."))).toEqual(['', 'It wins', 'It wins'])
    expect(tidy('<think>hm</think> **Good** move, *really*.')).toBe('Good move, really.')
  })

  /** The game position where the coach once mixed up the sides: Ne5 unpins the bishop's way to White's queen. */
  const UNPIN = 'rn1qkb1r/pp3ppp/8/3n4/2p3b1/P2P1N2/1PPB1PPP/R2QKB1R w KQkq - 0 9'
  const unpin = (color: 'w' | 'b' | null, playing = false) => { const v: CoachView = { startFen: UNPIN, moves: ['f3e5'], color, playing }; return { v, m: momentOf(v, { cp: -276, best: 'd3c4' }, { cp: -700, best: 'g4d1' }) } }

  it('knows whose queen is lost', () => {
    const { v, m } = unpin('b')
    expect(m.verdict).toBe('inaccuracy')
    expect(leadOf(m, v)).toContain('inaccuracy')
    expect(plainRest(m, v)).toBe("Your opponent's knight was shielding their queen on d1 from your bishop on g4. That lets you play Bxd1, taking your opponent's queen on d1 for your bishop. dxc4 was better: it takes your pawn on c4 for free, attacks your knight on d5 and keeps their queen on d1 safe. Your opponent was already in trouble, so it changes less than it seems.")
    expect(plainRest(unpin('w').m, unpin('w').v)).toContain('Your knight was shielding your queen on d1')
    expect(plainRest(unpin('w', true).m, unpin('w', true).v)).toContain('That lets me play Bxd1, taking your queen on d1 for my bishop.')
    expect(plainRest(unpin(null).m, unpin(null).v)).toContain("That lets Black play Bxd1, taking White's queen on d1 for Black's bishop.")
  })

  it.each([
    [true, 'It moved the knight that was shielding their queen, so you can take it with Bxd1. Capturing your pawn with dxc4 was better.'],
    [true, "Your opponent's knight left f3, and now you can win their queen on d1 with your bishop."],
    [true, 'You are winning now.'],
    // What the coach really said.
    [false, 'It ignores the immediate opportunity to win your queen. By playing Ne5 instead of capturing on d1, White missed a chance to gain a massive material advantage.'],
    [false, 'Your opponent could have taken your queen with Bxd1.'],
    [false, 'Your opponent can take the queen on d1.'],
    [false, 'That loses your queen.'],
    [false, 'You missed dxc4.'],
    [false, 'Your opponent is winning.'],
    [false, "It attacks your rook on h8."],
    [false, 'Next comes Bb4+ with a strong check.'],
    [false, 'That was a blunder.'],
    [false, 'Your knight was shielding the queen.'],
    [false, 'You should have played dxc4 instead.'],
    [false, 'Your move lets the bishop take the queen.'],
    [false, 'Your opponent can take your pawn.'],
    [true, 'Your opponent should have taken your pawn on c4 instead.'],
    [true, 'This lets you take the queen on d1 with your bishop. Your opponent should have played dxc4 to take your pawn and keep their queen safe.']
  ])('checks a comment against the facts: %s, %s', (ok, text) => {
    const { v, m } = unpin('b')
    expect(staysOnFacts(text, m, v)).toBe(ok)
  })

  it('checks answers against the board', () => {
    const { v, m } = unpin('b')
    const q = { ...v, question: 'What now?', earlier: [] }, now = { cp: -700, best: 'g4d1' }
    const facts = questionFacts(q, now, m)
    expect(facts.join(' ')).toContain("The best move is Bxd1. It takes your opponent's queen on d1 for your bishop and attacks")
    expect(answerIsTrue("Take your opponent's queen on d1 with Bxd1. You are winning.", q, facts, now)).toBe(true)
    expect(answerIsTrue('Your queen on d1 is in danger.', q, facts, now)).toBe(false)
    expect(answerIsTrue('Play Qxe5 at once.', q, facts, now)).toBe(false)
    expect(answerIsTrue('Your opponent is clearly better.', q, facts, now)).toBe(false)
  })

  it('its own facts always pass its own check', () => {
    // Games with plenty of loose pieces, seen from every side.
    let seed = 7
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647
    for (let n = 0; n < 6; n++) {
      const g = new Chess()
      const moves: string[] = []
      for (let i = 0; i < 40 && !g.isGameOver(); i++) {
        const all = g.moves({ verbose: true }), pick = (xs: typeof all) => xs[Math.floor(random() * xs.length)]
        const best = pick(all), move = pick(all)
        const color = ([null, 'w', 'b'] as const)[n % 3], v: CoachView = { startFen: START, moves: [...moves, move.lan], color, playing: color !== null && n % 2 === 0 }
        const reply = (() => { const h = new Chess(move.after); const c = h.moves({ verbose: true }); return c.find((x) => x.captured && gainOf(h.fen(), x) > 0) ?? pick(c) })()
        const sign = g.turn() === 'w' ? 1 : -1
        const m = momentOf(v, { cp: 0, best: best.lan }, { cp: random() < 0.5 ? -400 * sign : 0, best: reply?.lan ?? null })
        const rest = plainRest(m, { ...v, opening: undefined })
        if (!m.over) expect(staysOnFacts(rest, m, v), `${m.fenBefore} ${m.san}: ${rest} | ${factsOf(m, v).join(' ')}`).toBe(true)
        g.move(move.san); moves.push(move.lan)
      }
    }
  })

  it('never rates games with the coach', () => {
    const g = { result: '1-0', playerColor: 'w' as const, botRating: 1500, createdAt: '2026-01-01', assisted: false, moves: ['e2e4', 'e7e5'] }
    expect(ratingHistory([{ ...g, botId: 'coach' }])).toHaveLength(1)
    expect(ratingHistory([{ ...g, botId: 'pip' }])).toHaveLength(2)
  })
})
