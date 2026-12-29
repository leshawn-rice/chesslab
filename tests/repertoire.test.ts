import { describe, expect, it } from 'vitest'
import { loadPractice } from '../src/main/content'
import { Store } from '../src/main/store'
import { asMain, dropped, isMine, joined, movesFrom, movesOfPgn, refOf, repertoireProblem, START_KEY, treeOfMoves, unanswered, type RepMove } from '@shared/repertoire'
import { treeToPgn } from '@shared/tree'

const sans = (ms: RepMove[]) => ms.map((m) => m.san)

describe('repertoire', () => {
  const qgd = movesOfPgn('1. d4 d5 (1... Nf6 2. c4 e6 3. Nc3 d5) 2. c4 {Gains space.} e6 3. Nc3 Nf6 4. Bg5', 'white')

  it('reads branches and notes, and answers a position once however it is reached', () => {
    expect(movesFrom(qgd).get(START_KEY)!.map((m) => m.san)).toEqual(['d4'])
    expect(qgd.filter((m) => m.san === 'Bg5')).toHaveLength(1)
    expect(qgd.find((m) => m.note)?.san).toBe('c4')
    const t = treeOfMoves(qgd, 'white')
    // 1...Nf6 2.c4 e6 3.Nc3 d5 joins the main line.
    expect([...t.joins.keys()].map((id) => t.tree.nodes[id].san)).toEqual(['d5'])
    expect(unanswered(t)).toEqual([])
    expect(repertoireProblem(qgd, qgd)).toBeNull()
  })
  it('comes back the same through PGN', () => {
    const again = movesOfPgn(treeToPgn(treeOfMoves(qgd, 'white').tree), 'white')
    expect(again.map(refOf).sort()).toEqual(qgd.map(refOf).sort())
    expect(again.find((m) => m.note)?.note).toBe('Gains space.')
  })
  it('adds only what is new, and keeps the main move', () => {
    const { put, fresh } = joined(qgd, movesOfPgn('1. e4 e5 {Open game.} 2. Nf3', 'white'))
    expect([fresh, put.length]).toEqual([3, 3])
    const all = [...qgd, ...put]
    expect(sans(movesFrom(all).get(START_KEY)!)).toEqual(['d4', 'e4'])
    expect(joined(all, qgd).put).toEqual([])
    const e4 = put.find((m) => m.san === 'e4')!
    expect(asMain(all, e4).map((m) => [m.san, m.ord])).toEqual([['e4', 0], ['d4', 1]])
  })
  it('deletes what only the deleted move leads to', () => {
    const d5 = qgd.find((m) => m.san === 'd5' && m.key === qgd[0].to)!
    const gone = dropped(qgd, d5)
    // The other order of moves still reaches 4.Bg5... but not 3.Nc3 from the first line.
    expect(sans(gone).sort()).toEqual(['Nc3', 'Nf6', 'c4', 'd5', 'e6'])
    expect(sans(qgd.filter((m) => !gone.includes(m)))).toContain('Bg5')
  })
  it('finds positions without an answer', () => {
    const t = treeOfMoves(movesOfPgn('1. e4 e5 (1... c5) (1... e6 2. d4) 2. Nf3', 'white'), 'white')
    expect(unanswered(t).map((id) => t.tree.nodes[id].san)).toEqual(['c5'])
  })
  it('refuses moves that are illegal or not reachable from the start', () => {
    expect(repertoireProblem([{ ...qgd[0], uci: 'd2d5' }], qgd)).toMatch(/not legal/)
    expect(repertoireProblem([], qgd.slice(1))).toMatch(/no line leads/)
    expect(() => movesOfPgn('[FEN "4k3/8/8/8/8/8/8/4K2R w K - 0 1"]\n\n1. O-O', 'white')).toThrow(/starting position/)
  })
  it('takes every built-in opening, each with an answer to its lines', () => {
    for (const o of loadPractice('content').openings) {
      const all = joined([], o.lines.flatMap((l) => movesOfPgn(l.pgn, o.side))).put
      expect(repertoireProblem(all, all), o.id).toBeNull()
      expect(unanswered(treeOfMoves(all, o.side)), o.id).toEqual([])
      expect(all.some(isMine)).toBe(true)
    }
  })
  it('is saved, changed and backed up', () => {
    const store = new Store(':memory:')
    store.changeRepertoire({ put: qgd, drop: [] })
    store.changeRepertoire({ put: [{ ...qgd[0], hard: true }], drop: [] })
    expect(store.repertoire()).toHaveLength(qgd.length)
    expect(store.repertoire().find((m) => m.san === 'd4')?.hard).toBe(true)
    expect(() => store.changeRepertoire({ put: [], drop: [qgd[0]] })).toThrow(/no line leads/)
    const other = new Store(':memory:')
    other.load(store.dump())
    expect(other.repertoire()).toEqual(store.repertoire())
    // A backup from before repertoires brings its saved lines along.
    const old = { ...store.dump(), repertoire: undefined, lines: [{ id: 'a', opening: 'X', side: 'black' as const, name: 'Y', pgn: 'e4 c5' }] }
    other.load(old)
    expect(sans(other.repertoire())).toEqual(['e4', 'c5'])
  })
})
