// What ChessLab reads in the answers of Chess.com and Lichess, for scripts/check-chess-sites.ts. When a site changes something
// ChessLab depends on, this names it, where an import could only say that something is missing.
import { splitPgn } from '../src/shared/pgn'
import { paceOf, SITE_NAMES, type Site } from '../src/shared/sites'

type Fields = Record<string, unknown>
const isObject = (v: unknown): v is Fields => !!v && typeof v === 'object' && !Array.isArray(v)
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const kind = (v: unknown) => (v === undefined ? 'nothing' : v === null ? 'null' : Array.isArray(v) ? 'a list' : isObject(v) ? 'an object' : isNumber(v) ? 'a number' : `a ${typeof v}`)
/** The names that are there now, since a missing one was often only renamed. */
const names = (v: Fields) => { const all = Object.keys(v); return all.length ? `It now has: ${all.slice(0, 15).join(', ')}${all.length > 15 ? ' and more' : ''}.` : 'It is empty.' }

/** Which answer an address gives, in words for a message. */
export function answerOf(url: string): { site: Site; name: string } | null {
  const u = new URL(url), site = u.hostname === 'api.chess.com' ? 'chesscom' : u.hostname === 'lichess.org' ? 'lichess' : null
  if (!site) return null
  const name = site === 'chesscom'
    ? /\/stats$/.test(u.pathname) ? 'ratings' : /\/games\/archives$/.test(u.pathname) ? 'list of months' : /\/games\/\d{4}\/\d\d$/.test(u.pathname) ? 'games of a month' : null
    : /^\/api\/games\/user\//.test(u.pathname) ? 'games' : /\/rating-history$/.test(u.pathname) ? 'rating history' : /^\/api\/user\/[^/]+$/.test(u.pathname) ? 'profile' : null
  return name ? { site, name } : null
}

/** Reports a field that is wrong in more than a fifth of the items. A few odd games are normal. */
function each<T>(items: T[], what: string, field: string, good: (x: T) => boolean, found: (x: T) => string): string[] {
  const bad = items.filter((x) => !good(x))
  return bad.length > items.length / 5 ? [`${field} is missing or different in ${bad.length} of ${items.length} ${what}. The first has ${found(bad[0])}`] : []
}

const tagsOf = (pgn: string): Record<string, string> => Object.fromEntries([...pgn.matchAll(/^\[(\w+) "(.*)"\]/gm)].map((m) => [m[1], m[2]]))
function pgnChanges(site: Site, pgns: string[]): string[] {
  const games = pgns.map(tagsOf), untagged = games.filter((t) => !Object.keys(t).length).length
  if (untagged > games.length / 5) return [`${untagged} of ${games.length} games have no PGN tags such as [White "…"]`]
  const tag = (name: string, good: RegExp | ((v: string) => boolean)) =>
    each(games, 'games', `The PGN tag ${name}`, (t) => t[name] !== undefined && (good instanceof RegExp ? good.test(t[name]) : good(t[name])), (t) => (t[name] === undefined ? `none. ${names(t)}` : `"${t[name].slice(0, 60)}".`))
  return [
    ...tag('White', /\S/), ...tag('Black', /\S/), ...tag('Result', /^(1-0|0-1|1\/2-1\/2|\*)$/),
    ...tag('WhiteElo', /^\d{2,4}\??$/), ...tag('BlackElo', /^\d{2,4}\??$/),
    ...tag('UTCDate', /^\d{4}\.\d\d\.\d\d$/), ...tag('UTCTime', /^\d\d:\d\d:\d\d$/),
    ...tag('TimeControl', (v) => paceOf(v, site) !== undefined), ...tag('Termination', /\S/),
    ...(site === 'chesscom' ? tag('Link', /^https:\/\/www\.chess\.com\/\S+$/) : [...tag('Site', /^https:\/\/lichess\.org\/\S+$/), ...tag('Event', /\S/)])
  ]
}

const CHESSCOM_PACES = ['chess_bullet', 'chess_blitz', 'chess_rapid', 'chess_daily']
const LICHESS_PACES = ['bullet', 'blitz', 'rapid', 'classical', 'correspondence']

function chesscomChanges(name: string, data: unknown): string[] {
  if (!isObject(data)) return [`expected an object, got ${kind(data)}`]
  if (name === 'ratings') {
    const there = CHESSCOM_PACES.filter((p) => isObject(data[p]))
    if (!there.length) return [`none of ${CHESSCOM_PACES.join(', ')} is there. ${names(data)}`]
    return there.flatMap((p) => {
      const pace = data[p] as Fields, last = pace.last, record = pace.record
      return [
        ...(!isObject(last) ? [`${p}.last is ${kind(last)}. ${names(pace)}`] : !isNumber(last.rating) ? [`${p}.last.rating should be a number and is ${kind(last.rating)}. ${names(last)}`] : []),
        ...(!isObject(record) ? [`${p}.record is ${kind(record)}. ${names(pace)}`] : ['win', 'loss', 'draw'].filter((k) => !isNumber(record[k])).map((k) => `${p}.record.${k} should be a number and is ${kind(record[k])}. ${names(record)}`))
      ]
    })
  }
  if (name === 'list of months') {
    if (!Array.isArray(data.archives)) return [`archives should be a list and is ${kind(data.archives)}. ${names(data)}`]
    return each(data.archives, 'months', 'The address ending in /games/2026/12', (u) => /\/games\/\d{4}\/\d{2}$/.test(String(u)), (u) => `${JSON.stringify(u)?.slice(0, 120)}.`)
  }
  if (!Array.isArray(data.games)) return [`games should be a list and is ${kind(data.games)}. ${names(data)}`]
  const odd = data.games.filter((g) => !isObject(g)).length
  if (odd) return [`${odd} of ${data.games.length} games are not objects`]
  const games = data.games as Fields[]
  const field = (f: string, good: (v: unknown) => boolean) => each(games, 'games', `The field ${f}`, (g) => good(g[f]), (g) => (g[f] === undefined ? `none. ${names(g)}` : `${JSON.stringify(g[f]).slice(0, 60)}.`))
  const chess = games.filter((g) => g.rules === 'chess')
  return [
    ...field('rules', (v) => typeof v === 'string'), ...field('rated', (v) => typeof v === 'boolean'),
    // In seconds. Milliseconds would be a thousand times as much.
    ...field('end_time', (v) => isNumber(v) && v > 1e9 && v < 1e10), ...each(chess, 'games', 'The field pgn', (g) => typeof g.pgn === 'string', (g) => `${kind(g.pgn)}. ${names(g)}`),
    ...(games.length && !chess.length ? [`no game has the rules "chess". They have: ${[...new Set(games.map((g) => String(g.rules)))].slice(0, 6).join(', ')}`] : []),
    ...pgnChanges('chesscom', chess.flatMap((g) => (typeof g.pgn === 'string' ? [g.pgn] : [])))
  ]
}

function lichessChanges(name: string, data: unknown): string[] {
  if (name === 'profile') {
    if (!isObject(data)) return [`expected an object, got ${kind(data)}`]
    if (data.disabled) return ['the account is closed, so use another one']
    const perfs = data.perfs
    if (!isObject(perfs)) return [`perfs should be an object and is ${kind(perfs)}. ${names(data)}`]
    const there = LICHESS_PACES.filter((p) => isObject(perfs[p]))
    if (!there.length) return [`perfs has none of ${LICHESS_PACES.join(', ')}. ${names(perfs)}`]
    return there.flatMap((p) => { const pace = perfs[p] as Fields; return ['rating', 'games'].filter((k) => !isNumber(pace[k])).map((k) => `perfs.${p}.${k} should be a number and is ${kind(pace[k])}. ${names(pace)}`) })
  }
  if (!Array.isArray(data)) return [`expected a list, got ${kind(data)}`]
  const paces = data.filter(isObject), known = paces.filter((p) => LICHESS_PACES.includes(String(p.name).toLowerCase()))
  if (!known.length) return [`no pace is named ${LICHESS_PACES.join(', ')}. The names are: ${paces.map((p) => String(p.name)).slice(0, 15).join(', ') || 'none'}`]
  return known.flatMap((p) => {
    if (!Array.isArray(p.points)) return [`points of ${p.name} should be a list and is ${kind(p.points)}. ${names(p)}`]
    return each(p.points, `points of ${p.name}`, 'The form [year, month, day, rating]', (x) => Array.isArray(x) && x.length >= 4 && x.every(isNumber) && x[0] > 2000 && x[1] >= 0 && x[1] <= 11, (x) => `${JSON.stringify(x)?.slice(0, 80)}.`)
  })
}

/** Everything in one answer that is no longer as ChessLab reads it. Empty when nothing it needs has changed. */
export function changesIn(url: string, status: number, body: string): string[] {
  const what = answerOf(url)
  if (!what) return [`ChessLab asked for an address this check does not know: ${new URL(url).pathname}`]
  const say = (all: string[]) => all.map((c) => `${SITE_NAMES[what.site]}, ${what.name}: ${c}`)
  if (status === 429) return say(['the site asked to slow down (429). That is not a change. Wait an hour before trying again.'])
  if (status === 401 || status === 403) return say([`the site refused the request (${status}). It may now want a sign-in or block programs.`])
  if (status === 404 || status === 410) return say([`not found (${status}). The account is gone or the address has moved.`])
  if (status >= 500) return say([`the site has a problem of its own (${status}). Try again later.`])
  if (status !== 200) return say([`answered ${status} instead of 200`])
  if (what.site === 'lichess' && what.name === 'games') {
    const games = splitPgn(body)
    if (games.some((g) => /^\[\w+ "/m.test(g))) return say(pgnChanges('lichess', games))
    return body.trim() ? say([`expected games in PGN and got something else, beginning with ${JSON.stringify(body.trim().slice(0, 60))}`]) : []
  }
  let data: unknown
  try { data = JSON.parse(body) } catch { return say([`expected JSON and got something else, beginning with ${JSON.stringify(body.trim().slice(0, 60))}`]) }
  return say(what.site === 'chesscom' ? chesscomChanges(what.name, data) : lichessChanges(what.name, data))
}
