import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import type { GameRecord } from '@shared/api'
import type { CustomBot } from '@shared/bots'
import { cleared, isLocked, lockBackup, mayReturn, modelsToChoose, newServers, readBackup, settingsFrom, startOf, unlockBackup, writeBackup } from '../src/main/backup'
import { Trainer } from '../src/main/practice'
import { Store } from '../src/main/store'

const game: GameRecord = {
  id: 'g', createdAt: '2026-12-27T10:00:00Z', updatedAt: '', botId: 'pip', botName: 'Pip', botRating: 250, playerColor: 'w', startFen: new Chess().fen(), moves: ['e2e4'], result: '*', ending: '',
  clock: { minutes: 3, increment: 2 }, timeLeft: [180000, 180000], assisted: false, evals: [{ cp: 20, best: 'e2e4', line: ['e2e4', 'e7e5'] }, { cp: 0, mate: 3, best: null }],
  drill: { id: 'custom', title: 'T', goal: 'play', area: 'opening', brief: '', plan: [], from: 0 }, plan: { style: 'attack', says: 'Hi' }
}
const bot = { id: 'custom-1', kind: 'uci', name: 'E', badge: 'E', blurb: '', command: 'C:\\e.exe', args: [], moveTimeMs: 100, options: {} } as CustomBot
function filled(): Store {
  const s = new Store(':memory:')
  s.setSetting('theme', 'light')
  s.setKey('https://a.example', new Uint8Array([115, 101, 99]))
  s.saveBot(bot)
  s.saveGame(game)
  s.addReview(game.id)
  s.saveLesson({ id: 'l', step: 2, done: true })
  s.recordPuzzle({ id: 'p', fen: '', moves: [], rating: 600, themes: ['fork'] }, false)
  s.recordCard('c', { ok: true })
  s.saveScore('puzzles-180', 7)
  s.addLine({ id: 'x1', opening: 'Mine', side: 'white', name: 'Main line', pgn: 'e4 {Go} c5 Nf3' })
  s.saveAccount({ site: 'chesscom', username: 'QuietKnight', from: 1, through: 2, checkedAt: '2026-12-01T00:00:00.000Z', ratings: [{ pace: 'Rapid', rating: 500, games: 3 }], history: [{ pace: 'Rapid', points: [['2026-12-01', 500]] }] })
  return s
}
const at = new Date('2026-12-28T00:00:00Z')

describe('backup', () => {
  it('can be protected with a password', async () => {
    const file = writeBackup(filled().dump(), at), locked = await lockBackup(file, 'correct horse')
    expect([isLocked(locked), isLocked(file), isLocked('no')]).toEqual([true, false, false])
    expect(locked).not.toMatch(/QuietKnight|e2e4|custom-1/)
    expect(await unlockBackup(locked, 'correct horse')).toBe(file)
    // The same backup looks different each time.
    expect(await lockBackup(file, 'correct horse')).not.toBe(locked)
    await expect(unlockBackup(locked, 'correct horsf')).rejects.toThrow('does not open')
    const x = JSON.parse(locked)
    await expect(unlockBackup(JSON.stringify({ ...x, data: 'AAAA' + x.data.slice(4) }), 'correct horse')).rejects.toThrow('damaged')
    for (const bad of [{ tag: 'AAAA' }, { iv: '' }, { salt: 5 }, { data: '%' }]) await expect(unlockBackup(JSON.stringify({ ...x, ...bad }), 'correct horse')).rejects.toThrow('left your data as it is')
    // What comes out of it brings back everything, with the person's own collections of puzzles and their order.
    const own = filled()
    own.changeCollections({ do: 'create', id: 'c1', name: 'Forks I miss', puzzle: 'p2' })
    own.changeNotebooks({ do: 'create', id: 'n1', name: 'Endings' })
    own.changeNotebooks({ do: 'add', notebook: 'n1', id: 'h1', draft: { title: 'Rooks', pgn: '1. e4 {Go} *', flipped: false } })
    const to = new Store(':memory:')
    to.load(readBackup(await unlockBackup(await lockBackup(writeBackup(own.dump(), at), 'pass word'), 'pass word'), () => true).data)
    expect(to.collections()).toEqual([{ id: 'c1', name: 'Forks I miss', puzzles: ['p2'] }])
    expect(to.notebook('n1')!.chapters.map((c) => c.title)).toEqual(['Rooks'])
    expect(to.dump()).toEqual(own.dump())
    // Without its password it cannot be mistaken for an ordinary one.
    expect(() => readBackup(locked, () => true)).toThrow()
  })
  it('brings everything back, and never holds API keys', () => {
    const from = filled()
    const file = writeBackup(from.dump(), at)
    expect(file).not.toContain('a.example')
    const { data, summary } = readBackup(file, () => true)
    expect(summary).toEqual({ createdAt: at.toISOString(), games: 1, lessons: 1, puzzles: 0 })
    const to = new Store(':memory:')
    to.setKey('https://mine.example', new Uint8Array([1]))
    to.saveGame({ ...game, id: 'other' })
    to.load(data)
    expect(to.dump()).toEqual(from.dump())
    expect(to.keyOrigins()).toEqual(['https://mine.example'])
  })
  it('keeps which reviews were gone through, once and only for games that are there', () => {
    const s = filled()
    s.addReview('nobody')
    s.addReview(game.id)
    expect(s.dump().reviews).toHaveLength(1)
    expect([...s.reviews()]).toEqual([game.id])
    s.deleteGame(game.id)
    expect(s.reviews().size).toBe(0)
  })
  it('can clear progress and keep settings, bots and keys', () => {
    const s = filled()
    s.setSetting('puzzleRating', '900')
    s.setSetting('playerName', 'Me')
    s.setSetting('placement', JSON.stringify({ at: '2026-12-01', rating: 800, known: ['l'], missed: [] }))
    s.load(cleared(s.dump(), 'progress', at))
    const { settings, bots, ...rest } = s.dump()
    expect(Object.values(rest).every((rows) => rows.length === 0)).toBe(true)
    expect(settings).toEqual({ theme: 'light', placement: JSON.stringify({ at: at.toISOString(), known: [], missed: [] }) })
    expect(bots).toEqual([bot])
    expect(s.keyOrigins()).toEqual(['https://a.example'])
    expect(s.puzzleRating()).toBe(new Store(':memory:').puzzleRating())
  })
  it('can clear everything, and be put back apart from keys', () => {
    const s = filled()
    const old = s.dump()
    s.load(cleared(old, 'everything', at))
    s.forgetKeys()
    expect(s.dump()).toEqual(new Store(':memory:').dump())
    expect(s.keyOrigins()).toEqual([])
    s.load(old)
    expect(s.dump()).toEqual(old)
  })
  it('refuses files that are not backups, are damaged, or are too new', () => {
    const good = JSON.parse(writeBackup(filled().dump(), at))
    const read = (x: unknown) => () => readBackup(typeof x === 'string' ? x : JSON.stringify(x), () => true)
    expect(read('hello')).toThrow('not a ChessLab backup')
    expect(read('null')).toThrow('not a ChessLab backup')
    expect(read({ games: [] })).toThrow('not a ChessLab backup')
    expect(read({ ...good, format: 2 })).toThrow('newer version')
    expect(read({ ...good, data: { ...good.data, games: [{ ...game, moves: ['zz'] }] } })).toThrow('damaged')
    expect(read({ ...good, data: { ...good.data, games: [game, game] } })).toThrow('damaged')
    expect(read({ ...good, data: { ...good.data, cards: undefined } })).toThrow('damaged')
    expect(() => readBackup(JSON.stringify(good), () => false)).toThrow('damaged')
  })
  it('is either refused or restorable, wherever it is damaged', async () => {
    const s = filled(), best = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'c6e5', 'd2d4']
    s.saveGame({ ...game, id: 'h', moves: ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'h5e5', 'c6e5'], result: '0-1', drill: undefined, plan: undefined, evals: best.map((b, i) => ({ cp: i > 4 ? -800 : 0, best: b, line: [b] })) })
    const good = JSON.parse(writeBackup(s.dump(), at)), places: string[][] = []
    const walk = (o: any, path: string[]) => { if (o && typeof o === 'object') for (const k of Object.keys(o)) { places.push([...path, k]); walk(o[k], [...path, k]) } }
    walk(good.data, [])
    let refused = 0, loaded = 0
    for (const path of places) for (const odd of [undefined, null, '', -1, 1e300, [], {}, 'e2e5', '8/8/8/8/8/8/8/8 w - - 0 1', true]) {
      const broken = structuredClone(good), key = path.at(-1)!
      const at = path.slice(0, -1).reduce((o, k) => o[k], broken.data)
      if (odd === undefined) delete at[key]
      else at[key] = odd
      const where = `${path.join('.')} = ${JSON.stringify(odd)}`
      let data
      try { ({ data } = readBackup(JSON.stringify(broken), (b) => typeof (b as CustomBot | null)?.id === 'string')) } catch (e) { expect((e as Error).message, where).toContain('damaged'); refused++; continue }
      const into = new Store(':memory:'), trainer = new Trainer(into, () => [])
      try {
        into.load(data)
        await trainer.ready()
        for (const use of [() => trainer.report(), () => trainer.stats(null), () => trainer.goals([]), () => trainer.openingResults(), () => trainer.problems(), () => trainer.session('daily'), () => into.progress(), () => into.dump()]) use()
      } catch (e) { throw new Error(`${where}: ${(e as Error).stack}`) }
      loaded++
    }
    expect(refused).toBeGreaterThan(500)
    expect(loaded).toBeGreaterThan(100)
  }, 120_000)
  it('knows every table, so that new ones are not forgotten', () => {
    const tables = (new Store(':memory:') as any).db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map((t: { name: string }) => t.name)
    expect(tables).toEqual(['api_keys', 'attempts', 'cards', 'chapters', 'collection_puzzles', 'collections', 'custom_bots', 'findings', 'games', 'lesson_progress', 'notebooks', 'own_lines', 'puzzle_state', 'repertoire', 'reports', 'reviews', 'rivals', 'scores', 'settings', 'shared', 'sites'])
  })
  it('brings an engine back only if it starts exactly as one that was set up here', () => {
    const e = bot as Extract<CustomBot, { kind: 'uci' }>, two = { ...e, options: { Hash: '16', Threads: '1' } }
    const trusted = new Set([startOf(two)])
    expect(mayReturn([{ ...two, name: 'Other name', options: { Threads: '1', Hash: '16' } }], trusted)).toHaveLength(1)
    for (const changed of [{ args: ['-e', 'x'] }, { options: { ...two.options, 'Debug Log File': 'x' } }, { options: {} }, { command: 'C:\\f.exe' }]) expect(mayReturn([{ ...two, ...changed }], trusted)).toEqual([])
  })
  it('names servers on other computers that are not in use yet', () => {
    const model = (baseUrl: string) => ({ id: baseUrl, kind: 'llm', name: 'M', badge: '', blurb: '', baseUrl, model: 'm', temperature: 0 }) as CustomBot
    const now = { settings: { coachUrl: 'http://localhost:11434/v1' }, bots: [model('https://a.example/v1')] }
    expect(newServers(now, now)).toEqual([])
    expect(newServers({ settings: { coachUrl: 'llama.cpp' }, bots: [model('http://127.0.0.1:1/v1')] }, now)).toEqual([])
    // A server that only a bot uses is still new for the coach.
    expect(newServers({ settings: { coachUrl: 'https://a.example/v1' }, bots: [] }, now)).toEqual(['https://a.example/v1'])
    expect(newServers({ settings: {}, bots: [model('https://a.example@b.example/v1'), model('https://a.example/v1')] }, now)).toEqual(['https://b.example/v1'])
  })
  it('drops settings it does not know', () => {
    const file = JSON.parse(writeBackup(filled().dump(), at))
    file.data.settings.evil = 'x'
    expect(readBackup(JSON.stringify(file), () => true).data.settings).not.toHaveProperty('evil')
  })
  it('changes nothing when loading fails halfway', () => {
    const s = filled()
    const before = s.dump()
    expect(() => s.load({ ...before, scores: [{ mode: 'a', best: 1 }, { mode: 'a', best: 2 }] })).toThrow()
    expect(s.dump()).toEqual(before)
  })
})

describe('model files in a backup', () => {
  const models = (m: object) => JSON.stringify(m)
  it('are never taken from it, and those chosen here stay', () => {
    const saved = { theme: 'light', coachModel: 'other.gguf', llamaModels: models({ 'mine.gguf': '/elsewhere/mine.gguf', 'other.gguf': '/net/server/other.gguf' }), coachAlone: 'on' }
    expect(settingsFrom(saved, { theme: 'dark', llamaModels: models({ 'mine.gguf': '/home/me/mine.gguf' }) })).toEqual({ theme: 'light', coachModel: 'other.gguf', llamaModels: models({ 'mine.gguf': '/home/me/mine.gguf' }) })
    expect(settingsFrom({ tips: 'stats,line' }, { tips: 'line,gauntlet' })).toEqual({ tips: 'stats,line,gauntlet' })
    expect(settingsFrom(saved, { coachAlone: 'off' })).toEqual({ theme: 'light', coachModel: 'other.gguf', coachAlone: 'off' })
  })
  it('are named when only the coach or a bot uses them', () => {
    const llm = (model: string, baseUrl = 'llama.cpp') => ({ id: model, kind: 'llm', name: 'M', badge: '', blurb: '', baseUrl, model, temperature: 0 }) as CustomBot
    const settings = { coachUrl: 'llama.cpp', coachModel: 'coach.gguf', llamaModels: models({ 'bot.gguf': '/x/bot.gguf', 'spare.gguf': '/x/spare.gguf' }) }
    const bots = [llm('bot.gguf'), llm('second.gguf'), llm('far', 'https://a.example/v1'), bot]
    expect(modelsToChoose({ settings, bots }, [])).toEqual(['coach.gguf', 'bot.gguf', 'second.gguf', 'spare.gguf'])
    expect(modelsToChoose({ settings, bots }, ['coach.gguf', 'bot.gguf', 'second.gguf', 'spare.gguf'])).toEqual([])
    expect(modelsToChoose({ settings: { coachUrl: 'https://a.example/v1', coachModel: 'far' }, bots: [] }, [])).toEqual([])
  })
  it('are named when they have to be chosen again', () => {
    expect(modelsToChoose({ settings: { llamaModels: models({ 'mine.gguf': '/x/mine.gguf', 'other.gguf': '/x/other.gguf' }) }, bots: [] }, ['mine.gguf'])).toEqual(['other.gguf'])
    for (const llamaModels of [undefined, '', '[]', 'null', '{', '"x"']) expect(modelsToChoose({ settings: { llamaModels } as Record<string, string>, bots: [] }, [])).toEqual([])
  })
})
