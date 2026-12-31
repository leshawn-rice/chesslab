// Imports games from PGN text, and fetches a person's public games and ratings from Chess.com and Lichess.
// It goes online only inside fetch(), which runs when the person asks, and sends only the username.
import { randomUUID } from 'node:crypto'
import { emptyResult, sameGame, type ImportResult } from '@shared/imports'
import { fromPgn, splitPgn, VariantError } from '@shared/pgn'
import { chesscomRatings, goodUsername, lichessHistory, lichessRatings, SITE_NAMES, type Site, type SiteAccount } from '@shared/sites'
import type { Store } from './store'

/** Enough for months of play, and still done in minutes. */
const MOST_GAMES = 1000
/** Lichess sorts by when games began, so long games that began earlier need a second look. */
const LICHESS_OVERLAP = 7 * 86_400_000
const HOSTS: Record<Site, string> = { chesscom: 'https://api.chess.com', lichess: 'https://lichess.org' }
/** Reading stops with an error after this many bytes. */
const MOST_BYTES = 30_000_000
type Progress = (done: number, total: number | null) => void
type Fetch = (url: string, init: RequestInit) => Promise<Response>
/** A message meant for the person. */
class SiteError extends Error {}

const pause = () => new Promise<void>((r) => setImmediate(r))

/** Saves the games in some PGN texts, one text for each. Games that are there already are left alone. */
class Importer {
  readonly result = emptyResult()
  private readonly known: Map<string, string>
  constructor(private readonly store: Store, private readonly stamp: string) {
    this.known = new Map(store.games().filter((g) => g.botId === 'imported').map((g) => [sameGame(g), g.id]))
  }
  /** `rated` is for a site that says it beside the PGN and not in it. */
  add(pgn: string, rated?: boolean): void {
    try {
      const g = fromPgn(pgn, { id: randomUUID(), stamp: this.stamp })
      if (rated === false) g.imported!.rated = false
      const key = sameGame(g)
      const there = this.known.get(key)
      if (!there) {
        this.store.saveGame(g)
        this.known.set(key, g.id)
        this.result.ids.push(g.id)
        return
      }
      if (!this.result.ids.includes(there) && !this.result.duplicateIds.includes(there)) this.result.duplicateIds.push(there)
      // Games imported by older versions have no details yet.
      const old = this.store.game(there)
      if (old && !old.imported) this.store.saveGame({ ...g, id: old.id, evals: old.evals })
      // Nor did some know the pace of daily games on Lichess, or which games on Chess.com were unrated.
      else if (old?.imported && ((!old.imported.pace && g.imported!.pace) || (old.imported.rated !== false && g.imported!.rated === false))) this.store.saveGame({ ...old, imported: { ...g.imported!, ...old.imported, ...(g.imported!.pace ? { pace: g.imported!.pace } : {}), ...(g.imported!.rated === false ? { rated: false } : {}) } })
    } catch (e) {
      if (e instanceof VariantError) this.result.variants++
      else this.result.failed.push((e as Error).message)
    }
  }
}

export async function importGames(store: Store, pgns: string[], onProgress: Progress = () => {}, now = new Date()): Promise<ImportResult> {
  if (!pgns.length) throw new Error('There are no games in that.')
  const importer = new Importer(store, now.toISOString())
  // Saved in small batches to keep the window responsive.
  for (let i = 0; i < pgns.length; i += 10) {
    store.together(() => { for (const pgn of pgns.slice(i, i + 10)) importer.add(pgn) })
    if (i + 10 <= pgns.length) { onProgress(i + 10, pgns.length); await pause() }
  }
  const { result } = importer
  if (!result.ids.length && !result.duplicateIds.length && result.failed.length) throw new Error(result.failed[0])
  return result
}

/** Takes imported games out again. Their sites are then read from the start next time, or the games would count as fetched. */
export function undoImport(store: Store, ids: string[]): void {
  const sites = new Set<string>()
  store.together(() => {
    for (const id of new Set(ids)) {
      const g = store.game(id)
      if (g?.botId !== 'imported') continue
      if (g.imported) sites.add(g.imported.site)
      store.deleteGame(id)
    }
    for (const a of store.accounts()) if (sites.has(a.site)) store.saveAccount({ ...a, from: null, through: null })
  })
}

export class ChessSites {
  private running: AbortController | null = null
  private readonly resting = new Map<Site, number>()

  /** `hosts` is only for tests. */
  constructor(private readonly store: () => Store, private readonly net: Fetch, private readonly hosts = HOSTS, private readonly now: () => number = Date.now, private readonly patience = 30_000, private readonly most = MOST_BYTES, private readonly atOnce = MOST_GAMES) {}

  async once<T>(work: (signal: AbortSignal) => Promise<T>): Promise<T> {
    if (this.running) throw new Error('ChessLab is still importing. Wait for that to finish first.')
    const mine = (this.running = new AbortController())
    try { return await work(mine.signal) } finally { this.running = null }
  }
  cancel(): void { this.running?.abort() }

  private async get(site: Site, path: string, signal: AbortSignal, accept = 'application/json'): Promise<Response> {
    const name = SITE_NAMES[site]
    if ((this.resting.get(site) ?? 0) > this.now()) throw new SiteError(`${name} asked ChessLab to slow down. Wait a few minutes, then try again.`)
    // Not cached, or usernames and answers would stay on the disk after everything in ChessLab was cleared.
    const late = new AbortController()
    const timer = setTimeout(() => late.abort(), this.patience)
    let r: Response
    try {
      r = await this.net(this.hosts[site] + path, { headers: { 'User-Agent': 'ChessLab', Accept: accept }, credentials: 'omit', cache: 'no-store', redirect: 'error', signal: AbortSignal.any([signal, late.signal]) })
    } catch (e) {
      signal.throwIfAborted()
      throw new SiteError(late.signal.aborted ? `${name} took too long to answer. Try again later.` : `ChessLab could not reach ${name}. Check your internet connection and try again.`, { cause: e })
    } finally { clearTimeout(timer) }
    if (r.ok) return r
    void r.body?.cancel().catch(() => {})
    if (r.status === 404 || r.status === 410) throw new SiteError(`${name} has no player with that username. Check the spelling.`)
    if (r.status === 429) {
      this.resting.set(site, this.now() + 60_000)
      throw new SiteError(`${name} asked ChessLab to slow down. Wait a few minutes, then try again.`)
    }
    throw new SiteError(`${name} is not answering properly right now. Try again later.`)
  }
  private async json(site: Site, path: string, signal: AbortSignal): Promise<unknown> {
    const r = await this.get(site, path, signal)
    const text = new TextDecoder()
    let all = ''
    try {
      for await (const part of this.parts(site, r)) all += text.decode(part, { stream: true })
    } catch (e) {
      signal.throwIfAborted()
      if (e instanceof SiteError) throw e
      throw new SiteError(`The connection to ${SITE_NAMES[site]} was lost. Try again.`, { cause: e })
    }
    try { return JSON.parse(all + text.decode()) } catch (e) {
      throw new SiteError(`${SITE_NAMES[site]} sent something ChessLab could not read. Try again later.`, { cause: e })
    }
  }

  /** An answer piece by piece, given up when it gets too long. */
  private async *parts(site: Site, r: Response): AsyncGenerator<Uint8Array> {
    const reader = r.body!.getReader()
    let bytes = 0
    try {
      for (;;) {
        const part = await reader.read()
        if (part.done) return
        if ((bytes += part.value.length) > this.most) throw new SiteError(`${SITE_NAMES[site]} sent far more than ChessLab expected, so it stopped reading.`)
        yield part.value
      }
    } finally { void reader.cancel().catch(() => {}) }
  }

  async fetch(site: Site, username: string, days: number, onProgress: Progress, signal: AbortSignal, store = this.store()): Promise<ImportResult> {
    if (!goodUsername(username)) throw new Error('A username has only letters, numbers, dashes and underscores.')
    const started = this.now()
    const since = started - days * 86_400_000
    const saved = store.accounts().find((a) => a.site === site)
    const old = saved?.username.toLowerCase() === username.toLowerCase() ? saved : null
    const importer = new Importer(store, new Date(started).toISOString())
    const { result } = importer
    let account: SiteAccount = old ?? { site, username, from: null, through: null, checkedAt: null, ratings: [], history: [] }
    // With everything back to that day here already, only newer games are needed.
    const onward = account.from !== null && account.through !== null && account.from <= since
    const start = onward ? account.through! : since
    const save = (change: Partial<SiteAccount>) => { account = { ...account, ...change }; store.saveAccount(account) }
    const reached = (t: number) => { if (t > start) save({ from: onward ? account.from : since, through: t }) }
    try {
      signal.throwIfAborted()
      if (site === 'chesscom') await this.chesscom(username, start, importer, save, reached, onProgress, signal)
      else await this.lichess(username, start, importer, save, reached, onProgress, signal)
      if (!result.more) reached(started)
    } catch (e) {
      if (signal.aborted) result.problem = 'You stopped the download. The games that came through are saved.'
      else if (!(e instanceof SiteError)) throw e
      // Nothing arrived, so report the problem itself.
      else if (!account.checkedAt || (!result.ids.length && !result.duplicateIds.length)) throw e
      else result.problem = e.message
    }
    result.ids.reverse()
    return result
  }

  private async chesscom(username: string, start: number, importer: Importer, save: (c: Partial<SiteAccount>) => void, reached: (t: number) => void, onProgress: Progress, signal: AbortSignal): Promise<void> {
    const player = `/pub/player/${username.toLowerCase()}`
    save({ ratings: chesscomRatings(await this.json('chesscom', `${player}/stats`, signal)), history: [], checkedAt: new Date(this.now()).toISOString() })
    const list = (await this.json('chesscom', `${player}/games/archives`, signal)) as { archives?: unknown }
    const first = new Date(start).toISOString().slice(0, 7).replace('-', '/')
    const months = (Array.isArray(list?.archives) ? list.archives : []).flatMap((u) => /\/games\/(\d{4}\/\d{2})$/.exec(String(u))?.[1] ?? []).filter((m) => m >= first).sort()
    let read = 0
    for (const month of months) {
      const data = (await this.json('chesscom', `${player}/games/${month}`, signal)) as { games?: unknown }
      const games = (Array.isArray(data?.games) ? (data.games as Array<{ pgn?: unknown; rules?: unknown; rated?: unknown; end_time?: unknown }>) : [])
        .map((g) => ({ ...g, ended: Number(g?.end_time) * 1000 })).filter((g) => g.ended >= start).sort((a, b) => a.ended - b.ended)
      for (const g of games) {
        signal.throwIfAborted()
        if (read >= this.atOnce) { importer.result.more = true; return }
        if (g.rules !== 'chess') importer.result.variants++
        else if (typeof g.pgn === 'string') importer.add(g.pgn, g.rated !== false)
        reached(g.ended)
        onProgress(++read, null)
        if (read % 5 === 0) await pause()
      }
    }
  }

  private async lichess(username: string, start: number, importer: Importer, save: (c: Partial<SiteAccount>) => void, reached: (t: number) => void, onProgress: Progress, signal: AbortSignal): Promise<void> {
    const user = await this.json('lichess', `/api/user/${username}`, signal)
    if ((user as { disabled?: unknown } | null)?.disabled) throw new SiteError('That Lichess account is closed.')
    save({ ratings: lichessRatings(user), history: lichessHistory(await this.json('lichess', `/api/user/${username}/rating-history`, signal)), checkedAt: new Date(this.now()).toISOString() })
    let since = Math.max(1356998400070, start - LICHESS_OVERLAP), last = 0, read = 0, got = 0
    const take = (pgn: string) => {
      importer.add(pgn)
      got++
      onProgress(++read, null)
      const day = /\[UTCDate "(\d{4})\.(\d\d)\.(\d\d)"\]/.exec(pgn), time = /\[UTCTime "([\d:]{8})"\]/.exec(pgn)
      if (day && time) { last = Date.parse(`${day[1]}-${day[2]}-${day[3]}T${time[1]}Z`); reached(last) }
    }
    // Someone who plays a lot can have so many games in the overlap that nothing new fits in. Then it goes on from the last one that came.
    for (;;) {
      got = 0
      await this.lichessGames(username, since, take, signal)
      if (got < this.atOnce) return
      if (last > start || last <= since) break
      since = last
    }
    importer.result.more = true
  }

  /** Reads the games from a time on, oldest first, up to the most at once. */
  private async lichessGames(username: string, since: number, take: (pgn: string) => void, signal: AbortSignal): Promise<void> {
    const want = new URLSearchParams({ since: String(since), max: String(this.atOnce), sort: 'dateAsc', perfType: 'ultraBullet,bullet,blitz,rapid,classical,correspondence' })
    const r = await this.get('lichess', `/api/games/user/${username}?${want}`, signal, 'application/x-chess-pgn')
    const text = new TextDecoder()
    let waiting = ''
    let bytes = 0
    const reader = r.body!.getReader()
    for (;;) {
      let part: ReadableStreamReadResult<Uint8Array>
      let timer: NodeJS.Timeout | undefined
      try {
        const late = new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error('late')), this.patience) })
        part = await Promise.race([reader.read(), late])
      } catch (e) {
        void reader.cancel().catch(() => {})
        signal.throwIfAborted()
        throw new SiteError('The connection to Lichess was lost. Try again to get the rest.', { cause: e })
      } finally { clearTimeout(timer) }
      if ((bytes += part.value?.length ?? 0) > this.most) {
        void reader.cancel().catch(() => {})
        throw new SiteError('Lichess sent far more than ChessLab expected, so it stopped reading.')
      }
      waiting += part.done ? text.decode() : text.decode(part.value, { stream: true })
      // The last game may be incomplete. Each game starts with its event.
      const cut = part.done ? waiting.length : waiting.lastIndexOf('\n[Event "') + 1
      const games = splitPgn(waiting.slice(0, cut))
      waiting = waiting.slice(cut)
      for (const g of games) {
        if (signal.aborted) { void reader.cancel().catch(() => {}); signal.throwIfAborted() }
        take(g)
        await pause()
      }
      if (part.done) break
    }
  }
}
