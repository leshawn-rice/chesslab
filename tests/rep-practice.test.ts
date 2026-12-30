import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { pickUsual, usualMoves, usualMovesAt } from '../src/shared/book'
import { cardId } from '../src/shared/practice'
import { planRun, practiceState, troubles } from '../src/shared/rep-practice'
import { isMine, movesOfPgn } from '../src/shared/repertoire'

const rep = movesOfPgn('1. e4 e5 (1... c5 2. Nf3 d6 (2... Nc6 3. Bb5) 3. d4) 2. Nf3 Nc6 3. Bc4 Bc5', 'white')
const none = { due: new Set<string>(), seen: new Set<string>() }
const card = (after: string) => cardId.repertoire('white', rep.find((m) => m.san === after)!.key)

describe('practicing a repertoire', () => {
  it('heads for the position that is due and ends with an own move', () => {
    const seen = new Set(rep.filter(isMine).map((m) => cardId.repertoire('white', m.key)))
    for (let i = 0; i < 20; i++) {
      const run = planRun(rep, 'white', { due: new Set([card('Bb5')]), seen }, { deviate: false })!
      expect(run.line.map((m) => m.san)).toEqual(['e4', 'c5', 'Nf3', 'Nc6', 'Bb5'])
      expect(run.leaveAt).toBeNull()
    }
    expect(practiceState(rep, 'white', { due: new Set([card('Bb5')]), seen })).toEqual({ positions: 6, due: 1, fresh: 0 })
  })
  it('leaves the line only on an opponent move after the first', () => {
    for (let i = 0; i < 30; i++) {
      const { line, leaveAt } = planRun(rep, 'white', none, { deviate: true })!
      expect(isMine(line.at(-1)!)).toBe(true)
      if (leaveAt !== null) { expect(isMine(line[leaveAt])).toBe(false); expect(leaveAt).toBeGreaterThan(1) }
    }
  })
  it('plans nothing without moves, and handles a repertoire with repeated positions', () => {
    expect(planRun(rep, 'black', none, { deviate: true })).toBeNull()
    const circle = movesOfPgn('1. Nf3 Nf6 2. Ng1 Ng8 3. e4', 'white')
    expect(planRun(circle, 'white', none, { deviate: false })!.line.length).toBeLessThan(6)
  })
  it('names what is missed most and forgets deleted positions', () => {
    const c5 = rep.find((m) => m.san === 'Bb5')!.key
    const list = troubles(rep, 'white', [
      { ref: card('Bb5'), asked: 2, missed: 2 }, { ref: card('Bc4'), asked: 5, missed: 1 }, { ref: card('d4'), asked: 3, missed: 0 },
      { ref: cardId.surprise('white', rep.find((m) => m.san === 'd6')!.key, 'e7e6'), asked: 1, missed: 1 }, { ref: 'opening:rep:white:gone', asked: 4, missed: 4 }
    ])
    expect(list.map((t) => t.line)).toEqual(['After 1. e4 c5 2. Nf3 Nc6', 'After 1. e4 c5 2. Nf3 e6', 'After 1. e4 e5 2. Nf3 Nc6'])
    expect(c5).toBeTruthy()
  })
})

describe('the opening book', () => {
  it('holds only legal moves and knows positions by either way in', () => {
    const walk = (moves: string[]) => {
      const g = new Chess()
      moves.forEach((m) => g.move(m))
      const list = usualMoves(moves, 1600)
      const legal = g.moves({ verbose: true }).map((m) => m.lan)
      for (const m of list) expect(legal).toContain(m.uci)
      expect(usualMovesAt(g.fen(), 1600)).toEqual(list)
      if (moves.length < 5) list.slice(0, 4).forEach((m) => walk([...moves, m.uci]))
    }
    walk([])
  })
  it('differs by rating and leaves strange games alone', () => {
    const c5 = (r: number) => usualMoves(['e2e4'], r).find((m) => m.uci === 'c7c5')!.share
    expect(c5(2000)).toBeGreaterThan(c5(1000))
    expect(usualMoves(['a2a4', 'h7h5', 'a1a3', 'h8h6', 'a3h3'], 1500)).toEqual([])
    expect(pickUsual([])).toBeNull()
    expect(pickUsual([{ uci: 'a', share: 90 }, { uci: 'b', share: 10 }], () => 0.95)).toBe('b')
  })
})

describe('the opening book after the same pieces came back', () => {
  const after = (line: string) => { const g = new Chess(); for (const m of line.split(' ')) g.move(m); return { fen: g.fen(), moves: g.history({ verbose: true }).map((m) => m.lan), legal: g.moves({ verbose: true }).map((m) => m.lan) } }
  it('does not castle once the king or the rook has moved', () => {
    const usual = after('e4 e5 Nf3 Nc6 Bc4 Bc5')
    expect(usualMoves(usual.moves, 1500).map((m) => m.uci)).toContain('e1g1')
    for (const walk of ['Ke2 Ke7 Ke1 Ke8', 'Rg1 Rb8 Rh1 Ra8']) {
      const { fen, moves, legal } = after(`e4 e5 Nf3 Nc6 Bc4 Bc5 ${walk}`)
      for (const list of [usualMoves(moves, 1500), usualMovesAt(fen, 1500)]) {
        expect(list.length).toBeGreaterThan(2)
        for (const m of list) expect(legal, walk).toContain(m.uci)
      }
    }
  })
})
