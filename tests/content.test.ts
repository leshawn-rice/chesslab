import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import { Chess } from 'chess.js'
import { loadCourses, loadPuzzles } from '../src/main/content'

const { courses, errors } = loadCourses('content')
const puzzles = loadPuzzles('content')

describe('courses', () => {
  it('have legal positions, moves and replies', () => expect(errors).toEqual([]))
  it('include interactive and video courses', () => expect(new Set(courses.map((c) => c.kind))).toEqual(new Set(['interactive', 'video'])))
  it('only link to puzzle themes that exist', () => {
    const themes = new Set(puzzles.flatMap((p) => p.themes))
    for (const l of courses.flatMap((c) => c.lessons)) if (l.practice) expect(themes, l.id).toContain(l.practice)
  })
  it('only link to positions that exist', () => {
    const ids = (parse(readFileSync('content/practice/positions.yaml', 'utf8')) as { id: string }[]).map((p) => p.id)
    for (const l of courses.flatMap((c) => c.lessons)) if (l.playOut) expect(ids, l.id).toContain(l.playOut)
  })
})

describe('puzzles', () => {
  it('are all playable to the end', () => {
    for (const p of puzzles) {
      const g = new Chess(p.fen)
      for (const m of p.moves) g.move(m)
      expect(p.moves.length % 2, p.id).toBe(0)
    }
  })
})
