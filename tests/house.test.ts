import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { BUILT_IN_BOTS, HOUSE_BOTS, PORTRAITS } from '@shared/bots'
import { chooseMove, positionKey } from '@shared/engine'
import { houseMove } from '@shared/house'
import { bookMove } from '@shared/openings'

/** The same numbers every time. */
const numbers = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const GAMES = ['', 'e4', 'e4 e5 Nf3', 'd4 Nf6 c4 e6', 'a4 h5 Ra3 Rh6', 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O Re1 a6 a4 Ba7', 'Nf3 Nf6 Ng1 Ng8 Nf3 Nf6 Ng1', 'e4 d5 exd5 Qxd5 Nc3 Qa5 d4 c6 Nf3 Bg4 Be2 e6 O-O Nf6'].map((line) => {
  const g = new Chess()
  return line.split(' ').filter(Boolean).map((san) => g.move(san).lan)
})

describe('the characters', () => {
  it('are sorted by strength, and each has a portrait of its own', () => {
    expect(HOUSE_BOTS.map((b) => b.rating)).toEqual([...HOUSE_BOTS.map((b) => b.rating)].sort((a, b) => a - b))
    expect(HOUSE_BOTS).toHaveLength(BUILT_IN_BOTS.filter((b) => b.kind === 'house').length)
    const all = HOUSE_BOTS.map((b) => PORTRAITS[b.id])
    expect(all.every(Boolean)).toBe(true)
    expect(new Set(all.map((p) => p.piece + p.hue)).size).toBe(all.length)
  })

  it('play from their openings, and then what the search finds', () => {
    let book = 0
    for (const bot of HOUSE_BOTS) for (const [i, moves] of GAMES.entries()) {
      const random = numbers(i), game = new Chess(), seen: string[] = []
      for (const m of moves) { seen.push(positionKey(game.fen())); game.move(m) }
      const known = bot.rating >= 300 ? bookMove(moves, bot.openings, random, bot.rating) : null
      if (known) book++
      expect(houseMove(bot, moves, numbers(i)), `${bot.name}, game ${i}`).toBe(known ?? chooseMove(game.fen(), bot.level, random, seen))
    }
    expect(book).toBeGreaterThan(20)
  }, 120000)

  it('leave the openings aside when a game starts from another position', () => {
    const fen = '4k3/8/8/8/8/8/4P3/4K2R w K - 0 1', pip = HOUSE_BOTS[0]
    const g = new Chess(fen)
    expect(g.moves({ verbose: true }).map((m) => m.lan)).toContain(houseMove(HOUSE_BOTS[8], [], numbers(1), fen))
    expect(() => houseMove(pip, [], numbers(1), '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')).toThrow('Pip has no legal move.')
  })
})
