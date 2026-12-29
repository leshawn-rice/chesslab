// Tries importing games and copying a player against the real Chess.com and Lichess. The automatic tests never do this, so run
// it by hand after changing src/main/chess-sites.ts, or when someone reports that an import fails:
//
//   npx vite-node -c vitest.config.ts scripts/check-chess-sites.ts
//
// It asks for a few well-known public accounts, one request at a time with a pause, and does not identify who runs it. Everything
// is kept in memory. Please do not run it repeatedly: Chess.com sends whole months, so one run downloads a few hundred games.
// When something is wrong, it lists what the sites now send differently (see site-answers.ts).
import { ChessSites } from '../src/main/chess-sites'
import { fetchRival } from '../src/main/rivals'
import { Store } from '../src/main/store'
import { viewRival } from '../src/shared/double'
import type { Site } from '../src/shared/sites'
import { changesIn } from './site-answers'

const PAUSE = 1500, MOST = 60, MOST_REQUESTS = 14, NOBODY = 'zzqx-no-such-player-91'
let last = 0, asked = 0
/** The answers so far. Copying a player asks again for what the import before it got. */
const answers = new Map<string, Promise<{ status: number; body: string }>>()
const changes: string[] = []
const ask = async (url: string, init: RequestInit): Promise<Response> => {
  const { origin, pathname } = new URL(url), key = origin + pathname, before = answers.get(key)
  if (before) { const { status, body } = await before; return new Response(body, { status }) }
  if (asked >= MOST_REQUESTS) throw new Error('Too many requests for one check')
  await new Promise((r) => setTimeout(r, Math.max(0, last + PAUSE - Date.now())))
  asked++
  let r: Response
  try {
    r = await fetch(url.replace(/max=\d+/, `max=${MOST}`), { ...init, headers: { ...init.headers, 'User-Agent': 'chess-game-reader' } })
  } catch (e) {
    const why = String(((e as Error).cause as Error | undefined)?.message ?? (e as Error).message)
    changes.push(/redirect/i.test(why) ? `${key} now leads to another address, which ChessLab does not follow` : `${key} could not be reached (${why}). Check the connection first.`)
    throw e
  } finally { last = Date.now() }
  // A second copy is read here, so that ChessLab still gets its own piece by piece.
  const read = r.clone().text().then((body) => ({ status: r.status, body }))
  read.catch(() => {})
  answers.set(key, read)
  return r
}
let failed = 0
async function check(name: string, run: () => Promise<string>): Promise<void> {
  try { console.log(`ok    ${name}: ${await run()}`) } catch (e) { failed++; console.log(`FAIL  ${name}: ${(e as Error).message}`) }
}
const must = (ok: unknown, what: string) => { if (!ok) throw new Error(what) }
function setup() { const store = new Store(':memory:'); return { store, sites: new ChessSites(() => store, ask) } }

const PLAYERS: [Site, string, number][] = [['chesscom', 'erik', 25], ['lichess', 'thibault', 180]]
for (const [site, name, days] of PLAYERS) {
  await check(`${site}, a player's games`, async () => {
    const { store, sites } = setup(), r = await sites.once((stop) => sites.fetch(site, name, days, () => {}, stop)), games = store.ownGames()
    must(!r.problem, String(r.problem))
    must(r.ids.length > 0, `No games in ${days} days. Try another account.`)
    must(!r.failed.length, `Could not read ${r.failed.length}: ${r.failed[0]}`)
    const without = (what: string, has: (g: (typeof games)[number]) => unknown) => { const n = games.filter((g) => !has(g)).length; must(n <= games.length / 5, `${n} of ${games.length} games have no ${what}`) }
    without('side', (g) => g.side)
    without('pace', (g) => g.imported?.pace)
    without('ratings', (g) => g.imported?.whiteRating && g.imported.blackRating)
    without('link', (g) => g.imported?.url)
    without('result', (g) => g.result !== '*')
    without('reason why it ended', (g) => !['White won', 'Black won', 'Draw'].includes(g.ending ?? ''))
    const account = store.accounts()[0]
    must(account?.ratings.length, 'The account has no ratings')
    return `${r.ids.length} games, ${r.variants} variants left out, rated ${account.ratings.map((x) => `${x.pace} ${x.rating}`).join(', ')}`
  })
  await check(`${site}, a name that does not exist`, async () => {
    const { sites } = setup()
    const said = await sites.once((stop) => sites.fetch(site, NOBODY, 30, () => {}, stop)).then(() => 'nothing', (e: Error) => e.message)
    must(said.includes('no player with that username'), `It said: ${said}`)
    return 'explained'
  })
}
await check('lichess, a copy of a player', async () => {
  const { store, sites } = setup()
  const { rival } = await sites.once((stop) => fetchRival(sites, store, 'lichess', 'thibault', 180, () => {}, stop)), v = viewRival(rival)
  must(!store.games().length, 'Their games ended up among the person\'s own')
  return `${v.games} games, plays at ${v.rating}, mostly ${v.openings[0]?.name}`
})
for (const [url, answer] of answers) {
  const got = await answer.catch(() => null)
  if (!got) changes.push(`${url}: the connection broke off`)
  else if (!url.includes(NOBODY)) changes.push(...changesIn(url, got.status, got.body))
  else if (got.status !== 404) changes.push(`${url}: answers ${got.status} for a player who does not exist, where it used to say 404`)
}
if (changes.length) console.log(`\nWhat is different on the sites:\n${[...new Set(changes)].map((c) => `  - ${c}`).join('\n')}`)
else if (failed) console.log('\nThe sites answer as ChessLab expects, so look for the fault in ChessLab itself.')
console.log(`\n${asked} requests. ${failed ? `${failed} checks failed.` : changes.length ? 'The imports still work, but look at the differences above.' : 'All checks passed.'}`)
process.exitCode = failed || changes.length ? 1 : 0
