import { describe, expect, it } from 'vitest'
import { changesIn } from '../scripts/site-answers'

const COM = 'https://api.chess.com/pub/player/someone', ORG = 'https://lichess.org/api'
const comPgn = (o: Record<string, string | null> = {}) => Object.entries({ Event: 'Live Chess', Site: 'Chess.com', White: 'A', Black: 'B', Result: '1-0', UTCDate: '2026.12.20', UTCTime: '10:00:00', WhiteElo: '900', BlackElo: '910', TimeControl: '600', Termination: 'A won by resignation', Link: 'https://www.chess.com/game/live/1', ...o })
  .flatMap(([k, v]) => (v === null ? [] : [`[${k} "${v}"]`])).join('\n') + '\n\n1. e4 e5 1-0\n'
const comGame = (o: object = {}) => ({ rules: 'chess', rated: true, end_time: 1798000000, pgn: comPgn(), ...o })
const orgPgn = (o: Record<string, string | null> = {}) => comPgn({ Event: 'Rated rapid game', Site: 'https://lichess.org/AbCdEf12', TimeControl: '600+0', Termination: 'Normal', Link: null, ...o })
const perf = { rating: 1500, games: 20 }, stats = { last: { rating: 900 }, record: { win: 1, loss: 2, draw: 0 } }
const said = (url: string, data: unknown, status = 200) => changesIn(url, status, typeof data === 'string' ? data : JSON.stringify(data)).join('\n')

describe('what a chess site changed', () => {
  it('is nothing for the answers ChessLab knows', () => {
    expect(said(`${COM}/stats`, { chess_rapid: stats, fide: 0 })).toBe('')
    expect(said(`${COM}/games/archives`, { archives: [`${COM}/games/2026/12`] })).toBe('')
    expect(said(`${COM}/games/2026/12`, { games: [comGame(), comGame({ rules: 'chess960', pgn: undefined })] })).toBe('')
    expect(said(`${ORG}/user/someone`, { perfs: { rapid: perf, storm: { runs: 1 } } })).toBe('')
    expect(said(`${ORG}/user/someone/rating-history`, [{ name: 'Rapid', points: [[2026, 0, 5, 1400]] }, { name: 'Classical', points: [] }])).toBe('')
    expect(said(`${ORG}/games/user/someone?max=60`, orgPgn() + '\n\n' + orgPgn({ TimeControl: '14 days per move' }))).toBe('')
  })
  it('names a field that was renamed, and what is there instead', () => {
    expect(said(`${COM}/stats`, { chess_rapid: { ...stats, last: { elo: 900 } } })).toBe('Chess.com, ratings: chess_rapid.last.rating should be a number and is nothing. It now has: elo.')
    expect(said(`${COM}/stats`, { rapid: stats })).toContain('none of chess_bullet, chess_blitz, chess_rapid, chess_daily is there. It now has: rapid.')
    expect(said(`${COM}/games/archives`, { months: [] })).toContain('archives should be a list and is nothing. It now has: months.')
    expect(said(`${ORG}/user/someone`, { ratings: {} })).toContain('perfs should be an object and is nothing. It now has: ratings.')
    expect(said(`${ORG}/user/someone/rating-history`, [{ name: 'Rapid', points: [{ date: '2026-01-05', rating: 1400 }] }])).toContain('[year, month, day, rating] is missing or different in 1 of 1 points of Rapid')
  })
  it('names a PGN tag or value that reads differently', () => {
    expect(said(`${COM}/games/2026/12`, { games: [comGame({ pgn: comPgn({ WhiteElo: null, WhiteRating: '900' }) })] })).toMatch(/PGN tag WhiteElo is missing or different in 1 of 1 games\. The first has none\. It now has: .*WhiteRating/)
    expect(said(`${COM}/games/2026/12`, { games: [comGame({ end_time: 1798000000000 })] })).toContain('The field end_time is missing or different in 1 of 1 games. The first has 1798000000000.')
    expect(said(`${ORG}/games/user/someone`, orgPgn({ TimeControl: '10 min' }))).toBe('Lichess, games: The PGN tag TimeControl is missing or different in 1 of 1 games. The first has "10 min".')
  })
  it('leaves out what only a few games lack', () => {
    const games = Array.from({ length: 10 }, (_, i) => comGame(i ? {} : { pgn: comPgn({ WhiteElo: null }) }))
    expect(said(`${COM}/games/2026/12`, { games })).toBe('')
  })
  it('tells a refusal, a busy site and another format apart', () => {
    expect(said(`${COM}/stats`, '', 403)).toContain('It may now want a sign-in')
    expect(said(`${COM}/stats`, '', 429)).toContain('not a change')
    expect(said(`${COM}/stats`, '', 503)).toContain('Try again later')
    expect(said(`${COM}/stats`, '', 404)).toContain('The account is gone or the address has moved')
    expect(said(`${COM}/stats`, '<html>')).toContain('expected JSON and got something else, beginning with "<html>"')
    expect(said(`${ORG}/games/user/someone`, '{"error":"x"}')).toContain('expected games in PGN')
  })
})
