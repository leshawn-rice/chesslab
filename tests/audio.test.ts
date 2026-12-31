import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { moveSound, SOUNDS, synthesize } from '@shared/sounds'
import { fromEspeak, toPhonemes } from '@shared/phonemes'
import { loadCourses } from '../src/main/content'
import { passages, sentences, speakable } from '@shared/speech'

describe('spoken chess', () => {
  it.each([
    ['Nf3', 'knight ‹f3›'], ['Rxf7+', 'rook takes ‹f7›, check'], ['Qh7#', 'queen ‹h7›, checkmate'], ['exd5', '‹e› takes ‹d5›'],
    ['Nbd7', 'knight ‹b› ‹d7›'], ['R1e2', 'rook ‹1› ‹e2›'], ['O-O', 'castles kingside'], ['O-O-O+', 'castles queenside, check'],
    ['e8=Q+', '‹e8›, promoting to a queen, check'], ['bxa8=N', '‹b› takes ‹a8›, promoting to a knight'],
    ['1. e4 e5 2. Nf3 Nc6', '‹e4› ‹e5› knight ‹f3› knight ‹c6›'], ['After 12...Nf6 you win.', 'After knight ‹f6› you win.'],
    ['e2e4', '‹e2› to ‹e4›'], ['the a1-h8 diagonal', 'the ‹a1› to ‹h8› diagonal'], ['the a-pawn and e-file', 'the ‹a› pawn and ‹e› file'],
    ['a pawn on a4', 'a pawn on ‹a4›'], ['Nf3! wins', 'knight ‹f3› wins'], ['Was it Nf3?', 'Was it knight ‹f3›?'], ['from +1.0 to -3.0', 'from plus 1 point 0 to minus 3 point 0'],
    ['**Look** at *this*', 'Look at this'], ['about 1850', 'about 18 50'], ['- one\n- two', 'one. two'], ['rated 1500-2000', 'rated 15 hundred to 2000'], ['Be4 is a move, but Be careful.', 'bishop ‹e4› is a move, but Be careful.'],
    // As people write them in their notes.
    ['he can answer ...d7-d6.', 'he can answer ‹d7› to ‹d6›.'], ['the main reply -2... e5 is solid, but2... d6 is fine', 'the main reply, ‹e5› is solid, but ‹d6› is fine'],
    ['e2 - e4', '‹e2› to ‹e4›'], ['goes4... g4 , or takes with4... xc3 .', 'goes ‹g4› , or takes with takes ‹c3› .'], ['Wait... e4 is better', 'Wait... ‹e4› is better']
  ])('%s', (text, spoken) => expect(speakable(text)).toBe(spoken))

  it('spells out the notation of every legal move in many positions', () => {
    const g = new Chess()
    for (let i = 0; i < 400; i++) {
      const all = g.moves()
      if (!all.length || g.isGameOver()) { g.reset(); continue }
      for (const m of all) expect(speakable(m).replace(/‹[a-h]?[1-8]?›/g, ''), m).not.toMatch(/[A-Zx=+#\d]/)
      g.move(all[(i * 31) % all.length])
    }
  })
  it('splits text without losing any', () => {
    const text = 'Short one. ' + 'This is a longer sentence about knights, bishops and rooks. '.repeat(8) + 'word '.repeat(120) + 'Is it plus 1.5 now? Yes!'
    const parts = sentences(text)
    expect(parts.join(' ').replace(/\s+/g, ' ')).toBe(text.replace(/\s+/g, ' ').trim())
    expect(Math.max(...parts.map((p) => p.length))).toBeLessThan(300)
  })
  it('knows the written words for each piece, and when squares are named', () => {
    const [a, b] = passages('**Look first.** Your knight goes from g1 to f3, and it now eyes e5.\n\nThen 2...Nc6 defends that pawn with a rating of 1850, as good players always do.')
    expect(a.show).toBe('Look first. Your knight goes from g1 to f3, and it now eyes e5.')
    expect(a.squares.map((s) => s.square)).toEqual(['g1', 'f3', 'e5'])
    expect(a.squares.every((s, i, all) => s.at > (all[i - 1]?.at ?? 0) && s.at < 1)).toBe(true)
    expect(b.show).toBe('Then 2...Nc6 defends that pawn with a rating of 1850, as good players always do.')
  })
  it('gives every lesson captions that lose no word and break where the voice does', () => {
    let pieces = 0, off = 0
    for (const s of loadCourses('content').courses.flatMap((c) => c.lessons).flatMap((l) => l.steps)) {
      const text = s.type === 'text' ? s.md : 'explain' in s ? s.explain : ''
      const all = passages(text)
      expect(all.map((p) => p.say)).toEqual(sentences(speakable(text)))
      const flat = (t: string) => t.replace(/[^\p{L}\p{N}]/gu, '')
      expect(flat(all.map((p) => p.show).join(''))).toBe(flat(text.replace(/\]\([^)]*\)/g, '')))
      for (const p of all) { pieces++; if (speakable(p.show).slice(-6) !== p.say.slice(-6)) off++ }
    }
    expect(pieces).toBeGreaterThan(500)
    expect(off / pieces).toBeLessThan(0.02)
  })
  it('starts a long sentence with a short piece', () => {
    const long = 'When you castle early in the game, your king gets to safety, your rook comes into play, and you are ready for whatever happens in the center.'
    expect(sentences(long)[0]).toBe('When you castle early in the game, your king gets to safety,')
    expect(sentences(long).join(' ')).toBe(long)
  })
  it('pronounces squares and terms exactly', async () => {
    const asked: string[] = []
    const ps = await toPhonemes('knight ‹a4›, then zugzwang.', false, async (w) => { asked.push(w); return 'x' })
    expect(ps).toBe('k ˈA fˈɔɹ, k zˈʌɡzwæŋ.')
    expect(asked).toEqual(['knight', 'then'])
    expect(await toPhonemes('‹e4›', true, async () => '')).toBe('ˈiː fˈɔː')
    expect(fromEspeak('ɡˈoʊ dʒˈeɪ bˈɜːd', false)).toBe('ɡˈO ʤˈA bˈɜɹd')
  })
})

describe('sounds', () => {
  it.each(SOUNDS)('%s is short, audible and never clips', (name) => {
    const s = synthesize(name, 48000)
    expect(s.every(Number.isFinite)).toBe(true)
    const peak = s.reduce((m, x) => Math.max(m, Math.abs(x)), 0)
    expect(peak).toBeGreaterThan(0.1)
    expect(peak).toBeLessThan(1)
    expect(s.length / 48000).toBeLessThan(2.5)
    expect(Math.abs(s.at(-1)!)).toBeLessThan(0.001)
  })
  it('match the move', () => expect(['e4', 'exd5', 'O-O', 'Qh7#', 'e8=Q', 'Qxh7#', 'dxe8=Q'].map(moveSound)).toEqual(['move', 'capture', 'castle', 'check', 'promote', 'captureCheck', 'capturePromote']))
})
