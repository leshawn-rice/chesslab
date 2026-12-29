import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { loadCourses, loadKnowledge } from '../src/main/content'
import { findKnowledge } from '../src/shared/knowledge'

const dir = resolve('content')
const { courses } = loadCourses(dir)
const { entries, errors } = loadKnowledge(dir, courses)
const ids = (q: string) => findKnowledge(q, entries).map((f) => f.entry.id)

describe('what the coach knows about chess', () => {
  it('matches the lessons it comes from', () => expect(errors).toEqual([]))
  it('has entries short enough to read aloud', () => {
    for (const e of entries) {
      expect(e.says.length, e.id).toBeLessThan(420)
      expect(e.says, e.id).toMatch(/^[A-Z][^—]*[.?”"]$/)
    }
  })
  it('covers every interactive lesson that teaches an idea', () => {
    const used = new Set(entries.map((e) => e.lesson))
    const missing = courses.filter((c) => c.kind === 'interactive' && !['famous-games', 'master-games'].includes(c.id)).flatMap((c) => c.lessons.map((l) => l.id)).filter((l) => !used.has(l))
    // Mixed exercises, and lessons whose idea another entry already covers.
    expect(missing.filter((l) => !l.endsWith('-review'))).toEqual(['cm-famous', 'tp-pin', 'cw-in-between', 'cw-endings', 'em-outpost', 'pe-weaknesses'])
  })
  it('finds each entry by its own title', () => {
    for (const e of entries) expect(ids(e.title), e.title).toContain(e.id)
  })
  it.each([
    ['What is a fork?', 'fork'],
    ['whats a skewer', 'skewer'],
    ['How do I win with a king and queen against a king?', 'queen-mate'],
    ['How do you checkmate with a rook and king?', 'rook-mate'],
    ['When should I trade queens?', 'trade-queens'],
    ['Should I trade pieces when I am ahead in material?', 'endgame-trades'],
    ['What is the Lucena position?', 'lucena'],
    ['how do i stop blundering pieces', 'stop-blundering'],
    ['How do I stop hanging my pieces?', 'stop-blundering'],
    ['What should I do against the London?', 'against-london'],
    ['What is the idea of the London System?', 'london'],
    ['How do I play against the Sicilian?', 'against-sicilian'],
    ['How do I play the Caro-Kann?', 'caro-kann'],
    ['How do I meet the Queen’s Gambit?', 'queens-gambit-declined'],
    ['What is a good plan with an isolated pawn?', 'isolated-pawn'],
    ['Are doubled pawns always bad?', 'doubled-pawns'],
    ['Is a bishop better than a knight?', 'right-trade'],
    ['Where do rooks belong?', 'open-file'],
    ['What is zugzwang', 'zugzwang'],
    ['what is a zugzwnag', 'zugzwang'],
    ['How does en passant work?', 'en-passant'],
    ['How do I attack a castled king?', 'attack-king'],
    ['When should I castle?', 'king-safety'],
    ['How do I defend a bad position?', 'defend'],
    ['How much is a rook worth?', 'piece-values'],
    ['How do I find a plan in the middlegame?', 'make-a-plan'],
    ['How do I get better at calculation?', 'calculate'],
    ['Where should my king go in the endgame?', 'active-king'],
    ['Do rooks go behind passed pawns?', 'rook-behind'],
    ['How do I play a rook endgame?', 'rook-endgames'],
    ['Why is f7 weak?', 'f7-weakness'],
    ['What are opposite-coloured bishops?', 'opposite-bishops'],
    ['Is rook and king against king and pawn a win?', 'rook-against-pawn'],
    ['Can pawns move backwards?', 'pawn-moves'],
    ['What is a backward pawn?', 'weak-pawns'],
    ['Should I move my queen early?', 'scholars-mate'],
    ['What is a fianchetto?', 'fianchetto'],
    ["What's the best opening for beginners?", 'beginner-opening-white'],
    ['What opening should I play as Black?', 'beginner-opening-black'],
    ['What is the Philidor Defense?', 'philidor-defense'],
    ['What is the Philidor position?', 'philidor'],
    ['What is the exchange?', 'the-exchange'],
    ['Can I castle through check?', 'castle-rook'],
    ['How do I defend against a pawn storm?', 'defend-pawn-storm'],
    ['How do I attack doubled pawns?', 'doubled-pawns'],
    ['Can I have two queens?', 'second-queen'],
    ['Where do my knights belong?', 'knight-square'],
    ['What do I do when I’m ahead?', 'won-position'],
    ['How do I get out of a pin?', 'break-pin'],
    ['What are opposite colored bishops?', 'opposite-bishops'],
    ['What is the 50-move rule?', 'fifty-moves'],
    ['What is the fifty move rule?', 'fifty-moves'],
    ['When is a game a draw?', 'draws'],
    ['How can a chess game end in a draw?', 'draws'],
    ['What is threefold repetition?', 'threefold'],
    ['Can I repeat moves to get a draw?', 'threefold'],
    ['What is insufficient material?', 'too-few-pieces'],
    ['Can I checkmate with just a king and a bishop?', 'too-few-pieces'],
    ['How do I offer a draw?', 'offer-draw'],
    ['Should I accept a draw?', 'offer-draw'],
    ['What is perpetual check?', 'perpetual-check'],
    ['What is stalemate?', 'stalemate'],
    ['How do I draw a lost endgame?', 'drawn-endings'],
    ['What should I do when I am losing?', 'defend'],
    ["What do I do if I'm losing?", 'defend'],
    ['How do I set up a chess board?', 'set-up-board'],
    ['Where does the queen go at the start?', 'set-up-board'],
    ['What is touch-move?', 'touch-move'],
    ['Can I take back a move if I touched the piece?', 'touch-move'],
    ['What is the difference between blitz and rapid?', 'time-controls'],
    ['What does increment mean?', 'time-controls'],
    ['How long does a chess game take?', 'time-controls'],
    ['What happens if I run out of time?', 'out-of-time'],
    ['How do I manage my time?', 'manage-time'],
    ['I always get into time trouble', 'manage-time'],
    ['What is Elo?', 'rating'],
    ['What does my rating mean?', 'rating'],
    ['Why did my rating go down?', 'rating-drop'],
    ['How do I get better at chess?', 'improve'],
    ['How can I improve?', 'improve'],
    ['How do I get better?', 'improve'],
    ['How should I practice?', 'improve'],
    ['How many puzzles should I do every day?', 'how-many-puzzles'],
    ['How often should I do puzzles?', 'how-many-puzzles'],
    ['How do I analyze my games?', 'go-over-games'],
    ['How do I learn from my losses?', 'go-over-games'],
    ['How many openings should I learn?', 'how-many-openings'],
    ['How do I improve my calculation?', 'calculate'],
    ['Can two knights checkmate?', 'two-knights'],
    ['Why can two knights not force mate?', 'two-knights'],
    ['How do I checkmate with bishop and knight?', 'bishop-knight-mate'],
    ['How do you mate with a knight and a bishop against a lone king?', 'bishop-knight-mate'],
    ['What is a battery?', 'battery'],
    ['What is a desperado?', 'desperado'],
    ['What is a windmill?', 'windmill'],
    ['What does compensation mean?', 'compensation'],
    ['What is overextension?', 'overextension'],
    ['What does it mean to be overextended?', 'overextension'],
    ['What are pawn islands?', 'pawn-islands'],
    ['What is a fortress in chess?', 'fortress'],
    ['What is the initiative?', 'take-initiative'],
    ['How do I keep the initiative?', 'take-initiative'],
    ['What is the Grünfeld Defense?', 'grunfeld'],
    ['How do I play the Dutch?', 'dutch'],
    ['What is the Stonewall?', 'dutch'],
    ['What is the Catalan?', 'catalan'],
    ['What is the Modern Benoni?', 'benoni'],
    ['What is the Four Knights Game?', 'four-knights'],
    ['What is the Evans Gambit?', 'evans-gambit'],
    ['How do I play against the Evans Gambit?', 'evans-gambit']
  ])('%s', (q, id) => expect(ids(q)[0]).toBe(id))
  it('names both things a question asks about', () => expect(ids('What is the difference between a pin and a skewer?')).toEqual(expect.arrayContaining(['pin', 'skewer'])))
  it.each(['What is the weather today?', 'Who is the world champion?', 'Tell me a joke', 'hello', '', 'Who invented chess?', 'Should I resign?', 'Is my opponent cheating?', 'What is a good book for beginners?', 'What is a hexagon?', 'What is the King’s Indian Attack?'])('has nothing to say about: %s', (q) => expect(ids(q)).toEqual([]))
})
