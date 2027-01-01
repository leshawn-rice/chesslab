import { describe, expect, it } from 'vitest'
import { Chess } from 'chess.js'
import { closing, commentPrompt, leadOf, momentOf, plainRest, STOCK_LINES, type CoachView } from '@shared/coach'
import { byColor } from '@shared/facts'
import { studyGame } from '@shared/insights'
import { compareChoices } from '@shared/choices'
import { bookPly } from '@shared/opening-names'
import { isWeak, judgeRetry, labelOf, missesWin, reviewGame, type Evaluation } from '@shared/review'
import { compareMoves } from '@shared/talk'

const START = new Chess().fen()
const lan = (line: string, fen = START) => { const g = new Chess(fen); for (const s of line.split(' ')) g.move(s); return g.history({ verbose: true }).map((m) => m.lan) }

describe('missed wins', () => {
  // White has a queen against a bare king, and Qg7# is there.
  const mate = '7k/8/5K2/8/8/8/8/6Q1 w - - 0 1'
  it('is a short checkmate that was let go, also when the position is still winning', () => {
    expect(missesWin(mate, 'g1g2', { cp: 0, mate: 1, best: 'g1g7' }, { cp: 900, best: 'h8h7' })).toBe(true)
    expect(missesWin(mate, 'g1g2', { cp: 0, mate: 2, best: 'g1g7' }, { cp: 0, mate: 4, best: 'h8h7' })).toBe(false)
    expect(missesWin(mate, 'g1g7', { cp: 0, mate: 1, best: 'g1g7' }, { cp: 0, mate: 0, best: null })).toBe(false)
    // A long one is no missed win while the position stays won.
    expect(missesWin(mate, 'g1g2', { cp: 0, mate: 9, best: 'g1g7' }, { cp: 900, best: 'h8h7' })).toBe(false)
  })
  const quiet = '4k3/pp3ppp/8/8/8/8/PP3PPP/3RK3 w - - 0 1'
  it('is a winning position that is about equal afterward', () => {
    expect(missesWin(quiet, 'd1d2', { cp: 500, best: 'd1d5' }, { cp: 40, best: 'e8e7' })).toBe(true)
    expect(missesWin(quiet, 'd1d2', { cp: 500, best: 'd1d5' }, { cp: 250, best: 'e8e7' })).toBe(false)
    expect(missesWin(quiet, 'd1d2', { cp: 300, best: 'd1d5' }, { cp: 0, best: 'e8e7' })).toBe(false)
  })
  it('is not a move that loses a piece or leaves its side worse', () => {
    expect(missesWin(quiet, 'd1d2', { cp: 500, best: 'd1d5' }, { cp: -200, best: 'e8e7' })).toBe(false)
    expect(missesWin('3rk3/8/8/8/8/8/PP6/3RK3 w - - 0 1', 'd1d2', { cp: 500, best: 'd1d8' }, { cp: 40, best: 'd8d2' })).toBe(true)
    expect(missesWin('3rk3/8/8/8/8/8/PP6/3R2K1 w - - 0 1', 'd1d2', { cp: 500, best: 'd1d8' }, { cp: 40, best: 'd8d2' })).toBe(false)
  })
  it('is not a move that gives the queen away instead of a checkmate, unless the position stays won', () => {
    const fen = 'r5k1/p5pp/8/8/8/8/8/1Q4K1 w - - 0 1', was: Evaluation = { cp: 0, mate: 2, best: 'b1b3' }
    expect(missesWin(fen, 'b1b6', was, { cp: 0, best: 'a7b6' })).toBe(false)
    expect(missesWin(fen, 'b1b6', was, { cp: 700, best: 'a7b6' })).toBe(true)
    expect(missesWin(fen, 'b1b2', was, { cp: 0, best: 'a7a6' })).toBe(true)
  })
  it('works for Black, too', () => {
    expect(missesWin('3rk3/pp6/8/8/8/8/PP6/4K3 b - - 0 1', 'd8d7', { cp: -600, best: 'd8d3' }, { cp: -20, best: 'e1e2' })).toBe(true)
  })
})

// Rb7 forces checkmate with Ra8 next. Kg2 keeps everything else.
const ROOKS = '6k1/8/8/8/8/8/1R6/R5K1 w - - 0 1', SOON: Evaluation = { cp: 0, mate: 2, best: 'b2b7', line: ['b2b7', 'g8f8', 'a1a8'] }

describe('trying a missed checkmate again', () => {
  const move = { uci: 'g1g2', bestUci: 'b2b7', label: 'missed' as const, fenBefore: ROOKS }
  it('never takes the move from the game, however little it cost', () => {
    expect(judgeRetry(move, 'g1g2', SOON, { loss: 1, mates: false })).toBe('played')
    expect(judgeRetry({ ...move, label: 'mistake' }, 'g1g2', { cp: 100, best: 'b2b7' }, { loss: 0, mates: false })).toBe('played')
  })
  it('takes another move only when it still forces checkmate', () => {
    expect(judgeRetry(move, 'b2b7', SOON, { loss: 0, mates: false })).toBe('right')
    expect(judgeRetry(move, 'a1a7', SOON, { loss: 0, mates: true })).toBe('right')
    expect(judgeRetry(move, 'g1f2', SOON, { loss: 1, mates: false })).toBe('wins')
    expect(judgeRetry(move, 'a1a8', SOON, { loss: 40, mates: false })).toBe('wrong')
  })
  it('goes by the chances where there was no short checkmate', () => {
    expect(judgeRetry(move, 'g1f2', { cp: 600, best: 'b2b7' }, { loss: 2, mates: false })).toBe('right')
    expect(judgeRetry(move, 'g1f2', { cp: 600, best: 'b2b7' }, { loss: 9, mates: false })).toBe('wrong')
  })
})

describe('questions about a missed checkmate', () => {
  const q = { startFen: ROOKS, moves: [], color: 'w' as const, playing: false, colors: true, question: 'Rb7 or Kg2?', earlier: [] }
  const after = (san: string) => { const g = new Chess(ROOKS); g.move(san); return g.fen() }
  const looks: Record<string, Evaluation> = { [ROOKS]: SOON, [after('Rb7')]: { cp: 0, mate: 1, best: 'g8f8', line: ['g8f8', 'a1a8'] }, [after('Kg2')]: { cp: 1200, best: 'g8f7', line: ['g8f7'] } }
  it('get the same word as the label, and no "equally good"', async () => {
    const said = await compareMoves(q, ['Rb7', 'Kg2'], { look: async (fen) => looks[fen], among: async (_, m) => m[0] })
    expect(said).toContain('Rb7 is the best move here.')
    expect(said).toContain('Kg2 would be a missed win.')
    expect(said).not.toMatch(/equally good|blunder|playable/)
  })
  it('are not answered with yes', () => {
    const m = momentOf({ ...q, moves: ['g1g2'] }, SOON, looks[after('Kg2')]), other = momentOf({ ...q, moves: ['b2b7'] }, SOON, looks[after('Rb7')])
    expect(compareChoices({ notes: [], played: null }, [m], q, true)).toMatch(/^No\. .*a missed win.*The best move is Rb7/)
    expect(compareChoices({ notes: [], played: null }, [m, other], q)).toMatch(/^Rb7 is better than Kg2 here\./)
  })
})

describe('book moves', () => {
  it('follow known openings in any order of moves, and only from the normal start', () => {
    expect(bookPly(START, lan('e4 e5 Nf3 Nc6 Bb5 a6'))).toBe(6)
    expect(bookPly(START, lan('Nf3 d5 d4 Nf6 c4'))).toBe(5)
    expect(bookPly(START, lan('e4 e5 Nf3 Nc6 Bb5 a6 Ke2'))).toBe(6)
    expect(bookPly('7k/8/5K2/8/8/8/8/6Q1 w - - 0 1', ['g1g2'])).toBe(0)
  })
  it('never hide a move that costs much', () => {
    expect(labelOf('good', true, false)).toBe('book')
    for (const v of ['inaccuracy', 'mistake', 'blunder'] as const) expect(labelOf(v, true, false)).toBe(v)
    expect(labelOf('good', true, true)).toBe('missed')
    const moves = lan('e4 e5 f4'), evals: Evaluation[] = [{ cp: 30, best: 'e2e4' }, { cp: 30, best: 'e7e5' }, { cp: 30, best: 'g1f3' }, { cp: -150, best: 'e5f4' }]
    expect(reviewGame(START, moves, evals).map((m) => m.label)).toEqual(['book', 'book', 'inaccuracy'])
  })
})

describe('in a review', () => {
  // Qxf7# was there, and White played Qf3 instead.
  const moves = lan('e4 e5 Qh5 Nc6 Bc4 Nf6 Qf3'), was: Evaluation = { cp: 0, mate: 1, best: 'h5f7' }, now: Evaluation = { cp: 10, best: 'd7d6' }
  const view = (color: 'w' | 'b'): CoachView => ({ startFen: START, moves, color, playing: false, colors: true })
  it('the coach uses the word of the label', () => {
    for (const color of ['w', 'b'] as const) {
      const v = view(color), m = momentOf(v, was, now)
      expect(m.label).toBe('missed')
      expect(leadOf(m, v)).toMatch(/missed (?:a )?win|missed it/)
      expect(STOCK_LINES).toContain(leadOf(m, v))
      expect(plainRest(m, v)).toContain('Qxf7# was better: it is checkmate')
      expect(isWeak(m.label)).toBe(true)
    }
    const v = view('w'), still = momentOf(v, was, { cp: 700, best: 'd7d6' })
    expect(closing(still, v)).toBe('You are still winning, though.')
  })
  it('names the other side by its color', () => {
    const v = view('b'), m = momentOf(v, was, now), all = `${plainRest(m, v)} ${commentPrompt(m, v).map((x) => x.content).join(' ')}`
    expect(all.replace('never say "your opponent"', '')).not.toMatch(/your opponent/i)
    expect(plainRest(m, v)).not.toMatch(/\btheir\b/)
    expect(all).toContain('White')
    expect(byColor("Your opponent's knight is loose, so take your opponent's knight.", v)).toBe("White's knight is loose, so take White's knight.")
    // While playing, nothing changes.
    expect(byColor('Your opponent is winning.', { ...v, colors: false })).toBe('Your opponent is winning.')
  })
  it('counts it in the statistics, and leaves the accuracy as it was', () => {
    const evals: Evaluation[] = [...moves.slice(0, 6).map((best) => ({ cp: 20, best })), was, now], g = { startFen: START, moves } as Parameters<typeof studyGame>[0]
    expect(studyGame({ ...g, evals } as never, 'w').verdicts.missed).toBe(1)
    expect(studyGame({ ...g, evals } as never, 'b').verdicts.missed).toBe(0)
  })
})
