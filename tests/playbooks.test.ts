// The ready-made playbooks. Small endgames are checked against exact results. With CHESSLAB_TABLES, those with 5 pieces are too.
import { describe, expect, it } from 'vitest'
import { isCut, linesOf, notesTold } from '@shared/chapter-line'
import { chapterFromPgn, chapterToPgn } from '@shared/notebook'
import { isReady, readyChapters, readyHead, readyNotebook } from '@shared/playbooks'
import { passages } from '@shared/speech'
import { inTables, slip } from '@shared/tablebase'
import { readTree } from '@shared/tree'
import { loadCourses, loadPlaybooks, loadPractice } from '../src/main/content'
import { Store } from '../src/main/store'
import { Tablebase } from '../src/main/tablebase'

const { playbooks, errors } = loadPlaybooks('content')
const all = playbooks.flatMap((b) => { const chapters = readyChapters(b); return b.lines.map((line, i) => ({ at: `${b.id} / ${line.id}`, line, chapter: chapters[i], tree: readTree(chapters[i].pgn), mine: (chapters[i].flipped ? 'b' : 'w') as 'w' | 'b' })) })

describe('ready-made playbooks', () => {
  it('can all be read, with every move and variation', () => {
    expect(errors).toEqual([])
    expect(playbooks.length).toBeGreaterThanOrEqual(13)
    for (const { at, line, tree } of all) {
      // An illegal move in a variation would end it without a word.
      const written = line.pgn.replace(/\{[^}]*\}/g, ' ').split(/[\s()]+/).filter((t) => /^([a-hKQRBN]|O-O)/.test(t.replace(/^\d+\.+/, '')))
      expect(Object.keys(tree.nodes).length - 1, at).toBe(written.length)
    }
    const ids = [...playbooks.map((b) => readyHead(b).id), ...all.map((a) => a.chapter.id)]
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids.every(isReady)).toBe(true)
    expect(isReady(crypto.randomUUID())).toBe(false)
  })
  it('link only to what is there', () => {
    const lessons = new Set(loadCourses('content').courses.flatMap((c) => c.lessons.map((l) => l.id))), practice = loadPractice('content')
    for (const b of playbooks) {
      const { ready } = readyNotebook(b)
      for (const l of ready!.lessons) expect(lessons.has(l), `${b.id}: ${l}`).toBe(true)
      for (const o of ready!.openings) expect(practice.openings.some((x) => x.id === o), `${b.id}: ${o}`).toBe(true)
      for (const p of ready!.positions) expect(practice.positions.some((x) => x.id === p), `${b.id}: ${p}`).toBe(true)
    }
  })
  it('never name the move to find, and can be practiced to the end', () => {
    const named = new Set<string>()
    for (const { at, tree, mine } of all) {
      const lines = linesOf(tree, mine)
      expect(lines.length, at).toBeGreaterThan(0)
      lines.forEach((line, l) => {
        expect(isCut(tree, line), at).toBe(false)
        ;[0, ...line].forEach((id, played) => { const { note, san } = tree.nodes[id]; if (note && !notesTold(tree, lines, l, played, mine, []).includes(id)) named.add(`${at}, after ${san || 'the start'}: ${note}`) })
      })
    }
    expect([...named]).toEqual([])
  })
  it('say something at the start and at the end, in words the voice can read', () => {
    for (const { at, tree, mine } of all) {
      expect(tree.nodes[0].note, at).toBeTruthy()
      for (const line of linesOf(tree, mine)) expect(tree.nodes[line.at(-1)!].note, `${at}, last move ${tree.nodes[line.at(-1)!].san}`).toBeTruthy()
      for (const { note } of Object.values(tree.nodes)) if (note) { expect(note, at).toMatch(/^[^%[\]]+[.?!]$/); expect(passages(note).length, at).toBeGreaterThan(0) }
    }
  })
  it('keep the result of small endgames', () => {
    const extra = process.env.CHESSLAB_TABLES, tb = new Tablebase(['content/tablebases', ...(extra ? [extra] : [])]), wrong: string[] = []
    let checked = 0
    for (const { at, tree, mine } of all) for (const id of new Set(linesOf(tree, mine).flat())) {
      const n = tree.nodes[id], before = tree.nodes[n.parent].fen
      if (before.split(' ')[1] !== mine || !inTables(before, extra ? 5 : 4)) continue
      const table = tb.look(before)!, does = slip(table.wdl, table.moves.find((m) => m.uci === n.uci)!.wdl)
      checked++
      if (does !== 'same') wrong.push(`${at}: ${n.san} (${does})`)
    }
    expect(wrong).toEqual([])
    expect(checked).toBeGreaterThan(40)
  })
  it('stay out of the saved data, and a copy is like any other playbook', () => {
    const s = new Store(':memory:'), [b] = playbooks, chapters = readyChapters(b)
    expect(s.notebooks()).toEqual([])
    s.changeNotebooks({ do: 'create', id: 'copy', name: b.name })
    s.addChapters('copy', chapters.map(({ title, pgn, flipped }, i) => ({ id: `c${i}`, title, pgn, flipped })))
    expect(s.chapters('copy').map((c) => c.pgn)).toEqual(chapters.map((c) => c.pgn))
    for (const c of s.chapters('copy')) expect(chapterFromPgn(chapterToPgn(b.name, c), 'none')).toMatchObject({ title: c.title, flipped: c.flipped })
    expect(() => s.changeNotebooks({ do: 'save', id: chapters[0].id, title: 'x' })).toThrow()
    s.close()
  })
})
