import { Chess } from 'chess.js'
import { expect, test } from 'vitest'
import { EXAMPLE_PGN } from '../src/shared/example-notebook'
import { chapterFromPgn } from '../src/shared/notebook'
import { splitPgn } from '../src/shared/pgn'
import { readTree } from '../src/shared/tree'

test('the example notebook has two chapters with notes, a side line each and drawings, and the trap ends in mate', () => {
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
