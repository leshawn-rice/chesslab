// Sends finished games to ChessLab's server, only for people who turned that on. The page about it is Share.tsx.
import type { Settings } from '../shared/api.ts'
import { MOST_GAMES } from '../shared/game-format.ts'
import { canShare, EXAMPLE, SHARE_TERMS, SHARE_WAIT, SHARE_WORD, sharedGame, type ShareServer, type ShareStatus } from '../shared/share.ts'
import type { Store } from './store.ts'

const HOUR = 3600_000
/** The server takes ten requests a day from one address, and more than one person may share an address. */
const GAP = 6 * HOUR
type Fetch = (url: string, init: RequestInit) => Promise<Response>
/** Kept as one setting. `since` leaves out games from before sharing was turned on. */
interface Sharing { terms: string; since: string; next?: string; problem?: string }

const read = (s: Settings): Sharing | null => {
  try { const x = JSON.parse(s.sharing ?? '') as Sharing; return typeof x.terms === 'string' && !Number.isNaN(Date.parse(x.since)) ? x : null } catch { return null }
}

export class Sharer {
  private sending: AbortController | null = null

  constructor(private readonly deps: { store: () => Store; server: ShareServer | null; app: string; net: Fetch; /** The internet is turned off. */ offline: () => boolean; now?: () => Date; patience?: number }) {}

  private now = (): Date => this.deps.now?.() ?? new Date()
  /** What was agreed to, if it still holds. */
  private agreed(): Sharing | null {
    const s = this.deps.server && read(this.deps.store().settings())
    return s && s.terms === SHARE_TERMS ? s : null
  }
  private save(s: Sharing | null): void { this.deps.store().setSetting('sharing', s ? JSON.stringify(s) : '') }

  /** Puts finished games on the list, and takes deleted ones and those with a damaged date off it. */
  private note(s: Sharing) {
    const store = this.deps.store(), games = store.ownGames(), byId = new Map(games.map((g) => [g.id, g]))
    let list = store.shared()
    const known = new Set(list.map((r) => r.id)), fresh = games.filter((g) => !known.has(g.id) && g.createdAt >= s.since && canShare(g)), gone = list.filter((r) => r.state === 'waiting' && !(byId.has(r.id) && canShare(byId.get(r.id)!) && !Number.isNaN(Date.parse(r.at))))
    if (fresh.length || gone.length) {
      store.together(() => { for (const g of fresh) store.markShared(g.id, 'waiting', this.now().toISOString(), this.deps.app); for (const r of gone) store.unmarkShared(r.id) })
      list = store.shared()
    }
    const accounts = store.accounts(), placement = store.settings().placement
    return list.filter((r) => r.state === 'waiting').map((r) => {
      const g = byId.get(r.id)!
      return { id: r.id, bot: g.botName, at: g.createdAt, sends: new Date(Date.parse(r.at) + SHARE_WAIT * HOUR).toISOString(), text: JSON.stringify(sharedGame(g, { app: r.app, games, accounts, placement })) }
    })
  }

  status(): ShareStatus {
    const { server, store: from, app } = this.deps
    if (!server) return { server: null, on: false, asksAgain: false, waiting: [], sent: 0, problem: null, example: { text: '', own: false } }
    const store = from(), s = this.agreed(), waiting = s ? this.note(s) : []
    const games = store.ownGames(), last = games.filter(canShare).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]
    return {
      server: { host: new URL(server.url).host, months: server.months }, on: !!s, asksAgain: !s && !!read(store.settings()), waiting, sent: store.shared().filter((r) => r.state === 'sent').length, problem: s?.problem ?? null,
      example: { own: !!last, text: JSON.stringify(last ? sharedGame(last, { app, games, accounts: store.accounts(), placement: store.settings().placement }) : { ...EXAMPLE, app }) }
    }
  }

  start(word: unknown): ShareStatus {
    if (!this.deps.server) throw new Error('This version of ChessLab cannot share games.')
    if (typeof word !== 'string' || word.trim().toUpperCase() !== SHARE_WORD) throw new Error(`Type ${SHARE_WORD} to turn it on.`)
    // Games from an earlier time of sharing that never went out are not picked up again.
    this.deps.store().dropWaiting()
    this.save({ terms: SHARE_TERMS, since: this.now().toISOString() })
    return this.status()
  }
  /** Also forgets the games that were waiting. */
  stop(): ShareStatus {
    this.cancel()
    this.save(null)
    this.deps.store().dropWaiting()
    return this.status()
  }
  /** Takes one game off the list for good. */
  skip(id: string): ShareStatus {
    // It may be on its way at this moment. Then the whole request is stopped, and the others go next time.
    this.cancel()
    const store = this.deps.store()
    if (store.shared().some((r) => r.id === id && r.state === 'waiting')) store.markShared(id, 'skipped', this.now().toISOString(), this.deps.app)
    return this.status()
  }
  cancel(): void { this.sending?.abort() }

  /** Sends what is due, at most one request. Called now and then. */
  async tick(): Promise<void> {
    const { server, net, offline, patience = 30_000 } = this.deps
    let s = this.agreed()
    if (!server || !s) return
    const due = this.note(s).filter((w) => Date.parse(w.sends) <= this.now().getTime()).slice(0, MOST_GAMES)
    if (!due.length || offline() || this.sending || (s.next && Date.parse(s.next) > this.now().getTime())) return
    const mine = (this.sending = new AbortController())
    let status = 0
    try {
      const res = await net(server.url, { method: 'POST', body: `[${due.map((w) => w.text).join(',')}]`, redirect: 'error', credentials: 'omit', cache: 'no-store', signal: AbortSignal.any([mine.signal, AbortSignal.timeout(patience)]), headers: { 'Content-Type': 'application/json', 'User-Agent': 'ChessLab', 'Accept-Language': 'en' } })
      status = res.status
      void res.body?.cancel().catch(() => undefined)
    } catch { /* No connection. */ } finally { this.sending = null }
    // Turned off, taken out or replaced in the meantime. What did arrive is still marked, so that it never goes out twice.
    const store = this.deps.store(), taken = status >= 200 && status < 300, now = this.now(), later = (ms: number) => new Date(now.getTime() + ms).toISOString()
    s = this.agreed()
    if (!s) return
    if (taken) {
      const still = new Set(store.shared().filter((r) => r.state === 'waiting').map((r) => r.id))
      store.together(() => { for (const w of due) if (still.has(w.id)) store.markShared(w.id, 'sent', now.toISOString(), this.deps.app) })
      this.save({ terms: s.terms, since: s.since, next: later(GAP) })
    } else if (status >= 400 && status < 500 && status !== 429 && status !== 408) {
      // The server will never take these.
      store.together(() => { for (const w of due) store.markShared(w.id, 'skipped', now.toISOString(), this.deps.app) })
      this.save({ terms: s.terms, since: s.since, next: later(24 * HOUR), problem: `The server did not accept ${due.length === 1 ? 'a game' : `${due.length} games`}. ChessLab will not send ${due.length === 1 ? 'it' : 'them'} again.` })
    } else if (status) this.save({ terms: s.terms, since: s.since, next: later(24 * HOUR), problem: 'The server was not ready. ChessLab tries again in a day.' })
  }
}
