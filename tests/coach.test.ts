import { describe, expect, it } from 'vitest'
import { coachOpponent } from '@shared/bots'
import { afterLead, commentPrompt, ideasOf, leadOf, momentOf, plainRest, questionPrompt, standing, STOCK_LINES, staysOnFacts, tidy, type CoachView } from '@shared/coach'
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
    expect(ideasOf(START, 'Nf3')).toEqual(['brings a knight into the game'])
    expect(ideasOf('4k3/8/8/3q4/8/8/2N5/4K3 w - - 0 1', 'Nb4')).toEqual(['attacks the queen on d5'])
    expect(ideasOf('6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', 'Rd8#')).toEqual(['is checkmate'])
  })

  it('explains a blunder without a model', () => {
    const v = view(['e2e4', 'e7e5', 'd1h5', 'b8c6', 'h5e5'])
    const m = momentOf(v, { cp: 20, best: 'f1c4' }, { cp: -800, best: 'c6e5' })
    const text = plainRest(m, v)
    expect(STOCK_LINES).toContain(leadOf(m, v))
    expect(commentPrompt(m, v, { cp: -800, best: null })[0].content).toContain(leadOf(m, v))
    expect(text).toContain('It allows Nxe5, taking the queen on e5.')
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
    expect(staysOnFacts('Your pawn on e4 takes space.', m)).toBe(true)
    expect(staysOnFacts('Next, play Nf3 and castle.', m)).toBe(false)
    expect(commentPrompt(m, v, { cp: 30, best: null })[1].content).toContain('the position is about equal')
    expect(questionPrompt({ ...v, question: 'Why?', earlier: [] }, { cp: 30, best: 'e7e5' })[1].content).toContain('Question: Why?')
    expect(standing({ cp: 0, mate: -2, best: null })).toBe('Black can force checkmate')
    expect(['That', "That's good. It wins", 'It wins'].map((t) => afterLead(t, "That's good."))).toEqual(['', 'It wins', 'It wins'])
    expect(tidy('<think>hm</think> **Good** move, *really*.')).toBe('Good move, really.')
  })

  it('never rates games with the coach', () => {
    const g = { result: '1-0', playerColor: 'w' as const, botRating: 1500, createdAt: '2026-01-01', assisted: false, moves: ['e2e4', 'e7e5'] }
    expect(ratingHistory([{ ...g, botId: 'coach' }])).toHaveLength(1)
    expect(ratingHistory([{ ...g, botId: 'pip' }])).toHaveLength(2)
  })
})
