import { describe, expect, it } from 'vitest'
import { Chess } from 'chess.js'
import { readMove } from '@shared/typed'

const START = new Chess().fen()
const read = (fen: string, t: string) => readMove(fen, t)?.move.san ?? null

describe('typed moves', () => {
  it('reads notation, however it is written', () => {
    for (const t of ['Nf3', 'nf3', ' Nf3 ', 'g1f3', 'Ng1f3', 'Nf3!']) expect(read(START, t)).toBe('Nf3')
    expect(read(START, 'e4')).toBe('e4')
    expect(read(START, 'e2-e4')).toBe('e4')
    for (const t of ['', 'e5', 'Nd4', 'hello', 'N']) expect(read(START, t)).toBeNull()
  })
  it('tells the bishop from the b-pawn', () => {
    const fen = '4k3/8/8/8/8/2n5/1P1B4/4K3 w - - 0 1'
    expect(read(fen, 'Bxc3')).toBe('Bxc3')
    expect(read(fen, 'bxc3')).toBe('bxc3')
    expect(read(fen, 'bc3')).toBe('bxc3')
  })
  it('castles, and asks when two pieces fit', () => {
    const fen = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1'
    for (const t of ['O-O', '0-0', 'oo', 'e1g1']) expect(read(fen, t)).toBe('O-O')
    expect(read(fen, '0-0-0')).toBe('O-O-O')
    expect(read('4k3/8/8/8/8/8/4K3/R6R w - - 0 1', 'Rd1')).toBeNull()
    expect(read('4k3/8/8/8/8/8/4K3/R6R w - - 0 1', 'Rad1')).toBe('Rad1')
  })
  it('leaves the new piece open unless it is named', () => {
    const fen = '7k/P7/8/8/8/8/8/K7 w - - 0 1'
    expect(readMove(fen, 'a8')).toMatchObject({ pick: true, move: { from: 'a7', to: 'a8' } })
    expect(readMove(fen, 'a7a8')).toMatchObject({ pick: true })
    expect(read(fen, 'a8=N')).toBe('a8=N')
    expect(read(fen, 'a8q')).toBe('a8=Q+')
  })
  it('reads every legal move of a busy position', () => {
    const g = new Chess('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1')
    for (const m of g.moves({ verbose: true })) { expect(read(g.fen(), m.san)).toBe(m.san); expect(read(g.fen(), m.lan)).toBe(m.san) }
  })
})
