import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ChessSites, importGames, undoImport } from '../src/main/chess-sites'
import { Store } from '../src/main/store'
import { Trainer } from '../src/main/practice'
import { buildGoals } from '@shared/goals'
import { fromPgn, readText, splitPgn, toPgn } from '@shared/pgn'
import { ratingHistory } from '@shared/rating'
import { chesscomRatings, historyFromGames, lichessHistory, lichessRatings, mainRating, paceOf } from '@shared/sites'

const MATE = '1. f3 e5 2. a3 a6 3. g4 Qh4# 0-1'
// Made-up games by made-up players, shaped like the files the sites give out.
const chesscom = (o: { white?: string; black?: string; moves?: string; day?: string; end?: string; elo?: number } = {}) => `[Event "Live Chess"]
[Site "Chess.com"]
[Date "${o.day ?? '2026.12.20'}"]
[Round "-"]
[White "${o.white ?? 'PawnStormer'}"]
[Black "${o.black ?? 'QuietKnight'}"]
[Result "0-1"]
[WhiteElo "${o.elo ?? 512}"]
[BlackElo "498"]
[TimeControl "900+10"]
[EndTime "4:25:49 GMT+0000"]
[Termination "${o.end ?? 'QuietKnight won by checkmate'}"]

${o.moves ?? MATE}
`
const lichess = (id: string, time: string, moves = '1. e4 { [%eval 0.2] [%clk 0:10:00] } 1... c5 { [%clk 0:09:58] } 2. Nf3 (2. c3 d5) 2... d6 0-1') => `[Event "Rated rapid game"]
[Site "https://lichess.org/${id}"]
[Date "2026.12.21"]
[White "OtherOne"]
[Black "quiet_k"]
[Result "0-1"]
[UTCDate "2026.12.21"]
[UTCTime "${time}"]
[WhiteElo "1500"]
[BlackElo "1480"]
[Variant "Standard"]
[TimeControl "600+0"]
[Termination "Time forfeit"]

${moves}


`
const ids = { id: 'x', stamp: '2026-12-28T00:00:00.000Z' }

describe('reading games from other sites', () => {
  it('keeps everything a Chess.com file says', () => {
    const g = fromPgn(chesscom({ moves: MATE }), ids)
    expect(g).toMatchObject({ botId: 'imported', botName: 'PawnStormer vs. QuietKnight', ending: 'Checkmate', clock: { minutes: 15, increment: 10 }, assisted: true, botRating: null, imported: { site: 'chesscom', whiteRating: 512, blackRating: 498, pace: 'Rapid' } })
    expect(new Date(g.createdAt).toDateString()).toBe('Sun Dec 20 2026')
  })
  it('reads games with unusual notes, moves and starting positions', () => {
    const H = '[White "A"]\n[Black "B"]\n[Result "1-0"]\n', four = 'e2e4 e7e5 g1f3 b8c6'
    const read = (moves: string, more = '') => { const parts = splitPgn(`${H}${more}\n${moves}`); expect(parts, moves).toHaveLength(1); return fromPgn(parts[0], ids) }
    for (const moves of [
      '1. e4 $1 e5 $6 {a (note) [%cal Ge2e4] [%eval 0.3]} 2. Nf3!? (2. f4 exf4 (2... d5 3. exd5) 3. Nf3) Nc6 1-0',
      '1. e4 ; the best (really {odd\ne5 2. Nf3 Nc6 1-0', '% from a program {\n1. e4 e5 2. Nf3 Nc6 1-0', '1. e4 e5\n\n2. Nf3 Nc6\n\n1-0', 'e4 e5 Nf3 Nc6 1-0', '1. e2e4 e7e5 2. Ng1-f3 Nb8-c6 1-0',
      '1. e4 (1. -- e5) e5 2. Nf3 Nc6 1-0', '1. e4 {see\n[Event "Another game"]\nfor more} e5 2. Nf3 Nc6 1-0', '1. e4 e5 2. ♘f3 ♞c6 1-0', '(1. d4 d5) 1. e4 e5 2. Nf3 Nc6 1-0'
    ]) expect(read(moves).moves.join(' '), moves).toBe(four)
    expect(read('1. e4 a6 2. e5 d5 3. exd6 e.p. cxd6 1-0').moves).toContain('e5d6')
    expect(read('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. 0–0 Nf6 1-0').moves).toContain('e1g1')
    const from = (fen: string, moves: string) => read(moves, `[SetUp "1"]\n[FEN "${fen}"]\n`)
    expect(from('4k3/8/8/8/8/8/4p3/K7 b - - 0 40', '40... e1=Q+ 41. Ka2 Qe2+ 1-0')).toMatchObject({ startFen: '4k3/8/8/8/8/8/4p3/K7 b - - 0 40', moves: ['e2e1q', 'a1a2', 'e1e2'] })
    expect(from('4k3/8/8/8/8/8/4P3/4K3 w - -', '1. e4 Ke7 1-0').startFen).toBe('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1')
    for (const [fen, moves] of [['8/8/8/8/8/8/8/8 w - - 0 1', '1. e4 1-0'], ['4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', '1. e4 -- 2. e5 1-0']]) expect(() => from(fen, moves)).toThrow('could not read')
  })
  it('does not lose the games after a comment that was never closed', () => {
    const text = '[White "A"]\n[Black "B"]\n\n1. e4 {oops e5\n\n[White "C"]\n[Black "D"]\n\n1. d4 d5 *\n'
    expect(splitPgn(text).map((p) => fromPgn(p, ids).botName)).toEqual(['A vs. B', 'C vs. D'])
  })
  it('reads promotions, on both sides', () => {
    const g = fromPgn('[Result "1/2-1/2"]\n\n1. h4 g5 2. hxg5 h6 3. gxh6 a5 4. h7 a4 5. hxg8=Q a3 6. Qg3 axb2 7. Qg4 bxa1=N *', ids)
    expect(g.moves).toEqual(expect.arrayContaining(['h7g8q', 'b2a1n']))
    expect(g.ending).toBe('Draw')
  })
  it('reads Lichess clocks, comments, links and exact times', () => {
    const g = fromPgn(lichess('AbCdEf12', '09:08:07'), ids)
    expect(g).toMatchObject({ createdAt: '2026-12-21T09:08:07.000Z', ending: 'Out of time', moves: ['e2e4', 'c7c5', 'g1f3', 'd7d6'], imported: { site: 'lichess', url: 'https://lichess.org/AbCdEf12', pace: 'Rapid' } })
    expect(toPgn(g)).toContain('[Site "https://lichess.org/AbCdEf12"]')
  })
  it('says how games ended in its own words', () => {
    const end = (said: string) => fromPgn(chesscom({ moves: '1. e4 e5 0-1', end: said }), ids).ending
    expect(['QuietKnight won by resignation', 'QuietKnight won on time', 'QuietKnight won - game abandoned'].map(end)).toEqual(['PawnStormer resigned', 'Out of time', 'PawnStormer left the game'])
  })
  it('reads older text files and names that hold the separator', () => {
    expect(readText(new Uint8Array([0x4a, 0xf6, 0x72, 0x67]))).toBe('Jörg')
    expect(fromPgn(chesscom({ white: 'A vs. B', moves: '1. e4 *' }), ids).botName).toBe('A vs B vs. QuietKnight')
  })
  it('knows the pace of a game', () => {
    expect([paceOf('60', 'chesscom'), paceOf('180+2', 'chesscom'), paceOf('600', 'chesscom'), paceOf('1/86400', 'chesscom'), paceOf('1800', 'lichess'), paceOf('-', 'lichess'), paceOf('14 days per move', 'lichess'), paceOf('1 day per move', 'lichess'), paceOf('?', 'pgn')]).toEqual(['Bullet', 'Blitz', 'Rapid', 'Daily', 'Classical', 'Daily', 'Daily', 'Daily', undefined])
  })
})

describe('importing', () => {
  it('skips copies, variants and broken games, and keeps the rest', async () => {
    const store = new Store(':memory:')
    const file = [chesscom(), lichess('AbCdEf12', '09:08:07'), chesscom({ moves: '1. e4 Ke4 0-1', white: 'Broken' }), '[White "A"]\n[Variant "Chess960"]\n\n1. e4 *\n'].join('\n')
    const r = await importGames(store, splitPgn(file))
    expect([r.ids.length, r.duplicateIds.length, r.variants, r.failed.length]).toEqual([2, 0, 1, 1])
    const again = await importGames(store, splitPgn(file))
    expect([again.ids.length, again.duplicateIds.length]).toEqual([0, 2])
    await expect(importGames(store, splitPgn('hello there'))).rejects.toThrow('could not read')
    await expect(importGames(store, [])).rejects.toThrow('no games')
  })
  it('works out the side from a picked name, an account, or the person', async () => {
    const store = new Store(':memory:')
    await importGames(store, [chesscom({ moves: MATE }), lichess('AbCdEf12', '09:08:07')])
    const sides = () => store.ownGames().map((g) => g.side)
    expect(sides()).toEqual([null, null])
    expect(new Trainer(store, () => []).report().names).toHaveLength(4)
    store.saveAccount({ site: 'lichess', username: 'Quiet_K', from: null, through: null, checkedAt: null, ratings: [], history: [] })
    expect(sides()).toEqual(['b', null])
    store.setSetting('playerName', 'someone\npawnstormer')
    expect(sides()).toEqual(['b', 'w'])
    const g = store.ownGames()[1]
    store.saveGame({ ...store.game(g.id)!, imported: { ...g.imported!, chosen: 'b' } })
    expect(store.ownGames()[1]).toMatchObject({ side: 'b', playerColor: 'b' })
  })
  it('counts toward weaknesses, but not toward the rating or the daily goals', async () => {
    const store = new Store(':memory:')
    store.setSetting('playerName', 'QuietKnight')
    await importGames(store, [chesscom({ moves: MATE })])
    const games = store.ownGames()
    expect(new Trainer(store, () => []).report().unstudied).toEqual([games[0].id])
    expect(ratingHistory(games)).toHaveLength(1)
    expect(buildGoals({ now: new Date(), games, answers: [], puzzlesSolved: 0, openingsLearned: 0, best: {}, courses: [] }).today.map((g) => g.done)).toEqual([0, 0, 0])
  })
  it('fills in details of games imported by older versions, and keeps their analysis', async () => {
    const store = new Store(':memory:')
    const { imported: _i, ...old } = fromPgn(chesscom({ moves: MATE }), ids)
    store.saveGame({ ...old, evals: [] })
    await importGames(store, [chesscom({ moves: MATE })])
    expect(store.games()).toMatchObject([{ id: 'x', evals: [], imported: { site: 'chesscom' } }])
  })
})

describe('ratings on other sites', () => {
  it('are read from what the sites send', () => {
    const rapid = { last: { rating: 512 }, best: { rating: 640 }, record: { win: 5, loss: 6, draw: 1 } }
    expect(chesscomRatings({ chess_rapid: rapid, chess960_daily: rapid, fide: 0 })).toEqual([{ pace: 'Rapid', rating: 512, best: 640, games: 12 }])
    expect(chesscomRatings('nonsense')).toEqual([])
    const user = { perfs: { blitz: { games: 3, rating: 1500, prov: true }, rapid: { games: 40, rating: 1480 }, classical: { games: 0, rating: 1500 } } }
    const ratings = lichessRatings(user)
    expect(ratings.map((r) => [r.pace, !!r.rough])).toEqual([['Blitz', true], ['Rapid', false]])
    expect(mainRating({ site: 'lichess', username: 'x', from: null, through: null, checkedAt: null, ratings, history: [] })?.pace).toBe('Rapid')
    expect(lichessHistory([{ name: 'Rapid', points: [[2026, 0, 5, 1400], [2026, 11, 1, 1480], ['x']] }, { name: 'Atomic', points: [[2026, 0, 5, 1]] }])).toEqual([{ pace: 'Rapid', points: [['2026-01-05', 1400], ['2026-12-01', 1480]] }])
  })
  it('can be followed through the imported games', () => {
    const g = (day: string, elo: number) => ({ ...fromPgn(chesscom({ day, elo }), ids), side: 'w' as const })
    expect(historyFromGames([g('2026.12.20', 530), g('2026.12.18', 512)], 'chesscom')).toEqual([{ pace: 'Rapid', points: [['2026-12-18', 512], ['2026-12-20', 530]] }])
  })
})

describe('chess sites', () => {
  const now = Date.parse('2026-12-28T00:00:00Z')
  const json = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status })
  const at = (iso: string) => Date.parse(iso) / 1000
  const game = (day: string, moves: string, rules = 'chess') => ({ rules, end_time: at(`${day}T12:00:00Z`), pgn: chesscom({ moves, day: day.replaceAll('-', '.') }) })
  const pages: Record<string, () => Response> = {
    '/pub/player/quietknight/stats': () => json({ chess_rapid: { last: { rating: 498 }, record: { win: 9, loss: 9, draw: 0 } } }),
    '/pub/player/quietknight/games/archives': () => json({ archives: ['2026/08', '2026/11', '2026/12'].map((m) => `https://api.chess.com/pub/player/quietknight/games/${m}`) }),
    '/pub/player/quietknight/games/2026/11': () => json({ games: [game('2026-11-02', '1. e4 e5 0-1'), game('2026-11-29', '1. d4 d5 0-1')] }),
    '/pub/player/quietknight/games/2026/12': () => json({ games: [game('2026-12-20', '1. c4 e5 0-1', 'chess960'), game('2026-12-20', '1. c4 e5 0-1')] })
  }
  const setup = (answer: (path: string, init: RequestInit) => Response | Promise<Response>, patience = 1000) => {
    const store = new Store(':memory:')
    const asked: string[] = []
    let clock = now
    const sites = new ChessSites(() => store, async (url, init) => { asked.push(url); return answer(new URL(url).pathname, init) }, undefined, () => clock, patience)
    const get = (site: 'chesscom' | 'lichess', name: string, days = 30) => sites.once((s) => sites.fetch(site, name, days, () => {}, s))
    return { store, asked, sites, get, wait: (ms: number) => { clock += ms } }
  }
  const usual = (path: string) => pages[path]?.() ?? json({}, 404)
  afterEach(() => vi.restoreAllMocks())

  it('get recent Chess.com games and ratings, then only newer ones', async () => {
    const seen: RequestInit[] = []
    const t = setup((p, init) => { seen.push(init); return usual(p) })
    const r = await t.get('chesscom', 'QuietKnight')
    expect([r.ids.length, r.variants, r.problem]).toEqual([2, 1, undefined])
    expect(t.asked.every((u) => u.startsWith('https://api.chess.com/pub/player/quietknight/'))).toBe(true)
    expect(seen.every((i) => JSON.stringify(i.headers) === '{"User-Agent":"ChessLab","Accept":"application/json"}' && i.credentials === 'omit' && !i.body)).toBe(true)
    expect(t.store.accounts()).toMatchObject([{ username: 'QuietKnight', through: now, ratings: [{ pace: 'Rapid', rating: 498 }] }])
    expect(t.store.ownGames().map((g) => g.side)).toEqual(['b', 'b'])
    // Newest first, so that the button to review the newest is right.
    expect(t.store.game(r.ids[0])!.moves[0]).toBe('c2c4')
    t.asked.length = 0
    t.wait(1000)
    expect((await t.get('chesscom', 'quietknight', 20)).ids).toEqual([])
    expect(t.asked.filter((u) => /games\/2026/.test(u))).toEqual(['https://api.chess.com/pub/player/quietknight/games/2026/12'])
    // Going further back asks for the older months again.
    expect(await t.get('chesscom', 'quietknight', 90)).toMatchObject({ duplicateIds: { length: 2 }, ids: [expect.any(String)] })
  })
  it('bring games back after an import was undone', async () => {
    const t = setup(usual)
    const { ids } = await t.get('chesscom', 'quietknight')
    t.store.saveGame({ ...t.store.game(ids[0])!, id: 'played', botId: 'pip' })
    undoImport(t.store, [...ids, 'played', 'gone'])
    expect(t.store.games().map((g) => g.id)).toEqual(['played'])
    expect((await t.get('chesscom', 'quietknight', 20)).ids).toHaveLength(1)
    expect((await t.get('chesscom', 'quietknight')).ids).toHaveLength(1)
  })
  it('explain an unknown name, a busy site, and no connection', async () => {
    const t = setup(() => json({}, 404))
    await expect(t.get('chesscom', 'nobody')).rejects.toThrow('no player with that username')
    expect(t.store.accounts()).toEqual([])
    await expect(t.get('lichess', '../../x')).rejects.toThrow('only letters')
    const off = setup(() => { throw new TypeError('net::ERR_INTERNET_DISCONNECTED') })
    await expect(off.get('lichess', 'quiet_k')).rejects.toThrow('Check your internet connection')
    const busy = setup(() => json({}, 429))
    await expect(busy.get('lichess', 'quiet_k')).rejects.toThrow('slow down')
    await expect(busy.get('lichess', 'quiet_k')).rejects.toThrow('slow down')
    // It really does leave the site alone for a while.
    expect(busy.asked).toHaveLength(1)
    const odd = setup(() => new Response('<html>'))
    await expect(odd.get('chesscom', 'quietknight')).rejects.toThrow('could not read')
    const slow = setup((_p, init) => new Promise((_, no) => init.signal!.addEventListener('abort', () => no(new Error('aborted')))), 20)
    await expect(slow.get('chesscom', 'quietknight')).rejects.toThrow('too long')
  })
  // Found on the real sites.
  it('say that the connection was lost when it goes in the middle of an answer', async () => {
    const cut = () => new Response(new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('{"chess_')) }, pull(c) { c.error(new TypeError('net::ERR_CONNECTION_RESET')) } }))
    await expect(setup(cut).get('chesscom', 'quietknight')).rejects.toThrow('The connection to Chess.com was lost')
    await expect(setup(cut).get('lichess', 'quiet_k')).rejects.toThrow('The connection to Lichess was lost')
  })
  it('know which Chess.com games were unrated, also in games that are here already', async () => {
    const unrated = (p: string) => (p.endsWith('2026/12') ? json({ games: [{ ...game('2026-12-20', '1. c4 e5 0-1'), rated: false }, { ...game('2026-12-21', '1. e4 e5 0-1'), rated: true }] }) : usual(p))
    const t = setup(unrated)
    await t.get('chesscom', 'quietknight', 20)
    const flags = () => t.store.games().map((g) => g.imported!.rated)
    expect(flags()).toEqual([undefined, false])
    // As an older version left it, with a side the person chose.
    const old = t.store.games()[1]
    const { rated: _r, ...before } = old.imported!
    t.store.saveGame({ ...old, imported: { ...before, chosen: 'w' } })
    t.store.saveAccount({ ...t.store.accounts()[0], from: null, through: null })
    await t.get('chesscom', 'quietknight', 20)
    expect(flags()).toEqual([undefined, false])
    expect(t.store.games()[1].imported!.chosen).toBe('w')
  })
  it('leave nothing in the cache of the browser', async () => {
    const how: unknown[] = []
    await setup((p, init) => { how.push(init.cache); return usual(p) }).get('chesscom', 'quietknight', 60)
    expect(new Set(how)).toEqual(new Set(['no-store']))
  })
  it('take a player without games as someone with nothing new', async () => {
    const t = setup((p) => (p.includes('/api/games/') ? new Response('') : p.endsWith('rating-history') ? json([]) : json({ id: 'quiet_k', perfs: { blitz: { games: 0, rating: 1500, prov: true } } })))
    expect(await t.get('lichess', 'quiet_k')).toEqual({ ids: [], duplicateIds: [], failed: [], variants: 0 })
    expect(t.store.accounts()[0].ratings).toEqual([])
    const c = setup((p) => json(p.endsWith('/stats') ? {} : { archives: [] }))
    expect(await c.get('chesscom', 'quietknight')).toEqual({ ids: [], duplicateIds: [], failed: [], variants: 0 })
  })
  it('keep what came through when a download stops halfway', async () => {
    let down = true
    const t = setup((p) => (down && p.endsWith('2026/12') ? json({}, 500) : usual(p)))
    expect(await t.get('chesscom', 'quietknight', 60)).toMatchObject({ ids: [expect.any(String), expect.any(String)], problem: expect.stringContaining('not answering') })
    expect(t.store.accounts()[0].through).toBe(Date.parse('2026-11-29T12:00:00Z'))
    down = false
    expect((await t.get('chesscom', 'quietknight', 60)).ids).toHaveLength(1)
  })
  it('read a Lichess stream cut anywhere, and can be stopped', async () => {
    const body = lichess('aaaaaaa1', '01:00:00') + lichess('aaaaaaa2', '02:00:00', '1. d4 d5 0-1') + lichess('aaaaaaa3', '03:00:00', '1. c4 e5 0-1')
    let started = () => {}
    let endless = false
    const t = setup((p) => {
      if (p === '/api/user/quiet_k') return json({ perfs: { rapid: { games: 12, rating: 1480 } } })
      if (p.endsWith('rating-history')) return json([])
      const bytes = new TextEncoder().encode(body)
      return new Response(new ReadableStream({ start(c) { for (let i = 0; i < bytes.length; i += 97) c.enqueue(bytes.slice(i, i + 97)); if (endless) started(); else c.close() } }))
    })
    expect(await t.get('lichess', 'quiet_k')).toMatchObject({ ids: { length: 3 }, failed: [] })
    expect(t.store.ownGames().map((g) => g.createdAt.slice(11, 13))).toEqual(['03', '02', '01'])
    expect(new URL(t.asked[2]).searchParams.get('max')).toBe('1000')

    endless = true
    started = () => setTimeout(() => t.sites.cancel(), 30)
    expect((await t.get('lichess', 'quiet_k')).problem).toContain('You stopped')
  })
  it('get past a week with more Lichess games than come at once', async () => {
    // Eight games within an hour, and only three come at a time.
    const all = Array.from({ length: 8 }, (_, i) => ({ at: Date.parse(`2026-12-21T01:0${i}:00Z`), pgn: lichess(`bbbbbbb${i}`, `01:0${i}:00`, `1. ${['e4', 'd4', 'c4', 'Nf3', 'g3', 'b3', 'f4', 'Nc3'][i]} e5 0-1`) }))
    const store = new Store(':memory:'), asked: number[] = []
    const sites = new ChessSites(() => store, async (url) => {
      const u = new URL(url)
      if (!u.pathname.startsWith('/api/games')) return json(u.pathname.endsWith('rating-history') ? [] : { perfs: {} })
      const since = Number(u.searchParams.get('since')), max = Number(u.searchParams.get('max'))
      asked.push(since)
      return new Response(all.filter((g) => g.at >= since).slice(0, max).map((g) => g.pgn).join(''))
    }, undefined, () => now, 1000, undefined, 3)
    const counts: number[] = []
    for (let i = 0; i < 6; i++) {
      const r = await sites.once((s) => sites.fetch('lichess', 'quiet_k', 30, () => {}, s))
      counts.push(store.ownGames().length)
      if (!r.more) break
    }
    expect(counts.at(-1)).toBe(8)
    // Every import that said there is more brought something new.
    expect(new Set(counts.slice(0, -1)).size).toBe(counts.length - 1)
  })
  it('stop reading an answer that never ends', async () => {
    let sent = 0
    const endless = () => new Response(new ReadableStream({ pull(c) { sent++; c.enqueue(new Uint8Array(1_000_000).fill(32)) } }))
    await expect(setup(endless).get('chesscom', 'quietknight')).rejects.toThrow('far more')
    const t = setup((p) => (p.endsWith('rating-history') ? json([]) : p.startsWith('/api/user') ? json({ perfs: {} }) : endless()))
    expect(JSON.stringify(await t.get('lichess', 'quiet_k').catch((e: Error) => e.message))).toContain('far more')
    expect(sent).toBeLessThan(80)
  })
  // Two games end at the same second, because a stop between them is the easiest place to lose one.
  const month = ['1. e4 e5 0-1', '1. d4 d5 0-1', '1. c4 e5 0-1', '1. Nf3 d5 0-1'].map((m, i) => game(['2026-12-05', '2026-12-10', '2026-12-10', '2026-12-20'][i], m))
  const monthly = (path: string) => (path.endsWith('2026/12') ? json({ games: month }) : path.endsWith('2026/11') ? json({ games: [] }) : usual(path))
  const stream = ['aaaaaaa1', 'aaaaaaa2', 'aaaaaaa3', 'aaaaaaa4'].map((id, i) => lichess(id, ['01:00:00', '02:00:00', '02:00:00', '03:00:00'][i], ['1. e4 c5 0-1', '1. d4 d5 0-1', '1. c4 e5 0-1', '1. Nf3 d5 0-1'][i])).join('')
  const flow = (path: string) => (path.startsWith('/api/games') ? new Response(stream) : json(path.endsWith('rating-history') ? [] : { perfs: {} }))
  const openings = (s: Store) => s.ownGames().map((g) => g.moves[0]).sort()
  it.each([['chesscom', 'quietknight', monthly], ['lichess', 'quiet_k', flow]] as const)('have no missing or duplicate games when a %s import is stopped after any game and tried again', async (site, name, answer) => {
    for (let stopAt = 1; stopAt <= 4; stopAt++) {
      const t = setup(answer)
      const first = await t.sites.once((s) => t.sites.fetch(site, name, 30, (n) => { if (n === stopAt) t.sites.cancel() }, s))
      expect(first.ids.length, `stopped after ${stopAt}`).toBeGreaterThanOrEqual(stopAt)
      t.wait(5000)
      await t.get(site, name)
      expect(openings(t.store), `stopped after ${stopAt}`).toEqual(['c2c4', 'd2d4', 'e2e4', 'g1f3'])
      t.wait(5000)
      expect((await t.get(site, name)).ids).toEqual([])
    }
  })
  it('go on where they were when ChessLab was closed in the middle', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'chesslab-import-')), file = join(dir, 'x.sqlite')
    let clock = now
    const run = async (store: Store, onGame: (n: number) => void) => { const sites = new ChessSites(() => store, async (u) => monthly(new URL(u).pathname), undefined, () => (clock += 1000)); return sites.once((s) => sites.fetch('chesscom', 'quietknight', 30, onGame, s)) }
    const before = new Store(file)
    // The data is closed under the import, as when the window goes away.
    await expect(run(before, (n) => { if (n === 2) before.close() })).rejects.toThrow()
    const after = new Store(file)
    try {
      expect(after.ownGames()).toHaveLength(2)
      await run(after, () => {})
      expect(openings(after)).toEqual(['c2c4', 'd2d4', 'e2e4', 'g1f3'])
    } finally { after.close(); rmSync(dir, { recursive: true, force: true }) }
  })
  it('do not double games that also came from a file', async () => {
    const t = setup(monthly)
    await importGames(t.store, month.slice(0, 2).map((g) => g.pgn), () => {})
    expect(await t.get('chesscom', 'quietknight')).toMatchObject({ ids: { length: 2 }, duplicateIds: { length: 2 } })
    expect(openings(t.store)).toHaveLength(4)
  })
  it('run one at a time', async () => {
    const t = setup(usual)
    const first = t.get('chesscom', 'quietknight')
    await expect(t.get('chesscom', 'quietknight')).rejects.toThrow('still importing')
    await first
  })
})
