import { describe, expect, it } from 'vitest'
import { isCut, lineAfter, lineNames, linesOf, moverOf, names, nextLine, notesTold } from '@shared/chapter-line'
import { asPlayed, ownPosition, readExercise } from '@shared/exercise'
import { chapterToPgn, headersOf } from '@shared/notebook'
import { readTree, type Tree } from '@shared/tree'

const tree = readTree('{Intro} 1. e4 Nf6 (1... e5 2. Nf3 (2. Bc4 Nf6)) 2. Nc3 {Not e5.} d5 (2... d6 3. d4) *')
const lines = linesOf(tree, 'w')
const sans = (t: Tree, all: number[][]) => all.map((l) => l.map((id) => t.nodes[id].san).join(' '))
const none = new Set<number>()

describe('the lines of a chapter', () => {
  it('are read with the main line first', () => {
    expect(sans(tree, lines)).toEqual(['e4 Nf6 Nc3 d5', 'e4 Nf6 Nc3 d6 d4', 'e4 e5 Nf3', 'e4 e5 Bc4 Nf6'])
    expect(moverOf(tree, lines[0][1])).toBe('b')
    expect(linesOf(readTree('*'), 'w')).toEqual([])
  })
  it('leave out bad moves of the person, and keep those of the coach', () => {
    const t = readTree('1. e4 e5 (1... f6? 2. d4) 2. Nf3 (2. Ke2?? {Bad, the king is in the way.} Nc6) (2. Qh5?! Nc6) (2. f4!? exf4) 2... Nc6 *')
    expect(sans(t, linesOf(t, 'w'))).toEqual(['e4 e5 Nf3 Nc6', 'e4 e5 f4 exf4', 'e4 f6 d4'])
    expect(sans(t, linesOf(t, 'b'))).toEqual(['e4 e5 Nf3 Nc6', 'e4 e5 Ke2 Nc6', 'e4 e5 Qh5 Nc6', 'e4 e5 f4 exf4'])
    expect(lineAfter(t, linesOf(t, 'w'), 0, 2, 'e1e2', none)).toBeNull()
    // With nothing better in the chapter, the line ends before the mistake.
    const u = readTree('1. e4 e5 2. Ke2?? Nc6 *')
    expect(sans(u, linesOf(u, 'w'))).toEqual(['e4 e5'])
    expect(isCut(u, linesOf(u, 'w')[0])).toBe(true)
    expect(isCut(t, linesOf(t, 'w')[0])).toBe(false)
  })
  it('go on through a doubtful move when the chapter has nothing better', () => {
    const t = readTree('1. e4 e5 2. Nf3 Nc6 3. h3?! {Slow.} Nf6 4. Nc3 d5 *')
    expect(sans(t, linesOf(t, 'w'))).toEqual(['e4 e5 Nf3 Nc6 h3 Nf6 Nc3 d5'])
    const u = readTree('1. e4 e5 2. Qh5?! (2. Ke2?? Nc6) 2... Nc6 *')
    expect(sans(u, linesOf(u, 'w'))).toEqual(['e4 e5 Qh5 Nc6'])
  })
  it('need a move of the person', () => {
    expect(linesOf(readTree('1. e4 *'), 'b')).toEqual([])
    const t = readTree('1. e4 (1. d4 d5) *')
    expect(sans(t, linesOf(t, 'b'))).toEqual(['d4 d5'])
  })
  it('have names that do not give a move away', () => {
    expect(lineNames(tree, lines, 'w', none)).toEqual(['Main line', 'With 2... d6', 'With 1... e5', 'Variation 4'])
    expect(lineNames(tree, lines, 'w', new Set([3]))[3]).toBe('With 2. Bc4')
    expect(lineNames(tree, linesOf(tree, 'b'), 'b', none)).toEqual(['Main line', 'Variation 2', 'Variation 3', 'With 2. Bc4'])
  })
  it('go on with any move of the chapter, and with no other', () => {
    expect(lineAfter(tree, lines, 1, 2, 'b1c3', none)).toBe(1)
    expect(lineAfter(tree, lines, 0, 2, 'e4e5', none)).toBeNull()
    expect(lineAfter(tree, lines, 2, 2, 'f1c4', none)).toBe(3)
    expect(lineAfter(tree, lines, 0, 1, 'e7e5', new Set([2]))).toBe(3)
    expect(lineAfter(tree, lines, 0, 1, 'e7e5', new Set([2, 3]))).toBe(2)
  })
  it('come up one after the other until all are finished', () => {
    expect(nextLine(4, 0, new Set([0]))).toBe(1)
    expect(nextLine(4, 3, new Set([0, 3]))).toBe(1)
    expect(nextLine(4, 1, new Set([0, 1, 2, 3]))).toBeNull()
    expect(nextLine(1, 0, none)).toBeNull()
  })
})

describe('notes that give a move away', () => {
  it.each([
    ['Now Nf3 attacks the pawn', 'Nf3', 'g1f3', true], ['Now the knight goes to f3', 'Nf3', 'g1f3', true], ['Play g1-f3', 'Nf3', 'g1f3', true], ['Watch f3', 'Nf3', 'g1f3', false], ['My e4 repertoire', 'e4', 'e2e4', false], ['Start with e4', 'e4', 'e2e4', true], ['Not Nf6', 'Nf3', 'g1f3', false],
    ['provoke e4-e5', 'e5', 'e4e5', true], ['provoke e4-e5', 'Nc3', 'b1c3', false], ['So we take on d5', 'exd5', 'e4d5', true], ['exd5!', 'exd5', 'e4d5', true], ['Rxe8 mates', 'Rxe8#', 'e1e8', true],
    ['Castle now', 'O-O', 'e1g1', true], ['0-0 is next', 'O-O', 'e1g1', true], ['O-O-O is next', 'O-O', 'e1g1', false], ['Castle queenside', 'O-O-O', 'e1c1', true],
    ['Ng1-f3', 'Nf3', 'g1f3', true], ['♘f3 is next', 'Nf3', 'g1f3', true], ['♞xc3', 'Nxc3', 'd5c3', true], ['e4xd5', 'exd5', 'e4d5', true], ['ed5', 'exd5', 'e4d5', true], ['cxd5', 'exd5', 'e4d5', false],
    ['castle on the queenside', 'O-O-O', 'e1c1', true], ['Castle now', 'O-O-O', 'e1c1', true], ['castle on the queenside', 'O-O', 'e1g1', false], ['castles kingside', 'O-O-O', 'e1c1', false],
    ['Bc3', 'bxc3', 'b2c3', false], ['bxc3', 'bxc3', 'b2c3', true], ['bxc3', 'Bxc3', 'e1c3', false], ['Bxc3', 'Bxc3', 'e1c3', true]
  ] as const)('%s: %s', (text, san, uci, told) => expect(names(text, { san, uci })).toBe(told))

  it('wait until the move is played or asked for', () => {
    const t = readTree('{We start with e4 and follow with Nf3.} 1. e4 {A plain note.} e5 {The right move is} 2. Nf3 {Good.} Nc6 {Then Bb5.} 3. Bb5 *'), all = linesOf(t, 'w')
    const said = (played: number, asked: number[] = []) => notesTold(t, all, 0, played, 'w', asked).map((id) => t.nodes[id].note)
    expect(said(0)).toEqual([])
    expect(said(0, [0])).toHaveLength(1)
    // The note at the start names the second move too.
    expect(said(2)).toEqual(['A plain note.', 'The right move is'])
    expect(said(3)).toEqual(['We start with e4 and follow with Nf3.', 'A plain note.', 'The right move is', 'Good.'])
    expect(said(4)).not.toContain('Then Bb5.')
    expect(said(4, [4])).toContain('Then Bb5.')
    expect(said(5)).toHaveLength(5)
  })
})

describe('an exercise in a chapter with moves', () => {
  const pgn = (goal: string, moves: string) => `[Event "?"]\n[ExerciseGoal "${goal}"]\n\n${moves}\n`
  const own = (text: string) => ownPosition({ id: 'c', title: 'T', notebook: 'N', notebookId: 'n', pgn: text })!
  it('follows them unless it has a goal of its own', () => {
    expect(own(pgn('play', '{Start} 1. e4 e5 *'))).toMatchObject({ follows: true, played: false, brief: 'Play the moves of this line.' })
    expect(own(pgn('win', '1. e4 e5 *')).follows).toBe(false)
    expect(own(pgn('play', '{Think of 1. e4 here} *'))).toMatchObject({ follows: false, brief: 'Play this position out.' })
  })
  it('remembers that it was played, and does not tell others', () => {
    const before = pgn('play', '1. e4 $1 {A note} e5 *'), after = asPlayed(before)
    expect(own(after).played).toBe(true)
    expect(after.replace('[ExercisePlayed "yes"]\n', '')).toBe(before)
    expect(readExercise(headersOf(chapterToPgn('N', { title: 'T', pgn: after, flipped: false })))).not.toHaveProperty('played')
  })
})
