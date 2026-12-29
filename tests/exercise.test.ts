import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { doubt, MOST_HINTS, ownPosition, readExercise, withExercise, type Exercise } from '@shared/exercise'
import { chapterFromPgn, chapterToPgn, headersOf } from '@shared/notebook'
import { setUp } from '@shared/practice'
import { annotate, newTree, readTree, treeFrom, treeOf, treeToPgn } from '@shared/tree'
import { readBackup, writeBackup } from '../src/main/backup'
import { Store } from '../src/main/store'

const FEN = '8/8/8/4k3/8/8/4P3/4K3 w - - 0 1'
const E: Exercise = { goal: 'win', side: 'white', task: 'Win with the "extra" pawn]', hints: ['King first', 'Take the opposition'] }
const PGN = treeToPgn(annotate(treeOf(FEN, ['e1f2', 'e5e4']), 1, { note: 'The king leads.' }), withExercise({ Event: 'Mine' }, E))
const chapter = { id: 'c1', title: 'Extra pawn', pgn: PGN, notebook: 'Endgames', notebookId: 'n1' }

describe('an exercise in a chapter', () => {
  it('comes back from the headers as it was saved', () => {
    expect(readExercise(headersOf(PGN))).toEqual({ ...E, task: "Win with the 'extra' pawn]" })
    expect(withExercise(headersOf(PGN), null)).toEqual(withExercise(headersOf(treeToPgn(newTree(FEN), { Event: 'Mine' })), null))
    expect(withExercise(headersOf(PGN), { ...E, task: ' ', hints: ['', 'One'] })).not.toHaveProperty('ExerciseHintB')
    expect(readExercise(withExercise({}, { ...E, hints: Array(9).fill('More') }))!.hints).toHaveLength(MOST_HINTS)
  })
  it('is none when the headers make no sense, or are missing', () => {
    expect(readExercise({ ExerciseGoal: 'stalemate' })).toBeNull()
    expect(readExercise(headersOf('[Event "x"]\n\n1. e4 *'))).toBeNull()
  })
  it('is a position to play out', () => {
    const p = ownPosition(chapter)!
    expect(p).toMatchObject({ id: 'mine:c1', kind: 'endgame', side: 'white', goal: 'win', plan: E.hints, notebook: 'Endgames' })
    expect(setUp(p)).toMatchObject({ fen: FEN, moves: [] })
    expect(setUp(ownPosition({ ...chapter, pgn: treeToPgn(newTree(new Chess().fen()), withExercise({}, { ...E, task: '' })) })!).fen).toBe(new Chess().fen())
    expect(ownPosition({ ...chapter, pgn: treeToPgn(newTree(FEN)) })).toBeNull()
  })
  it('does not get in the way of other programs, and survives leaving and coming back', () => {
    const out = chapterToPgn('Endgames', { title: 'Extra pawn', pgn: PGN, flipped: false })
    // Every header is a plain name and one quoted value, and stands before the moves.
    expect(out.split('\n\n')[0].split('\n').every((l) => /^\[[A-Za-z]+ "[^"\\]*"\]$/.test(l))).toBe(true)
    const other = new Chess()
    other.loadPgn(out)
    expect(other.history()).toEqual(['Kf2', 'Ke4'])
    expect(ownPosition({ ...chapter, pgn: chapterFromPgn(out, 'x').pgn })).toEqual(ownPosition(chapter))
  })
  it('can start from a later position, with what follows it', () => {
    let t = treeOf(new Chess().fen(), ['e2e4', 'e7e5', 'g1f3'])
    t = annotate(annotate(t, 1, { note: 'Center.', nags: [1] }), 2, { note: 'Reply.' })
    const later = treeFrom(t, 1)
    expect(later.nodes[0]).toMatchObject({ fen: t.nodes[1].fen, note: 'Center.', san: '' })
    const back = readTree(treeToPgn(later))
    expect(Object.values(back.nodes).map((n) => n.san)).toEqual(['', 'e5', 'Nf3'])
    expect(back.nodes[1].note).toBe('Reply.')
  })
  it('says when a goal does not fit', () => {
    expect(doubt('win', { wdl: 2 })).toBeNull()
    expect(doubt('win', { wdl: 0 })).toMatch(/a draw/)
    expect(doubt('win', { wdl: 1 })).toMatch(/a draw/)
    expect(doubt('win', { cp: 20 })).toMatch(/no winning advantage/)
    expect(doubt('draw', { wdl: -2 })).toMatch(/lost/)
    expect(doubt('draw', { cp: 400 })).toMatch(/aim to win/)
    expect(doubt('draw', { cp: 0 })).toBeNull()
    expect(doubt('play', { wdl: -2 })).toBeNull()
  })
  it('is found among the chapters, and is part of a backup', () => {
    const s = new Store(':memory:')
    s.changeNotebooks({ do: 'create', id: 'n1', name: 'Endgames' })
    s.addChapters('n1', [{ id: 'c1', title: 'Extra pawn', pgn: PGN, flipped: false }, { id: 'c2', title: 'A game', pgn: treeToPgn(newTree(FEN)), flipped: false }])
    expect(s.exercises()).toEqual([ownPosition(chapter)])
    const t = new Store(':memory:')
    t.load(readBackup(writeBackup(s.dump(), new Date()), () => true).data)
    expect(t.exercises()).toEqual(s.exercises())
  })
})
