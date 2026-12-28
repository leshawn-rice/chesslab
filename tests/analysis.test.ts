import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import type { GameRecord } from '@shared/api'
import { takesDraw } from '@shared/draw'
import { findGames, NO_FILTER, searchable } from '@shared/find-games'
import { EMPTY_FEN, phaseOf, piecesOf, placementOf, problemWith, readPasted, START_FEN, tidyFen } from '@shared/position'
import { lineProblem, ownCourses, readLine, writeLine } from '@shared/practice'
import { addMove, allLines, inMainLine, lineThrough, movesTo, promote, readTree, removeMove, treeOf, treeToPgn } from '@shared/tree'

describe('analysis tree', () => {
  const base = treeOf(START_FEN, ['e2e4', 'e7e5', 'g1f3', 'b8c6'])
  it('reuses a known move and keeps a new one as a variation', () => {
    expect(addMove(base, 0, 'e2e4')).toEqual({ tree: base, id: 1 })
    const a = addMove(base, 1, 'c7c5')
    const b = addMove(a.tree, a.id, 'g1f3')
    expect(movesTo(b.tree, b.id)).toEqual(['e2e4', 'c7c5', 'g1f3'])
    expect(inMainLine(b.tree, b.id)).toBe(false)
    expect(lineThrough(b.tree, 1)).toEqual([0, 1, 2, 3, 4])
    expect(lineThrough(b.tree, a.id)).toEqual([0, 1, a.id, b.id])
    expect(treeToPgn(b.tree)).toContain('1. e4 e5 (1... c5 2. Nf3) 2. Nf3 Nc6 *')
    expect(base.nodes[1].children).toEqual([2])

    const main = promote(b.tree, b.id)
    expect(inMainLine(main, b.id)).toBe(true)
    expect(treeToPgn(main)).toContain('1. e4 c5 (1... e5 2. Nf3 Nc6) 2. Nf3 *')
    const cut = removeMove(main, a.id)
    expect(Object.keys(cut.nodes)).toHaveLength(5)
    expect(treeToPgn(cut)).toContain('1. e4 e5 2. Nf3 Nc6 *')
  })
  it('numbers a line that starts with Black, and writes a PGN others can read', () => {
    const fen = '4k3/8/8/8/8/8/4P3/4K3 b - - 3 40'
    const t = treeOf(fen, ['e8d7', 'e2e4', 'd7d6'])
    const pgn = treeToPgn(addMove(t, 1, 'e2e3').tree, { White: 'A "B"' })
    expect(pgn).toContain('40... Kd7 41. e4 (41. e3) 41... Kd6 *')
    const g = new Chess()
    g.loadPgn(pgn)
    expect(g.history()).toEqual(['Kd7', 'e4', 'Kd6'])
  })
})

describe('positions', () => {
  it('turns a position into pieces and back', () => {
    for (const fen of [START_FEN, EMPTY_FEN, 'r3k2r/8/8/3pP3/8/8/8/R3K2R w KQkq d6 0 1']) expect(placementOf(piecesOf(fen))).toBe(fen.split(' ')[0])
  })
  it('fills in a short FEN and drops castling that cannot happen', () => {
    expect(tidyFen('4k2r/8/8/8/8/8/8/R3K3')).toBe('4k2r/8/8/8/8/8/8/R3K3 w - - 0 1')
    expect(tidyFen('4k2r/8/8/8/8/8/8/R3K3 b KQkq - 4 9')).toBe('4k2r/8/8/8/8/8/8/R3K3 b Qk - 4 9')
  })
  it('explains what is wrong', () => {
    expect(problemWith(START_FEN)).toBeNull()
    expect(problemWith(EMPTY_FEN)).toBe('White needs a king.')
    expect(problemWith('4k3/8/8/8/8/8/8/K3K3 w - - 0 1')).toBe('White has more than one king.')
    expect(problemWith('P3k3/8/8/8/8/8/8/4K3 w - - 0 1')).toContain('Pawns')
    expect(problemWith('4k3/8/8/8/8/8/8/4RK2 w - - 0 1')).toBe("Black is in check, so it has to be Black's turn.")
    expect(problemWith('4k3/8/8/8/8/8/8/4RK2 b - - 0 1')).toBeNull()
    expect(problemWith('4k3/8/8/8/8/8/8/4RK2 b - - x 1')).toBe('That is not a complete position.')
  })
  it('reads pasted text', () => {
    expect(readPasted(` ${START_FEN}\n`)).toEqual({ kind: 'position', fen: START_FEN })
    expect(readPasted('1. e4 e5 2. Nf3')).toMatchObject({ kind: 'games', skipped: 0 })
    const two = '[White "A"]\n\n1. e4 e5 *\n\n[White "B"]\n\n1. e4 e4 *\n\n[White "C"]\n\n1. d4 *\n'
    expect(readPasted(two)).toMatchObject({ kind: 'games', skipped: 1, pgns: { length: 2 } })
    expect(() => readPasted('hello')).toThrow('could not read')
    expect(() => readPasted('9/8/8/8/8/8/8/8 w - - 0 1')).toThrow()
    expect(() => readPasted('44k/8/8/8/8/8/8/8 w - - 0 1')).toThrow('eight squares')
    expect(() => readPasted('  ')).toThrow('Paste')
  })
  it('names the phase of a position', () => {
    expect([phaseOf(START_FEN, 4), phaseOf(START_FEN, 30), phaseOf('4k3/8/8/8/8/8/8/4RK2 b - - 0 1')]).toEqual(['opening', 'middlegame', 'endgame'])
  })
})

describe('draw offers', () => {
  it('are taken by a losing bot, or late in an equal game', () => {
    expect(takesDraw({ cp: 0 }, 'b', 12)).toBe(false)
    expect(takesDraw({ cp: 300 }, 'b', 2)).toBe(false)
    expect(takesDraw({ cp: 0 }, 'b', 45)).toBe(true)
    expect(takesDraw({ cp: -60 }, 'b', 45)).toBe(false)
    expect(takesDraw({ cp: 150 }, 'b', 12)).toBe(true)
    expect(takesDraw({ cp: 150 }, 'w', 12)).toBe(false)
    expect(takesDraw({ cp: 0, mate: 3 }, 'b', 12)).toBe(true)
    expect(takesDraw({ cp: 0, mate: 3 }, 'w', 60)).toBe(false)
  })
})

describe('finding games', () => {
  const g = (id: string, p: Partial<GameRecord>) => ({ id, startFen: START_FEN, createdAt: `2026-12-0${id}T12:00:00Z`, botId: 'pip', botName: 'Pip', botRating: 250, playerColor: 'w', moves: [], result: '1-0', ending: 'Checkmate', ...p }) as GameRecord
  const games = [g('4', { botId: 'imported', botName: 'Ann vs. Bo', botRating: null }), g('3', { result: '0-1', moves: ['e2e4', 'c7c5', 'g1f3'] }), g('2', { botId: 'coach', botName: 'Coach', botRating: 900, result: '1/2-1/2' }), g('1', { botId: 'otto', botName: 'Otto', botRating: 1450 })]
  const words = new Map(games.map((x) => [x.id, searchable(x)]))
  const ids = (q: object) => findGames(games, words, { ...NO_FILTER, ...q }).map((x) => x.id).join('')
  it('searches, filters and sorts', () => {
    expect(ids({})).toBe('4321')
    expect(ids({ text: 'sicil pip' })).toBe('3')
    expect(ids({ text: 'december 2,' })).toBe('2')
    expect(ids({ result: 'won' })).toBe('1')
    expect(ids({ result: 'lost' })).toBe('3')
    expect(ids({ kind: 'coach' })).toBe('2')
    expect(ids({ kind: 'imported' })).toBe('4')
    expect(ids({ sort: 'oldest' })).toBe('1234')
    expect(ids({ sort: 'longest' })).toBe('3421')
    expect(ids({ sort: 'strongest' })).toBe('1234')
  })
})

describe('variations in a PGN', () => {
  const names = (t: ReturnType<typeof readTree>) => allLines(t).map((l) => l.map((id) => t.nodes[id].san).join(' '))
  it('are read with comments, nesting and marks', () => {
    const t = readTree('[Event "x"]\n[White "(odd) 1. a4"]\n\n1. e4 {[%clk 0:03] Best by test} e5 $1 (1... c5!? 2. Nf3 (2. c3 d5) 2... d6 ; a note\n) 2. Nf3 Nc6 3.Bb5 a6 0-1')
    expect(names(t)).toEqual(['e4 e5 Nf3 Nc6 Bb5 a6', 'e4 c5 Nf3 d6', 'e4 c5 c3 d5'])
    expect(t.nodes[1].note).toBe('Best by test')
    // Writing it out and reading it again changes nothing.
    expect(names(readTree(treeToPgn(t)))).toEqual(names(t))
    expect(readTree(treeToPgn(t)).nodes[1].note).toBe('Best by test')
  })
  it('cuts a bad variation short but not a bad game', () => {
    expect(names(readTree('1. e4 e5 (1... c5 2. Ke8 d6 (2. a3) ) 2. d4'))).toEqual(['e4 e5 d4', 'e4 c5'])
    expect(() => readTree('1. e4 e5 2. Ke8')).toThrow()
    expect(names(readTree('[SetUp "1"]\n[FEN "4k3/8/8/8/8/8/4P3/4K3 b - - 0 7"]\n\n7... Kd7 (7... Kf7 8. e4) 8. e3 *'))).toEqual(['Kd7 e3', 'Kf7 e4'])
  })
})

describe('own opening lines', () => {
  it('end with a move of the person, keep notes and group by opening', () => {
    const moves = [{ san: 'e4', note: 'Go' }, { san: 'c5' }, { san: 'Nf3' }, { san: 'd6' }]
    expect(writeLine(moves, 'white')).toBe('e4 {Go} c5 Nf3')
    expect(writeLine(moves, 'black')).toBe('e4 {Go} c5 Nf3 d6')
    expect(writeLine(moves.slice(0, 1), 'black')).toBe('')
    expect(readLine('e4 {Go} c5 Nf3')[0].note).toBe('Go')
    expect(lineProblem({ side: 'white', pgn: 'e4 c5' })).toContain('your own move')
    expect(lineProblem({ side: 'white', pgn: 'e4 Ke4' })).toContain('not legal')
    expect(lineProblem({ side: 'white', pgn: '' })).not.toBeNull()
    expect(lineProblem({ side: 'black', pgn: 'e4 c5' })).toBeNull()
    const l = (id: string, opening: string, side: 'white' | 'black') => ({ id, opening, side, name: id, pgn: 'e4' })
    expect(ownCourses([l('a', 'Mine', 'white'), l('b', 'mine', 'white'), l('c', 'Mine', 'black')]).map((c) => c.lines.length)).toEqual([2, 1])
  })
})
