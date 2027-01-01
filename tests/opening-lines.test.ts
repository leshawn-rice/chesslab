import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { bookLead, LEADS, leadOf, momentOf, plainRest, commentPrompt, factsOf, type CoachView } from '@shared/coach'
import { namedBy, openingLines, openingOf } from '@shared/opening-lines'
import { bookPly } from '@shared/opening-names'
import names from '@shared/opening-names.json'
import { START_FEN } from '@shared/position'
import { sentences, speakable } from '@shared/speech'

const lan = (line: string) => { const g = new Chess(); return line.split(' ').map((m) => g.move(m).lan) }
const named = (line: string) => namedBy(START_FEN, lan(line))?.name ?? null
const view = (line: string, more: Partial<CoachView> = {}): CoachView => ({ startFen: START_FEN, moves: lan(line), color: 'w', playing: false, ...more })

describe('openings by name', () => {
  it.each([
    ['e4 c5', 'the Sicilian Defense'], ['e4 e5 Nf3 Nc6 Bc4', 'the Italian Game'], ['e4 e5 Nf3 Nc6 Bb5', 'the Ruy Lopez'], ['e4 e5 Nf3 Nf6', "Petrov's Defense"], ['d4 d5 c4', "the Queen's Gambit"],
    ['e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6', 'the Najdorf Variation of the Sicilian Defense'], ['e4 e5 Nf3 Nc6 Bc4 Nf6', 'the Two Knights Defense in the Italian Game'],
    // The same position by another order of moves.
    ['Nc3 Nc6 e4 e5 Nf3 Nf6', 'the Four Knights Game'], ['c4 Nf6 d4 g6 Nc3 d5', 'the Grünfeld Defense'],
    // Nothing new, or nothing worth saying.
    ['e4 e5', null], ['e4 c5 Nf3', null], ['e4 e5 Nf3 Nc6', null], ['e4 e5 Nf3 Nc6 Bb5 a6 Ba4', null], ['e4 e6 d4 d5 Nc3 Nf6 Bg5', null]
  ])('%s: %s', (line, name) => expect(named(line)).toBe(name))

  it('only from the usual start', () => {
    expect(namedBy('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKB1R w KQkq - 0 1', ['e2e4'])).toBeNull()
    expect(openingOf(START_FEN, lan('e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be2 e5'))).toMatch(/of the Sicilian Defense$/)
  })

  it('reads well for every name in the list', () => {
    for (const [, , line] of names as string[][]) {
      const moves = line.split(' '), name = namedBy(START_FEN, moves)?.name
      if (!name) continue
      expect(name).toMatch(/^(?:the (?!The |the |with )|\p{Lu}\p{L}+'s )/u)
      expect(name).not.toMatch(/\.\.|[()]|,|:|Normal|the Main Line|the with|Variation Variation|undefined|the Formation$|Attack Variation|\d of /)
      for (const l of openingLines(START_FEN, moves, [], false)) { expect(l).not.toContain('*'); expect(sentences(speakable(l))).toHaveLength(1) }
    }
  })
})

describe('the coach names openings', () => {
  const even = { cp: 20, best: null }
  const moment = (v: CoachView) => momentOf(v, even, even)
  it('says a new name once, in several ways', () => {
    const said = Array.from({ length: 7 }, (_, seed) => { const v = view('e4 c5', { seed }); return leadOf(moment(v), v) })
    expect(new Set(said).size).toBe(7)
    for (const s of said) expect(s).toContain('the Sicilian Defense')
    const v = view('e4 c5')
    for (const text of [plainRest(moment(v), v), factsOf(moment(v), v).join(' '), commentPrompt(moment(v), v)[1].content]) expect(text).not.toContain('Sicilian')
  })
  it('names each opening once in a game, and keeps to general lines and the opening otherwise', () => {
    for (const line of ['e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7', 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 d6', 'd4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4']) for (let seed = 0; seed < 7; seed++) {
      const moves = lan(line), fresh: string[] = []
      moves.forEach((_, i) => {
        const v = view(line, { moves: moves.slice(0, i + 1), seed }), lead = bookLead(v), name = namedBy(START_FEN, v.moves)?.name
        if (name) { expect(lead).toContain(name); fresh.push(name) } else expect(LEADS.book.includes(lead) || /^That (?:stays in|move keeps to) the /.test(lead)).toBe(true)
      })
      expect(new Set(fresh).size).toBe(fresh.length)
    }
  })
  it('in a live game says what the other side has just opened', () => {
    for (let seed = 0; seed < 4; seed++) expect(bookLead(view('e4 c5 Nf3', { live: true, seed }))).toMatch(/^That (?:stays in|move keeps to) the Sicilian Defense\.$/)
  })
  it('says that a game stays in an opening only while it can', () => {
    for (const line of ['d4 b6 e4', 'e4 d6 d4 g6', 'd4 Nf6 c4 e6 Nf3 d5']) for (const live of [true, false]) for (let seed = 0; seed < 7; seed++) {
      const v = view(line, { live, seed })
      if (!namedBy(START_FEN, v.moves)) expect(LEADS.book).toContain(bookLead(v))
    }
  })
  it('does not say that White opens a defense', () => {
    for (let seed = 0; seed < 7; seed++) expect(bookLead(view('d4 Nf6 c4 g6 Nc3', { seed }))).toMatch(/^(?!.*(?:opens|starts)).*the King's Indian Defense\.$/)
  })
  it('does not say that a move leaves an opening it names', () => {
    const v = view('e4 e5 Nf3 Nc6 Bc4 Bc5 d3', { opening: 'Italian Game' }), m = { ...moment(v), book: { left: ['c3', 'b4'] } }
    expect(plainRest(m, v)).toMatch(/^In the Italian Game, c3 or b4 is more usual here\. /)
    const w = view('e4 e5 Nf3 Nc6 Bb5', { opening: 'Italian Game' })
    expect(plainRest({ ...moment(w), book: { left: ['Bc4'] } }, w)).toMatch(/^That leaves the Italian Game, where Bc4 is usual here\. /)
  })
  it('still names an opening that begins with a costly move', () => {
    const v = view('e4 e5 f4'), m = momentOf(v, { cp: 30, best: 'g1f3' }, { cp: -150, best: 'e5f4' })
    expect(m.label).toBe('inaccuracy')
    expect(leadOf(m, v)).toContain('inaccuracy')
    expect(plainRest(m, v)).toContain("This is the King's Gambit.")
  })
  it('has the same line ready before the move is looked at', () => {
    const moves = lan('e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6')
    for (let n = 1; n <= bookPly(START_FEN, moves); n++) { const v = view('e4', { moves: moves.slice(0, n), seed: 4 }); expect(leadOf(moment(v), v)).toBe(bookLead(v)) }
  })
})
