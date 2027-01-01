import { describe, expect, it } from 'vitest'
import { BUILT_IN_BOTS, coachOpponent } from '@shared/bots'
import { Chess } from 'chess.js'
import { sentences, speakable } from '@shared/speech'
import { afterLead, closing, commentPrompt, factsOf, LEADS, leadOf, momentOf, plainRest, STOCK_LINES, staysOnFacts, tidy, worthWords, type CoachView } from '@shared/coach'
import { answerFor, answerHolds, answerPrompt, askedAbout, plainAnswer, settled, topicsOf } from '@shared/answers'
import { gainOf, ideasOf, judges, standing } from '@shared/facts'
import { ratingHistory } from '@shared/rating'

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const view = (moves: string[], playing = true): CoachView => ({ startFen: START, moves, color: 'w', playing })

describe('coach', () => {
  it('finds a player for every level', () => {
    const kinds = Array.from({ length: 19 }, (_, i) => coachOpponent(400 + i * 100).bot.kind)
    expect(kinds.slice(0, 8)).toEqual(Array(8).fill('house'))
    expect(kinds.slice(8, 13)).toEqual(Array(5).fill('maia'))
    expect(kinds.slice(13)).toEqual(Array(6).fill('stockfish'))
    const blunders = [400, 500, 600, 700, 800, 900].map((r) => { const { bot } = coachOpponent(r); return bot.kind === 'house' ? bot.level.blunder : 0 })
    // Close to Otto it looks as far ahead as Otto does.
    const { bot } = coachOpponent(1900, 'attack')
    const otto = BUILT_IN_BOTS.find((b) => b.id === 'otto')!
    expect(bot.kind === 'house' && otto.kind === 'house' && bot.level.depth === otto.level.depth).toBe(true)
    expect([...blunders].sort((a, b) => b - a)).toEqual(blunders)
  })

  it('says what a move does from the rules', () => {
    const white = { color: 'w' as const, playing: false }, black = { color: 'b' as const, playing: false }, nobody = { color: null, playing: false }
    expect(ideasOf(START, 'Nf3', white)).toEqual(['brings your knight into the game'])
    expect(ideasOf('4k3/8/8/3q4/8/8/2N5/4K3 w - - 0 1', 'Nb4', black)).toEqual(['attacks your queen on d5'])
    expect(ideasOf('6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', 'Rd8#', nobody)).toEqual(['is checkmate'])
    expect(ideasOf('4k3/8/2n5/8/8/8/8/4KB2 w - - 0 1', 'Bb5', nobody)).toEqual(["attacks Black's knight on c6", "pins Black's knight on c6 to Black's king", "brings White's bishop into the game"])
    expect(ideasOf('4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1', 'Rxd5', white)).toEqual(["takes your opponent's knight on d5 for free"])
    expect(ideasOf('4k3/8/2p5/3q4/8/8/8/3RK3 w - - 0 1', 'Rxd5', white)).toEqual(["takes your opponent's queen on d5 for your rook"])
    expect(ideasOf('4k3/8/8/2b5/8/4N3/8/4K3 w - - 0 1', 'Nd5', { color: 'w', playing: true })).toEqual(['moves your knight out of danger'])
  })

  it('sends a model no more than the Privacy section says', () => {
    const v = { ...view(['e2e4', 'e7e5', 'd1h5', 'b8c6', 'h5e5'], false), question: 'why was that bad?', earlier: [{ question: 'SECRET', answer: 'SECRET' }] }
    const was = { cp: 20, best: 'f1c4' }, now = { cp: -800, best: 'c6e5' }, m = momentOf(v, was, now)
    for (const p of [commentPrompt(m, v), answerPrompt(v, answerFor(v, now, m))]) {
      const all = p.map((x) => x.content).join('\n')
      // Facts about one move, and no position, no list of moves and no earlier questions.
      expect(all).toContain('Qxe5')
      expect(all).not.toMatch(/SECRET|[1-8pnbrqk]+\/[1-8pnbrqk]+\/|e2e4|e4 e5/i)
    }
  })

  it('explains a blunder without a model', () => {
    const v = view(['e2e4', 'e7e5', 'd1h5', 'b8c6', 'h5e5'])
    const m = momentOf(v, { cp: 20, best: 'f1c4' }, { cp: -800, best: 'c6e5' })
    const text = plainRest(m, v)
    expect(STOCK_LINES).toContain(leadOf(m, v))
    expect(commentPrompt(m, v)[0].content).toContain(leadOf(m, v))
    expect(text).toContain('That lets me play Nxe5, taking your queen on e5 for a pawn.')
    expect(text).toContain('Bc4 was better')
    expect(m.verdict).toBe('blunder')
  })

  it('opens with a verdict and needs no model for checkmate', () => {
    const v = view(['e2e4', 'e7e5', 'd1h5', 'b8c6', 'f1c4', 'g8f6', 'h5f7'])
    const m = momentOf(v, { cp: 900, mate: 1, best: 'h5f7' }, { cp: 100000, best: null })
    expect([plainRest(m, v), m.over]).toEqual(['Well done!', true])
    expect(LEADS.mate).toContain(leadOf(m, v))
    expect(new Set([1, 3, 5].map((n) => leadOf({ ...m, ideas: [], verdict: 'good' }, { ...v, moves: Array(n).fill('') }))).size).toBe(3)
  })

  it('opens its comments in many ways, and repeats one only after as many moves as there are lines', () => {
    const v = view(['e2e4', 'e7e5']), m = momentOf(v, { cp: 20, best: 'e7e5' }, { cp: 20, best: 'g1f3' })
    // Book moves have lines of their own, in opening-lines.test.ts.
    for (const label of ['best', 'good', 'inaccuracy', 'mistake', 'missed', 'blunder'] as const) {
      const said = (seed: number, step: number) => LEADS[label].map((_, i) => leadOf({ ...m, label }, { ...v, color: 'b', playing: false, seed, moves: Array(1 + i * step).fill('') }))
      expect(LEADS[label].length).toBeGreaterThanOrEqual(7)
      // Someone who hears about every move, and someone who hears only about their own.
      for (const step of [1, 2]) expect(new Set(said(7, step)).size).toBe(LEADS[label].length)
      expect(said(7, 1)[0]).not.toBe(said(8, 1)[0])
    }
    expect(new Set(STOCK_LINES).size).toBe(STOCK_LINES.length)
    // Each is one sentence, because the voice makes one at a time.
    for (const line of STOCK_LINES) expect(sentences(speakable(line))).toHaveLength(1)
    // One of each kind comes before the second of any.
    for (const lines of Object.values(LEADS)) expect(STOCK_LINES.slice(0, 10)).toContain(lines[0])
  })

  it('opens with words that fit the label and any player', () => {
    const word = { best: /best|exactly|strongest|better|first choice|top choice|too\.|as good as it gets|the one to play|beats/i, good: /good|solid|sensible|reasonable|decent|fine|sound|well played|I like|makes sense/, book: /book/, inaccuracy: /inaccuracy/, mistake: /mistake/, missed: /missed (?:a )?win|missed it/, blunder: /blunder/, mate: /checkmate/i }
    for (const [label, lines] of Object.entries(LEADS)) for (const line of lines) {
      expect(line).toMatch(word[label as keyof typeof word])
      if (label === 'good' || label === 'book') expect(line).not.toMatch(/best|strongest|exactly|nothing/i)
      // It may be the other side's move, and the game may be decided already.
      expect(line).not.toMatch(/\byou|unfortunately|well done|small|slight/i)
    }
  })

  it('uses all lines the voice has ready while others are still being made', () => {
    const v = view(['e2e4']), m = { ...momentOf(v, { cp: 20, best: 'd2d4' }, { cp: 20, best: 'e7e5' }), label: 'good' as const }, some = LEADS.good.slice(0, 3)
    const said = LEADS.good.map((_, seed) => leadOf(m, { ...v, seed }, (line) => some.includes(line)))
    for (const line of some) expect(said.filter((x) => x === line).length).toBeGreaterThanOrEqual(3)
    expect(new Set(said).size).toBe(3)
    expect(leadOf(m, v, () => false)).toBe(leadOf(m, v))
    expect(leadOf(m, { ...v, lead: 'Settled.' })).toBe('Settled.')
  })

  it('checks the rest of a comment the same way, however it opens', () => {
    const v = view(['e2e4']), m = momentOf(v, { cp: 30, best: 'd2d4' }, { cp: 20, best: 'e7e5' })
    for (let seed = 0; seed < 15; seed++) expect(staysOnFacts('It gives you a good way to play on.', m, { ...v, seed })).toBe(staysOnFacts('It gives you a good way to play on.', m, v))
  })

  it('does not praise a move nobody had to find, or one it made itself as if it were the player’s', () => {
    // The king has one square.
    const v: CoachView = { startFen: '7k/R7/5K2/8/8/8/8/8 b - - 0 1', moves: ['h8g8'], color: 'b', playing: false }
    expect(leadOf(momentOf(v, { cp: 900, best: 'h8g8' }, { cp: 900, best: 'f6g6' }), v)).toBe('That was the only legal move.')
    for (let seed = 0; seed < 30; seed++) {
      const w = { ...view(['e2e4']), color: 'b' as const, playing: false, against: true, seed }, m = momentOf(w, { cp: 20, best: 'e2e4' }, { cp: 20, best: 'e7e5' })
      for (const label of ['best', 'good'] as const) expect(leadOf({ ...m, label }, w)).not.toMatch(/\bI\b/)
    }
  })

  it('keeps comments to the moves it was told about', () => {
    const v = view(['e2e4'])
    const m = momentOf(v, { cp: 30, best: 'e2e4' }, { cp: 30, best: 'e7e5' })
    expect(staysOnFacts('Your pawn on e4 takes space.', m, v)).toBe(true)
    expect(staysOnFacts('Next, play Nf3 and castle.', m, v)).toBe(false)
    expect(commentPrompt(m, v)[1].content).not.toContain('about equal')
    expect(standing({ cp: 0, mate: -2, best: null }, { color: null, playing: false })).toBe('Black can force checkmate')
    expect(['That', "That's good. It wins", 'It wins'].map((t) => afterLead(t, "That's good."))).toEqual(['', 'It wins', 'It wins'])
    expect(tidy('<think>hm</think> **Good** move, *really*.')).toBe('Good move, really.')
  })

  /** The game position where the coach once mixed up the sides: Ne5 unpins the bishop's way to White's queen. */
  const UNPIN = 'rn1qkb1r/pp3ppp/8/3n4/2p3b1/P2P1N2/1PPB1PPP/R2QKB1R w KQkq - 0 9'
  const unpin = (color: 'w' | 'b' | null, playing = false) => { const v: CoachView = { startFen: UNPIN, moves: ['f3e5'], color, playing }; return { v, m: momentOf(v, { cp: -276, best: 'd3c4' }, { cp: -700, best: 'g4d1' }) } }

  it('knows whose queen is lost', () => {
    const { v, m } = unpin('b')
    expect(m.verdict).toBe('inaccuracy')
    expect(leadOf(m, v)).toContain('inaccuracy')
    expect(plainRest(m, v)).toBe("Your opponent's knight was shielding their queen on d1 from your bishop on g4. That lets you play Bxd1, taking your opponent's queen on d1 for your bishop. dxc4 was better: it takes your pawn on c4 for free, attacks your knight on d5 and keeps their queen on d1 safe. Your opponent was already in trouble before this. Now you are winning.")
    expect(plainRest(unpin('w').m, unpin('w').v)).toContain('Your knight was shielding your queen on d1')
    expect(plainRest(unpin('w', true).m, unpin('w', true).v)).toContain('That lets me play Bxd1, taking your queen on d1 for my bishop.')
    expect(plainRest(unpin(null).m, unpin(null).v)).toContain("That lets Black play Bxd1, taking White's queen on d1 for Black's bishop.")
  })

  it.each([
    [true, 'It moved the knight that was shielding their queen, so you can take it with Bxd1. Capturing your pawn with dxc4 was better.'],
    [true, "Your opponent's knight left f3, and now you can win their queen on d1 with your bishop."],
    // Only ChessLab says who stands better, whichever way round it is.
    ...['You are winning now.', 'This puts you in a winning position.', 'You have a winning position.', 'You are currently winning.', 'You keep your clear advantage.', 'Your position is winning.', 'Your opponent is in serious trouble.', 'Now you are much better.', 'That leaves them clearly worse.', 'It is still a good game for you.'].map((s): [boolean, string] => [false, s]),
    [false, 'This move allows your opponent to lose control of the center.'],
    [false, "Your f5 bishop can take the queen."],
    // Real answers from a model.
    [false, 'It ignores the immediate opportunity to win your queen. By playing Ne5 instead of capturing on d1, White missed a chance to gain a massive material advantage.'],
    [false, 'Your opponent could have taken your queen with Bxd1.'],
    [false, 'Your opponent can take the queen on d1.'],
    [false, 'That loses your queen.'],
    [false, 'You missed dxc4.'],
    [false, 'Your opponent is winning.'],
    [false, "It attacks your rook on h8."],
    [false, 'Next comes Bb4+ with a strong check.'],
    [false, 'That was a blunder.'],
    [false, 'Your knight was shielding the queen.'],
    [false, 'You should have played dxc4 instead.'],
    [false, 'Your move lets the bishop take the queen.'],
    [false, 'Your opponent can take your pawn.'],
    [true, 'Your opponent should have taken your pawn on c4 instead.'],
    [true, 'This lets you take the queen on d1 with your bishop. Your opponent should have played dxc4 to take your pawn and keep their queen safe.']
  ])('checks a comment against the facts: %s, %s', (ok, text) => {
    const { v, m } = unpin('b')
    expect(staysOnFacts(text, m, v)).toBe(ok)
  })

  it('says that a piece is taken back, not taken for free', () => {
    const g = new Chess('r2qkb1r/pppn1ppp/4p3/1B2N3/8/8/PPPP1PPP/RNBQK2R w KQkq - 0 1'), me = { color: 'w' as const, playing: false }
    const m = g.move('Nxd7')
    expect(ideasOf(g.fen(), 'Qxd7', me, m)[0]).toBe('takes your knight on d7 in return')
    const v: CoachView = { startFen: 'r2qkb1r/pppn1ppp/4p3/4N3/8/8/PPPP1PPP/RNBQK2R w KQkq - 0 1', moves: ['e5d7', 'd8d7'], color: 'b', playing: false }
    const k = momentOf(v, { cp: 0, best: 'd8d7' }, { cp: 0, best: 'd2d4' })
    expect(factsOf(k, v).join(' ')).toContain("takes your opponent's knight on d7 in return")
    expect(staysOnFacts("You take your opponent's knight on d7 for free.", k, v)).toBe(false)
    // Something taken on another square does not count.
    const h = new Chess('4k3/8/8/3r4/8/2p5/1P6/3RK3 w - - 0 1')
    const first = h.move('bxc3')
    expect(ideasOf(h.fen(), 'Rxd1+', me, first)[0]).toBe('takes your rook on d1')
  })

  it('says who stands better itself', () => {
    const { v, m } = unpin('w')
    expect(closing(m, v)).toBe('You were already in trouble before this. Now your opponent is winning.')
    expect(commentPrompt(m, v)[1].content).not.toMatch(/winning|better:/)
    expect(judges('It wins a pawn and takes space.')).toBe(false)
    const quiet = view(['a2a3']), n = momentOf(quiet, { cp: 20, best: 'a2a3' }, { cp: 15, best: 'e7e5' })
    expect([worthWords(n), closing(n, quiet)]).toEqual([false, ''])
  })

  describe('answers', () => {
    const ask = (color: 'w' | 'b' | null, question: string, playing = false) => { const { v, m } = unpin(color, playing); const q = { ...v, question, earlier: [] }; return { q, a: answerFor(q, m.now, m) } }

    it.each([
      ['Why was that bad?', ['move']], ['What should I play now?', ['next']], ['Can they take my queen?', ['danger']], ['Who is winning?', ['standing']], ['Is my bishop on f5 safe?', ['danger']],
      ['What is my plan?', ['next']], ['What did they miss?', ['move']], ['What is the best move and why?', ['next']], ['How can I get better at endgames?', []], ['Did they make a good move?', ['move']], ['What is a fork?', []], ['How do knights move?', []]
    ])('knows what "%s" is about', (question, want) => expect(topicsOf(question)).toEqual(want))

    it('states the move, the verdict and the score itself', () => {
      expect(ask('b', 'Why was that bad?').a.start).toBe('Your opponent played Ne5, and it was an inaccuracy.')
      expect(ask('b', 'Why was my move so good?').a.start).toBe('Actually, your opponent played Ne5, and it was an inaccuracy.')
      expect(ask('w', 'Am I winning?').a.start).toBe('Right now, your opponent is winning.')
      expect(ask('w', 'Am I winning?', true).a).toMatchObject({ start: 'Right now, I am winning.', facts: [] })
      const v = view(['e2e4'], false), m = momentOf(v, { cp: 30, best: 'e2e4' }, { cp: 30, best: 'e7e5' })
      expect(answerFor({ ...v, question: 'Why was e4 a mistake?', earlier: [] }, m.now, m).start).toBe('Actually, you played e4, and it was a book move.')
    })

    it('finds the move that is meant', () => {
      const q = (question: string, playing = false, color: 'w' | null = 'w') => askedAbout({ ...view(['e2e4', 'e7e5', 'g1f3', 'b8c6'], playing), color, question, earlier: [] })
      expect([q('Why was that bad?'), q('Why was that bad?', true), q('Was my move ok?'), q('Why did you play that?', true), q('What about e4?'), q('Why Nf3?'), q('Why?', false, null), q('Explain the last move', true)]).toEqual([4, 3, 3, 4, 1, 3, 4, 4])
      expect([q("Was my opponent's last move good?", true), q("Why was my opponent's move bad?", true), q('My opponent played Nc6, was my last move wrong?', true), q('Was my last move good?')]).toEqual([4, 4, 4, 3])
    })

    it.each([
      ['b', 'Why was that bad?', "It let you take the queen on d1 with your bishop.", true],
      ['b', 'Why was that bad?', 'You should have played dxc4 instead.', false],
      ['b', 'Why was that bad?', 'You played Ne5 too soon.', false],
      ['b', 'What should I play?', "Take your opponent's queen on d1 with Bxd1.", true],
      ['b', 'What should I play?', 'Your opponent should play Bxd1.', false],
      ['b', 'What should I play?', 'You are currently winning, so take the queen.', false],
      ['b', 'What should I play?', 'Play Qxe5 at once.', false],
      ['b', 'What is a fork?', 'A fork is one piece attacking two others at once.', true],
      ['b', 'What is a fork?', 'Your knight forks the king on e8.', false],
      ['b', 'What is a fork?', 'You are winning.', false]
    ] as const)('as %s, "%s" | "%s" is %s', (color, question, text, ok) => { const { q, a } = ask(color, question); expect(answerHolds(text, q, a)).toBe(ok) })

    it.each([
      ['b', 'Can they take my queen?', 'Your opponent cannot take your queen on d8 right now.'],
      ['b', 'Why can they not take my queen?', 'Your opponent cannot take your queen on d8 right now.'],
      ['b', 'Can I take their queen?', "You can play Bxd1, taking your opponent's queen on d1 for your bishop."],
      ['w', 'Is my queen safe?', "Your opponent can play Bxd1, taking your queen on d1 for your opponent's bishop."],
      ['b', 'Is my bishop on g4 safe?', "Your opponent can play Nxg4, taking your bishop on g4 for free. It is your move first."],
      ['b', 'What is hanging?', "You can play Bxd1, taking your opponent's queen on d1 for your bishop. Your opponent can play Nxg4, taking your bishop on g4 for free. It is your move first."],
      ['b', 'What is a skewer?', 'A skewer is an attack along a line']
    ] as const)('as %s, answers "%s" itself', (color, question, want) => { const { a } = ask(color, question); expect(settled(a)).toBe(true); expect(plainAnswer(a)).toContain(want) })

    it('never blames the player for the moves of the coach', () => {
      // The person is White, and the coach has just played f6.
      const v: CoachView = { startFen: START, moves: ['e2e4', 'f7f6'], color: 'w', playing: true }
      const m = momentOf(v, { cp: 30, best: 'e7e5' }, { cp: 120, best: 'd2d4' }), q = { ...v, question: 'Why did you play f6?', earlier: [] }, a = answerFor(q, m.now, m)
      expect(a.start).toMatch(/^I played f6, and it was/)
      expect(answerHolds('You played f6, which weakens your king.', q, a)).toBe(false)
      expect(answerHolds('Your f6 was too early.', q, a)).toBe(false)
    })

    it('gives an answer without the model', () => {
      expect(plainAnswer(ask('b', 'What should I play?').a)).toMatch(/^It is your move\. The best move for you is Bxd1\./)
      expect(plainAnswer(ask('b', 'Tell me a joke').a)).toContain('I have no checked answer to that')
      expect(answerPrompt(ask('b', 'Why was that bad?').q, ask('b', 'Why was that bad?').a)[1].content).toContain('Question: Why was that bad?')
    })
  })

  it('facts pass the check for model answers', () => {
    // Games with plenty of loose pieces, seen from every side.
    let seed = 7
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647
    for (let n = 0; n < 6; n++) {
      const g = new Chess()
      const moves: string[] = []
      for (let i = 0; i < 40 && !g.isGameOver(); i++) {
        const all = g.moves({ verbose: true }), pick = (xs: typeof all) => xs[Math.floor(random() * xs.length)]
        const best = pick(all), move = pick(all)
        const color = ([null, 'w', 'b'] as const)[n % 3], v: CoachView = { startFen: START, moves: [...moves, move.lan], color, playing: color !== null && n % 2 === 0 }
        const reply = (() => { const h = new Chess(move.after); const c = h.moves({ verbose: true }); return c.find((x) => x.captured && gainOf(h.fen(), x) > 0) ?? pick(c) })()
        const sign = g.turn() === 'w' ? 1 : -1
        const m = momentOf(v, { cp: 0, best: best.lan }, { cp: random() < 0.5 ? -400 * sign : 0, best: reply?.lan ?? null })
        const end = closing(m, v), rest = plainRest(m, { ...v, opening: undefined }).replace(end, '').trim()
        if (!rest || judges(rest)) continue
        if (!m.over) expect(staysOnFacts(rest, m, v), `${m.fenBefore} ${m.san}: ${rest} | ${factsOf(m, v).join(' ')}`).toBe(true)
        g.move(move.san); moves.push(move.lan)
      }
    }
  })

  it('never rates games with the coach', () => {
    const g = { result: '1-0', playerColor: 'w' as const, botRating: 1500, createdAt: '2026-01-01', assisted: false, moves: ['e2e4', 'e7e5'] }
    expect(ratingHistory([{ ...g, botId: 'coach' }])).toHaveLength(1)
    expect(ratingHistory([{ ...g, botId: 'pip' }])).toHaveLength(2)
  })
})

describe('regressions', () => {
  const me = { color: 'w' as const, playing: false }
  it('does not say that a check protects something', () => {
    // After Qxd7+ the king has to answer first, but c2 is no safer than before.
    const fen = '3qk3/3q4/8/8/8/8/2P1n3/3QK3 w - - 0 1'
    const g = new Chess(fen)
    for (const m of g.moves({ verbose: true }).filter((m) => m.san.endsWith('+'))) expect(ideasOf(fen, m.san, me).join(' '), m.san).not.toContain('protects')
  })
  it('answers "why did you take my pawn" about the move of the coach', () => {
    const q = { startFen: new Chess().fen(), moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'g8f6', 'e1g1', 'f6e4'], color: 'w' as const, playing: true, question: 'why did you take my pawn', earlier: [] }
    expect([askedAbout(q), topicsOf(q.question).includes('danger')]).toEqual([8, false])
  })
  it('knows whom a best move is for, and rejects words that say nothing', () => {
    const v = view(['e2e4', 'e7e5', 'g1f3'], true), m = momentOf({ ...v, color: 'w' }, { cp: 30, best: 'g1f3' }, { cp: 30, best: 'b8c6' }), w = { ...v, color: 'w' as const }
    expect(staysOnFacts('It attacks my pawn on e5.', m, w)).toBe(true)
    expect(staysOnFacts('The best move for me was Nf3.', m, w)).toBe(false)
    expect(staysOnFacts('It attacks my pawn on e5 and allows me to maintain my current setup.', m, w)).toBe(false)
    expect(staysOnFacts('It attacks my pawn on e5 and keeps your knight on the board.', m, w)).toBe(false)
  })
})

it('writes squares a small model spelled out in digits', () => {
  expect(tidy('You can take on e four. You should have played rook to b eight, Qxfthree or Qd eight.')).toBe('You can take on e4. You should have played rook to b8, Qxf3 or Qd8.')
  expect(tidy('Your knight goes to a four.')).toBe('Your knight goes to a4.')
  for (const same of ['That starts a two-move threat.', 'It leads to a four-pawn center.', 'You have a one pawn lead.', 'Your rook on a4 is safe.', 'Well done, you castled.', "You'd one day regret it.", 'Your knight is gone.', 'It gains height.', 'Done. Bone, hone, None.']) expect(tidy(same)).toBe(same)
})
