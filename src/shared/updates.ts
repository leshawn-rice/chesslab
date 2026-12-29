// Newer versions of ChessLab, as GitHub lists them.

export interface Release { version: string; /** What is new, as plain lines. Points of a list start with "- ". */ notes: string[] }
export interface UpdateAnswer { mine: string; /** Newer versions than this one, the newest first. */ newer: Release[] }

/** Only plain versions count. "0.10.0-dev" is what this program may be itself, and comes before 0.10.0. */
const VERSION = /^v?(\d{1,4})\.(\d{1,4})\.(\d{1,4})(-[\w.]{1,30})?$/
const parts = (v: string) => { const m = VERSION.exec(v); return m && [Number(m[1]), Number(m[2]), Number(m[3]), m[4] ? 0 : 1] }
export function isNewer(a: string, b: string): boolean {
  const x = parts(a), y = parts(b)
  if (!x || !y) return false
  const i = x.findIndex((n, k) => n !== y[k])
  return i >= 0 && x[i] > y[i]
}

const MOST_LINES = 60
/** Release notes without their Markdown, and without the checksums of the files. */
export const plainNotes = (text: string): string[] =>
  // Cut first: taking the links out of one endless line would take seconds.
  text.slice(0, 100_000).split(/\r?\n/)
    .map((l) => l.slice(0, 1000).replace(/^#+\s+/, '').replace(/^\s*[*-]\s+/, '- ').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\*\*|`/g, '').trim())
    .filter((l) => l && !/^SHA-256 of /.test(l))
    .map((l) => (l.length > 500 ? `${l.slice(0, 500)}…` : l))
    .slice(0, MOST_LINES)

/** The released versions newer than `mine`. Null when this is not a list of releases. */
export function readReleases(json: unknown, mine: string): Release[] | null {
  if (!Array.isArray(json)) return null
  const all = json.flatMap((r): Array<{ version: string; body: string }> => {
    const { tag_name: tag, body, draft, prerelease } = (r ?? {}) as Record<string, unknown>
    if (typeof tag !== 'string' || !/^v\d+\.\d+\.\d+$/.test(tag) || !VERSION.test(tag) || draft || prerelease) return []
    return [{ version: tag.slice(1), body: typeof body === 'string' ? body : '' }]
  })
  if (!all.length) return null
  return all.filter((r) => isNewer(r.version, mine)).sort((a, b) => (isNewer(a.version, b.version) ? -1 : 1)).map((r) => ({ version: r.version, notes: plainNotes(r.body) }))
}
