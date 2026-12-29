import { describe, expect, it } from 'vitest'
import { doubleMove, learn, rivalBot, rivalGames, viewRival } from '@shared/double'
import { splitPgn } from '@shared/pgn'
import { neverRated } from '@shared/rating'
import { ChessSites } from '../src/main/chess-sites'
import { cleared, readBackup, writeBackup } from '../src/main/backup'
import { fetchRival, makeRival, playersIn, readApart } from '../src/main/rivals'
import { Store } from '../src/main/store'

// Players and games here are made up.
const now = Date.parse('2026-12-28T12:00:00Z')
const pgn = (i: number, moves: string, white = 'BoldRook', black = `Foe${i}`, elo = 1450) => {
  const t = new Date(now - 86_400_000 * 20 + i * 1_200_000).toISOString()
  return `[Event "Rated game"]\n[Site "https://lichess.org/x${String(i).padStart(7, '0')}"]\n[White "${white}"]\n[Black "${black}"]\n[Result "1-0"]\n[UTCDate "${t.slice(0, 10).replaceAll('-', '.')}"]\n[UTCTime "${t.slice(11, 19)}"]\n[WhiteElo "${elo}"]\n[BlackElo "${elo}"]\n\n${moves} 1-0\n\n`
}
const json = (x: unknown) => new Response(JSON.stringify(x))
/** A stand-in for Lichess, which gives the oldest games first and at most 1000. */
const lichess = (count: number, asked: string[] = []) => async (u: string) => {
  asked.push(u)
  const url = new URL(u)
  if (url.pathname.includes('rating-history')) return json([])
  if (url.pathname.includes('/api/user/')) return json({ perfs: {} })
  const since = Number(url.searchParams.get('since'))
  const all = Array.from({ length: count }, (_, i) => i).filter((i) => now - 86_400_000 * 20 + i * 1_200_000 >= since)
  return new Response(all.slice(0, 1000).map((i) => pgn(i, i < 1000 ? '1. e4 e5' : '1. d4 d5')).join(''))
}

describe('copying another player', () => {
  it('learns from their public games, sends only the username, and leaves the games of the person alone', async () => {
    const store = new Store(':memory:'), asked: string[] = []
    const sites = new ChessSites(() => store, lichess(12, asked), undefined, () => now)
    const { rival, problem } = await sites.once((s) => fetchRival(sites, store, 'lichess', 'boldrook', 30, () => {}, s, new Date(now)))
    expect(problem).toBeUndefined()
    expect(rival).toMatchObject({ name: 'BoldRook', site: 'lichess' })
    expect(rival.games).toHaveLength(12)
    expect(asked.every((u) => u.startsWith('https://lichess.org/api/') && u.includes('/boldrook'))).toBe(true)
    expect([store.games(), store.accounts(), store.rivals()]).toEqual([[], [], []])
    expect(viewRival(rival)).toMatchObject({ games: 12, missing: 0, rating: 1300, from: 'their latest Lichess rating' })
    expect(doubleMove(learn(rivalGames(rival)), [])).toEqual({ uci: 'e2e4', games: 12, of: 12 })
    expect(neverRated(rivalBot(rival).id)).toBe(true)
    // Asking again brings the same opponent up to date.
    store.saveRival(rival)
    const again = await sites.once((s) => fetchRival(sites, store, 'lichess', 'BOLDROOK', 30, () => {}, s))
    expect(again.rival.id).toBe(rival.id)
  })
  it('gets to the newest games of somebody who plays a lot', async () => {
    const store = new Store(':memory:'), sites = new ChessSites(() => store, lichess(1100), undefined, () => now)
    const { rival } = await sites.once((s) => fetchRival(sites, store, 'lichess', 'boldrook', 30, () => {}, s))
    expect(rival.games).toHaveLength(1100)
    expect(rival.games[0].moves[0]).toBe('d2d4')
  })
  it('says when a player is stronger than a copy can be', async () => {
    const from = async (elo: number) => viewRival(makeRival('BoldRook', 'chesscom', (await readApart(splitPgn(Array.from({ length: 10 }, (_, i) => pgn(i, '1. e4 e5', 'BoldRook', `Foe${i}`, elo)).join('').replaceAll('https://lichess.org/x', 'https://www.chess.com/game/live/')), () => {})), [], new Date(now)))
    expect(await from(3335)).toMatchObject({ rating: 3000, from: 'their latest Chess.com rating, though a copy cannot be as strong as that' })
    expect(await from(2810)).toMatchObject({ rating: 2800, from: 'their latest Chess.com rating' })
  })
  it('says when there are too few games to copy', async () => {
    const store = new Store(':memory:'), sites = new ChessSites(() => store, lichess(3), undefined, () => now)
    await expect(sites.once((s) => fetchRival(sites, store, 'lichess', 'boldrook', 30, () => {}, s))).rejects.toThrow('There are only 3 games by boldrook in that. A copy needs at least 10. Try looking further back.')
  })
  it('reads a file with games of several players, with both colors', async () => {
    const games = await readApart(splitPgn(Array.from({ length: 12 }, (_, i) => (i % 2 ? pgn(i, '1. e4 c5', `Foe${i}`, 'BoldRook') : pgn(i, '1. c4 e5'))).join('')), () => {})
    expect(playersIn(games)[0]).toEqual({ name: 'BoldRook', games: 12 })
    const r = makeRival('BoldRook', 'pgn', games, [], new Date(now)), habits = learn(rivalGames(r))
    expect(doubleMove(habits, [])?.uci).toBe('c2c4')
    expect(doubleMove(habits, ['e2e4'])?.uci).toBe('c7c5')
  })
  it('is in backups, stays when only progress is cleared, and goes with everything', async () => {
    const store = new Store(':memory:')
    store.saveRival(makeRival('BoldRook', 'pgn', await readApart(splitPgn(Array.from({ length: 10 }, (_, i) => pgn(i, '1. e4 e5')).join('')), () => {}), [], new Date(now)))
    const { data } = readBackup(writeBackup(store.dump(), new Date(now)), () => true), to = new Store(':memory:')
    to.load(data)
    expect(to.rivals()).toEqual(store.rivals())
    expect(cleared(data, 'progress', new Date(now)).rivals).toHaveLength(1)
    expect(cleared(data, 'everything', new Date(now)).rivals).toEqual([])
    const { rivals: _r, ...older } = store.dump()
    expect(readBackup(writeBackup(older as never, new Date(now)), () => true).data.rivals).toEqual([])
    to.deleteRival(to.rivals()[0].id)
    expect(to.rivals()).toEqual([])
  })
})
