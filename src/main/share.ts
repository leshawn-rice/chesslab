// Sends finished games to ChessLab's server, only for people who turned that on. The page about it is Share.tsx.
import type { Settings } from '../shared/api.ts'
import { MOST_GAMES, MOST_GAMES_A_DAY } from '../shared/game-format.ts'
import { canShare, EXAMPLE, SHARE_WAIT, SHARE_WORD, sharedGame, shareTerms, type ShareServer, type ShareStatus } from '../shared/share.ts'
import type { Store } from './store.ts'

const HOUR = 3600_000
/**
 * Between two requests. Full requests this far apart stay within what the server takes in a day. The app looks once an hour, so in practice it is
 * up to an hour more. When games arrive but the answer comes too late, they are sent again and count twice. The server may then say no until the next day.
 */
const GAP = 24 / Math.floor(MOST_GAMES_A_DAY / MOST_GAMES) * HOUR
/** After the first try without an answer. The server stops when nobody needs it, and can take more than a minute to start. */
const SOON = 5 * 60_000
/** A gateway in front of the server gave up on it. */
const UNANSWERED = [0, 502, 504]
type Fetch = (url: string, init: RequestInit) => Promise<Response>
/** Answers that say these games will never be taken. */
const NEVER = [400, 413, 422]
/** Kept as one setting. */
interface Sharing { terms: string; /** Games sent since it was turned on. */ sent: number; /** The earliest time for the next request. */ next?: string; /** The last try had no answer. */ silent?: boolean; problem?: string }

const read = (s: Settings): Sharing | null => {
  try { const x = JSON.parse(s.sharing ?? '') as Sharing; return typeof x.terms === 'string' && typeof x.sent === 'number' ? x : null } catch { return null }
}

export class Sharer {
  private sending: AbortController | null = null

  constructor(private readonly deps: { store: () => Store; server: ShareServer | null; app: string; net: Fetch; /** The internet is turned off. */ offline: () => boolean; now?: () => Date; patience?: number }) {}

  private now = (): Date => this.deps.now?.() ?? new Date()
  /** What was agreed to, if it still holds. */
  private agreed(): Sharing | null {
    const { server, store } = this.deps, s = server && read(store().settings())
    return s && s.terms === shareTerms(server) ? s : null
  }
  private save(s: Sharing | null): void { this.deps.store().setSetting('sharing', s ? JSON.stringify(s) : '') }

  /** Puts newly finished games on the list, with the text that will be sent. Takes deleted ones and damaged rows off it. */
  private note() {
    const store = this.deps.store(), games = store.ownGames(), byId = new Map(games.map((g) => [g.id, g])), list = store.shared()
    const known = new Set(list.map((r) => r.id)), fresh = games.filter((g) => !known.has(g.id) && canShare(g))
    const gone = list.filter((r) => r.state === 'waiting' && !(byId.has(r.id) && r.text && !Number.isNaN(Date.parse(r.at))))
    if (fresh.length || gone.length) store.together(() => {
      const accounts = store.accounts(), { placement } = store.settings()
      for (const g of fresh) store.markShared(g.id, 'waiting', this.now().toISOString(), JSON.stringify(sharedGame(g, { app: this.deps.app, games, accounts, placement })))
      for (const r of gone) store.unmarkShared(r.id)
    })
    return store.shared().filter((r) => r.state === 'waiting').map((r) => { const g = byId.get(r.id)!; return { id: r.id, bot: g.botName, at: g.createdAt, sends: new Date(Date.parse(r.at) + SHARE_WAIT * HOUR).toISOString(), text: r.text } })
  }

  status(): ShareStatus {
    const { server, store: from, app } = this.deps
    if (!server) return { server: null, on: false, asksAgain: false, waiting: [], sent: 0, problem: null, example: { text: '', own: false } }
    const store = from(), s = this.agreed(), waiting = s ? this.note() : []
    const games = store.ownGames(), last = games.filter(canShare).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]
    return {
      server: { host: new URL(server.url).host, months: server.months }, on: !!s, asksAgain: !s && !!read(store.settings()), waiting, sent: s?.sent ?? 0, problem: s?.problem ?? null,
      example: { own: !!last, text: JSON.stringify(last ? sharedGame(last, { app, games, accounts: store.accounts(), placement: store.settings().placement }) : { ...EXAMPLE, app }) }
    }
  }

  start(word: unknown): ShareStatus {
    if (!this.deps.server) throw new Error('This version of ChessLab cannot share games.')
    if (typeof word !== 'string' || word.trim().toUpperCase() !== SHARE_WORD) throw new Error(`Type ${SHARE_WORD} to turn it on.`)
    const store = this.deps.store()
    this.cancel()
    // Every game there is by now stays out, whatever its date says. That includes those from an earlier time of sharing that never went out.
    store.dropWaiting()
    const known = new Set(store.shared().map((r) => r.id))
    store.together(() => { for (const g of store.ownGames()) if (!g.imported && !known.has(g.id)) store.markShared(g.id, 'skipped', this.now().toISOString()) })
    this.save({ terms: shareTerms(this.deps.server), sent: 0 })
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
    if (store.shared().some((r) => r.id === id && r.state === 'waiting')) store.markShared(id, 'skipped', this.now().toISOString())
    return this.status()
  }
  cancel(): void { this.sending?.abort() }

  /** Sends what is due, at most one request. Called now and then. Returns how many milliseconds later to call it again, if that is soon. */
  async tick(): Promise<number | void> {
    const { server, net, offline, patience = 90_000 } = this.deps
    let s = this.agreed()
    if (!server || !s) return
    const due = this.note().filter((w) => Date.parse(w.sends) <= this.now().getTime()).slice(0, MOST_GAMES)
    if (!due.length || offline() || this.sending || (s.next && Date.parse(s.next) > this.now().getTime())) return
    const mine = (this.sending = new AbortController())
    let status = 0
    try {
      const res = await net(server.url, { method: 'POST', body: `[${due.map((w) => w.text).join(',')}]`, redirect: 'error', credentials: 'omit', cache: 'no-store', signal: AbortSignal.any([mine.signal, AbortSignal.timeout(patience)]), headers: { 'Content-Type': 'application/json', 'User-Agent': 'ChessLab', 'Accept-Language': 'en' } })
      status = res.status
      void res.body?.cancel().catch(() => undefined)
    } catch { /* No connection. */ } finally { this.sending = null }
    const store = this.deps.store(), now = this.now(), later = (ms: number) => new Date(now.getTime() + ms).toISOString()
    // Turned off or replaced in the meantime.
    s = this.agreed()
    if (!s) return
    const mark = (state: 'sent' | 'skipped') => { const still = new Set(store.shared().filter((r) => r.state === 'waiting').map((r) => r.id)); store.together(() => { for (const w of due) if (still.has(w.id)) store.markShared(w.id, state, now.toISOString()) }) }
    const { terms, sent } = s, one = due.length === 1
    if (status >= 200 && status < 300) {
      mark('sent')
      this.save({ terms, sent: sent + due.length, next: later(GAP) })
    } else if (NEVER.includes(status)) {
      mark('skipped')
      this.save({ terms, sent, next: later(24 * HOUR), problem: `The server did not accept ${one ? 'a game' : `${due.length} games`}. ChessLab will not send ${one ? 'it' : 'them'} again.` })
    } else if (!UNANSWERED.includes(status)) this.save({ terms, sent, next: later(24 * HOUR), problem: 'The server was not ready. ChessLab tries again in a day.' })
    else {
      const again = !s.silent
      this.save({ ...s, silent: again, next: later(again ? SOON : GAP) })
      if (again) return SOON
    }
  }
}
