import { Chess } from 'chess.js'
import { expect, test } from 'vitest'
import { EXAMPLE_NAME, EXAMPLE_PGN } from '../src/shared/example-notebook'
import { chapterFromPgn } from '../src/shared/notebook'
import { splitPgn } from '../src/shared/pgn'
import { annotate, newTree, readTree, treeOf, treeToPgn } from '../src/shared/tree'
import { Store } from '../src/main/store'

test('the example playbook has two lines with notes, a variation each and drawings, and the trap ends in mate', () => {
  const chapters = splitPgn(EXAMPLE_PGN).map((g) => chapterFromPgn(g, 'none'))
  expect(chapters.map((c) => c.title)).toEqual(['The first moves', 'A trap with a queen sacrifice'])
  for (const c of chapters) {
    const nodes = Object.values(readTree(c.pgn).nodes)
    expect(nodes[0].note).toBeTruthy()
    expect(nodes.filter((n) => n.children.length > 1)).toHaveLength(1)
    expect(nodes.some((n) => n.marks?.length)).toBe(true)
    // What the notes say never has leftovers of the drawings.
    expect(nodes.every((n) => !n.note?.includes('%'))).toBe(true)
  }
  const nodes = Object.values(readTree(chapters[1].pgn).nodes)
  expect(nodes.some((n) => n.san === 'Nd5#' && new Chess(n.fen).isCheckmate())).toBe(true)
})

test('only moves in other playbooks count as having begun', () => {
  const s = new Store(':memory:')
  const add = (book: string, id: string, pgn: string) => s.changeNotebooks({ do: 'add', notebook: book, id, draft: { title: id, pgn, flipped: false } })
  s.changeNotebooks({ do: 'create', id: 'e', name: EXAMPLE_NAME })
  add('e', 'e1', chapterFromPgn(splitPgn(EXAMPLE_PGN)[0], 'x').pgn)
  s.changeNotebooks({ do: 'create', id: 'mine', name: 'Mine' })
  add('mine', 'm1', treeToPgn(annotate(newTree(new Chess().fen()), 0, { note: 'Try 1. e4 here.' }), { Event: '?' }))
  expect(s.notebooksBegun()).toBe(false)
  add('mine', 'm2', treeToPgn(treeOf(new Chess().fen(), ['e2e4']), { Event: '?' }))
  expect(s.notebooksBegun()).toBe(true)
  s.close()
})
