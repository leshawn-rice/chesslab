import { readFileSync } from 'node:fs'
import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import { loadPractice } from '../src/main/content'
import { spotCard, spotOf } from '../src/shared/practice'

const { openings } = loadPractice('content')
describe('plans and traps', () => {
  it('cover every opening and nothing else', () => {
    const ids = parse(readFileSync('content/practice/opening-ideas.yaml', 'utf8')).map((o: { id: string }) => o.id)
    expect([...ids].sort()).toEqual(openings.map((o) => o.id).sort())
  })
  it.each(openings.map((o) => [o.id, o] as const))('%s: the moves are legal and it is the learner who finds them', (_, o) => {
    const cards = o.ideas!.spots.map((s) => spotCard(o, s))
    expect(new Set(cards).size).toBe(cards.length)
    for (const s of o.ideas!.spots) {
      const { setup, moves } = spotOf(s)
      expect(setup.length % 2 === 0, s.name).toBe(o.side === 'white')
      expect(moves.length % 2, s.name).toBe(1)
      expect(s.kind === 'danger', s.name).toBe(!!s.wrong)
      if (s.wrong) expect(new Chess(setup.at(-1)!.after).move(s.wrong).san).toBe(s.wrong)
    }
  })
})
