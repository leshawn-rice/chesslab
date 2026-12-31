import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { chapterFromPgn, chapterToPgn, draftOfPuzzle, draftOfReview, draftOfStep, headersOf, LINK } from '@shared/notebook'
import { reviewGame } from '@shared/review'
import { annotate, cleanNote, readTree, treeOf, treeToPgn, type Tree } from '@shared/tree'
import { cleared, readBackup, writeBackup } from '../src/main/backup'
import { loadCourses, loadPuzzles } from '../src/main/content'
import { Store } from '../src/main/store'

/** What a tree says, whatever its positions are numbered. */
const said = (t: Tree, id = 0): unknown => { const { san, note, nags, marks, fen, children } = t.nodes[id]; return { san, fen, note, nags, marks, children: children.map((c) => said(t, c)) } }
const RICH = `[Event "Study: Traps"]
[White "Anna"]
[Black "Ben"]
[Orientation "black"]

{ Before the game. [%csl Gd4,Re5] } 1. e4! { [%cal Ge2e4,Rd8h4] The center. } 1... e5 $6 $14 ( { This is sharper } 1... c5 { Sicilian } 2. Nf3 ( 2. c3 $5 d5 ) 2... d6 ) 2. Nf3?? { [%clk 0:03:00] } Nc6 1-0
`

describe('PGN with notes, signs and drawings', () => {
  it('is read, and comes back the same after writing it', () => {
    const t = readTree(RICH), [e4, e5, c5] = [t.nodes[1], t.nodes[t.nodes[1].children[0]], t.nodes[t.nodes[1].children[1]]]
    expect(t.nodes[0]).toMatchObject({ note: 'Before the game.', marks: ['Gd4', 'Re5'] })
    expect(e4).toMatchObject({ note: 'The center.', nags: [1], marks: ['Ge2e4', 'Rd8h4'] })
    expect(e5.nags).toEqual([6, 14])
    expect(c5.note).toBe('This is sharper Sicilian')
    expect(t.nodes[e5.children[0]]).toMatchObject({ san: 'Nf3', nags: [2 + 2] })
    expect(said(readTree(treeToPgn(t)))).toEqual(said(t))
    // And another reader follows the main line.
    const other = new Chess()
    other.loadPgn(treeToPgn(t))
    expect(other.history()).toEqual(['e4', 'e5', 'Nf3', 'Nc6'])
  })
  it('keeps a position without moves', () => {
    const fen = '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1'
    const t = annotate(treeOf(fen, []), 0, { note: 'White wins.', marks: ['Ge2e4'] })
    expect(said(readTree(treeToPgn(t)))).toEqual(said(t))
  })
  it('stays valid whatever is typed', () => {
    const t = annotate(treeOf(new Chess().fen(), ['e2e4', 'e7e5']), 1, { note: cleanNote('a } b { (1. d4) $3 ; [%cal Ga1a2]\n[White "x"]\n1-0') })
    expect(t.nodes[1].note).toBe('a b (1. d4) $3 ; [White "x"] 1-0')
    expect(said(readTree(treeToPgn(t)))).toEqual(said(t))
  })
  it('gives nothing back when notes and signs are removed', () => {
    const t = annotate(annotate(treeOf(new Chess().fen(), ['e2e4']), 1, { note: 'x', nags: [1], marks: ['Ge4'] }), 1, { note: '', nags: [], marks: [] })
    expect(Object.keys(t.nodes[1])).not.toEqual(expect.arrayContaining(['note']))
    expect(treeToPgn(t)).toContain('\n\n1. e4 *')
  })
})

describe('chapters', () => {
  it('are named after the game, and survive export and import', () => {
    const c = chapterFromPgn(RICH, 'Chapter 1')
    expect(c).toMatchObject({ title: 'Anna vs. Ben', flipped: true })
    expect(headersOf(c.pgn)).toMatchObject({ White: 'Anna', Result: '1-0' })
    const back = chapterFromPgn(chapterToPgn('Mine', { ...c, title: 'My favorite' }), 'x')
    expect(back).toEqual({ ...c, title: 'My favorite' })
    expect(chapterFromPgn('1. e4 *', 'Chapter 3').title).toBe('Chapter 3')
    for (const bad of ['hello', '1. Ke4', '[Variant "Atomic"]\n\n1. e4 *']) expect(() => chapterFromPgn(bad, 'x')).toThrow()
  })
  it('of a review mark the mistakes and show the better line', () => {
    const start = new Chess().fen(), moves = ['f2f3', 'e7e5', 'g2g4', 'd8h4']
    const evals = [{ cp: 20, best: 'e2e4', line: ['e2e4', 'e7e5'] }, { cp: -60, best: 'e7e5' }, { cp: -60, best: 'd2d4', line: ['d2d4', 'e5d4'] }, { cp: 0, mate: -1, best: 'd8h4' }, { cp: -10000, mate: 0, best: null }]
    const d = draftOfReview({ id: 'g1', startFen: start, moves }, reviewGame(start, moves, evals), evals, { title: 'T', flipped: false, headers: { White: 'You' } })
    const t = readTree(d.pgn)
    expect(t.nodes[3].children.length + t.nodes[t.nodes[t.nodes[0].children[0]].children[0]].children.length).toBeGreaterThan(1)
    expect(d.pgn).toMatch(/2\. g4 \$4 \{d4 was better\.\} \(2\. d4 exd4\) 2\.\.\. Qh4#/)
    expect(d.link).toMatch(LINK)
  })
  it('can be made of every puzzle kind and every lesson step with a board', () => {
    for (const p of loadPuzzles('content').filter((_, i) => i % 400 === 0)) expect(readTree(draftOfPuzzle(p, 'x').pgn).nodes[2].note, p.id).toBeTruthy()
    let made = 0
    for (const lesson of loadCourses('content').courses.flatMap((c) => c.lessons)) for (const step of lesson.steps) {
      const d = draftOfStep(step, lesson.title, lesson.id)
      if (!d) continue
      made++
      expect(d.link, lesson.id).toMatch(LINK)
      expect(chapterFromPgn(chapterToPgn('n', d), 'x').pgn, lesson.id).toBe(d.pgn)
    }
    expect(made).toBeGreaterThan(100)
  })
})

describe('notebooks in the store', () => {
  const draft = (title: string) => ({ title, pgn: '1. e4 *', flipped: false })
  it('keep their chapters in order through changes, a backup and a reset', () => {
    const s = new Store(':memory:'), now = new Date('2026-12-28T00:00:00Z')
    s.changeNotebooks({ do: 'create', id: 'n', name: 'Mine' })
    for (const t of ['a', 'b', 'c']) s.changeNotebooks({ do: 'add', notebook: 'n', id: t, draft: { ...draft(t), link: t === 'a' ? '/lesson/x' : undefined } })
    s.changeNotebooks({ do: 'move', id: 'c', by: -1 })
    s.changeNotebooks({ do: 'move', id: 'a', by: -1 })
    s.changeNotebooks({ do: 'save', id: 'b', pgn: '1. d4 *', flipped: true })
    expect(s.notebook('n')!.chapters.map((c) => c.id)).toEqual(['a', 'c', 'b'])
    expect(s.chapter('b')).toMatchObject({ title: 'b', pgn: '1. d4 *', flipped: true, notebook: 'n' })
    // Noting that an exercise was played leaves the date alone.
    const old = s.dump()
    old.notebooks[0].changedAt = '2020-01-01T00:00:00.000Z'
    s.load(old)
    s.changeNotebooks({ do: 'save', id: 'b', pgn: '1. d4 d5 *', sameDate: true })
    expect([s.chapter('b')!.pgn, s.notebooks()[0].changedAt]).toEqual(['1. d4 d5 *', '2020-01-01T00:00:00.000Z'])
    s.changeNotebooks({ do: 'save', id: 'b', pgn: '1. d4 *' })
    expect(s.notebooks()[0].changedAt).not.toBe('2020-01-01T00:00:00.000Z')
    s.changeNotebooks({ do: 'remove', id: 'c' })
    s.changeNotebooks({ do: 'add', notebook: 'n', id: 'd', draft: draft('d') })
    const kept = s.dump(), { data } = readBackup(writeBackup(kept, now), () => true)
    s.load(cleared(kept, 'progress', now))
    expect(s.notebooks()).toEqual([])
    s.load(data)
    expect(s.dump()).toEqual(kept)
    expect(s.notebook('n')!.chapters.map((c) => c.id)).toEqual(['a', 'b', 'd'])
    expect(() => s.changeNotebooks({ do: 'add', notebook: 'gone', id: 'e', draft: draft('e') })).toThrow(/no longer/)
    expect(() => s.addChapters('n', Array.from({ length: 500 }, (_, i) => ({ ...draft('x'), id: `x${i}` })))).toThrow(/up to 500/)
    expect(s.chapters('n')).toHaveLength(3)
    s.changeNotebooks({ do: 'delete', id: 'n' })
    expect([s.notebooks(), s.chapter('a')]).toEqual([[], null])
    s.close()
  })
})
