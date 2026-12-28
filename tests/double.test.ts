import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import type { GameRecord } from '@shared/api'
import { doubleMove, habitsAt, learn, levelOf, repeatsOf, timesOf, viewDouble } from '@shared/double'
import type { GameFindings, Slip } from '@shared/insights'
import { ratingHistory } from '@shared/rating'
import type { PlayedGame } from '@shared/results'

let n = 0
const game = (line: string, color: 'w' | 'b', more: Partial<GameRecord> = {}): PlayedGame => {
  const g = new Chess(), moves = line.split(' ').map((s) => g.move(s).lan)
  return { color, game: { id: `g${n++}`, createdAt: '2026-01-01T00:00:00Z', botId: 'imported', startFen: new Chess().fen(), moves, result: '1-0', ...more } as GameRecord }
}
const uci = (line: string) => { const g = new Chess(); return line ? line.split(' ').map((s) => g.move(s).lan) : [] }

describe('the double', () => {
  it('knows only the moves of the player, whatever order led to the position', () => {
    const habits = learn([game('d4 Nf6 c4 e6', 'w'), game('c4 Nf6 d4 g6 Nc3', 'w'), game('e4 e5 Nf3', 'b')])
    expect(habitsAt(habits, [])).toEqual([{ uci: 'd2d4', games: 1 }, { uci: 'c2c4', games: 1 }])
    expect(habitsAt(habits, uci('e4'))).toEqual([{ uci: 'e7e5', games: 1 }])
    expect(habitsAt(habits, uci('d4 Nf6'))).toEqual([{ uci: 'c2c4', games: 1 }])
    // The third move after c4 and d4, in the order of the other game.
    expect(habitsAt(habits, uci('d4 Nf6 c4 g6'))).toEqual([{ uci: 'b1c3', games: 1 }])
    expect(habitsAt(habits, uci('e4 e5'))).toEqual([])
  })
  it('plays each move as often as the player did, and nothing where they have never been', () => {
    const habits = learn([...Array.from({ length: 3 }, () => game('e4 e5', 'w')), game('d4 d5', 'w')])
    expect(doubleMove(habits, [], () => 0.7)).toEqual({ uci: 'e2e4', games: 3, of: 4 })
    expect(doubleMove(habits, [], () => 0.8)).toEqual({ uci: 'd2d4', games: 1, of: 4 })
    expect(doubleMove(habits, uci('e4 e5'))).toBeNull()
  })
  it('keeps up with the player: only the latest times count', () => {
    const habits = learn([...Array.from({ length: 20 }, () => game('d4', 'w')), ...Array.from({ length: 30 }, () => game('e4', 'w'))])
    expect(habitsAt(habits, [])).toEqual([{ uci: 'd2d4', games: 20 }])
    expect(timesOf({ games: 20, of: 20 })).toBe('all of the last 20 times')
  })
  it('leaves out a move that this order of moves does not allow', () => {
    // The same pieces, but here the king has already moved.
    const habits = learn([game('e4 e5 Nf3 Nf6 Be2 Be7 a3 a6 O-O', 'w')])
    const moved = uci('e4 e5 Nf3 Nf6 Be2 Be7 a3 a6')
    expect(doubleMove(habits, moved)?.uci).toBe('e1g1')
    const lost = uci('e4 e5 Nf3 Nf6 Be2 Be7 Kf1 a6 Ke1 Kf8 a3 Ke8')
    expect(habitsAt(habits, lost)).toHaveLength(1)
    expect(doubleMove(habits, lost)).toBeNull()
  })
  it('lists the mistakes it still makes, and leaves out the ones the player has mostly given up', () => {
    const bad = 'e4 e5 Qh5 Nc6 Qxe5', good = 'e4 e5 Qh5 Nc6 Bc4'
    const slip = { ply: 4, loss: 40, san: 'Qxe5+', uci: 'h5e5', what: 'This let your opponent take your queen on e5.', bestSan: 'Bc4', fen: (() => { const g = new Chess(); for (const s of ['e4', 'e5', 'Qh5', 'Nc6']) g.move(s); return g.fen() })() } as Slip
    const with_ = (g: PlayedGame) => ({ ...g, found: { slips: [slip] } as unknown as GameFindings })
    const twice = [with_(game(bad, 'w')), with_(game(bad, 'w')), game(good, 'w')]
    expect(repeatsOf(learn(twice), twice)).toMatchObject([{ color: 'w', games: 2, of: 3, moves: uci('e4 e5 Qh5 Nc6') }])
    const once = [game(good, 'w'), game(good, 'w'), game(good, 'w'), with_(game(bad, 'w'))]
    expect(repeatsOf(learn(once), once)).toEqual([])
  })
  it('takes its strength from ChessLab, or from a chess site for someone new here', () => {
    const at = (site: 'lichess' | 'chesscom', rating: number) => [game('e4', 'b', { imported: { site, whiteRating: 900, blackRating: rating } })]
    expect(levelOf(at('chesscom', 1450), [])).toEqual({ rating: 1450, from: 'your latest Chess.com rating' })
    expect(levelOf(at('lichess', 1450), [])).toEqual({ rating: 1300, from: 'your latest Lichess rating' })
    expect(levelOf(at('lichess', 2000), []).rating).toBe(1700)
    const placed = JSON.stringify({ at: '2026-01-01T00:00:00Z', rating: 800, puzzleRating: 800, known: [], missed: [] })
    expect(levelOf(at('lichess', 2000), [], placed)).toEqual({ rating: 800, from: 'your ChessLab rating' })
  })
  it('says how many games are missing, and is never rated', () => {
    const games = [game('e4 e5', 'w'), game('e4 c5', 'w')]
    expect(viewDouble(learn(games), games, [])).toMatchObject({ games: 2, missing: 8, unreviewed: 2 })
    const played = { result: '1-0', playerColor: 'w' as const, botRating: 1500, createdAt: '2026-01-01', assisted: false, moves: ['e2e4', 'e7e5'] }
    expect(ratingHistory([{ ...played, botId: 'double' }])).toHaveLength(1)
    expect(ratingHistory([{ ...played, botId: 'maia' }])).toHaveLength(2)
  })
})
