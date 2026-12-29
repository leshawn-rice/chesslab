// Asks GitHub which versions of ChessLab there are, when the person presses the button. It downloads and installs nothing.
import { readReleases, type Release } from '../shared/updates.ts'

type Fetch = (url: string, init: RequestInit) => Promise<Response>
export const RELEASES = 'https://github.com/leshawn-rice/chesslab/releases'
const LIST = 'https://api.github.com/repos/leshawn-rice/chesslab/releases?per_page=20'
/** Twenty releases take about 250 KB. */
const MOST_BYTES = 2_000_000
const ODD = 'GitHub gave an answer that ChessLab does not understand. Try again later, or look at github.com/leshawn-rice/chesslab/releases yourself.'

async function read(net: Fetch, url: string, patience: number, most: number, cancel?: AbortSignal): Promise<unknown> {
  const late = AbortSignal.timeout(patience), stop = cancel ? AbortSignal.any([late, cancel]) : late
  const lost = (why: string) => new Error(cancel?.aborted ? 'The check was stopped.' : why)
  let res: Response
  // A plain name, because the usual one says which system and version this is.
  try { res = await net(url, { signal: stop, credentials: 'omit', cache: 'no-store', headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'ChessLab', 'Accept-Language': 'en' } }) } catch { throw lost('ChessLab could not reach GitHub. Check your internet connection and try again.') }
  if (res.status === 403 || res.status === 429) throw new Error('GitHub has had too many questions from your network for now. Try again in an hour.')
  if (!res.ok || !res.body) throw new Error(ODD)
  const reader = res.body.getReader(), chunks: Uint8Array[] = []
  let size = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.length
      if (size > most) break
      chunks.push(value)
    }
  } catch { throw lost('The connection to GitHub was lost. Try again.') } finally { void reader.cancel().catch(() => undefined) }
  if (size > most) throw new Error(ODD)
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch { throw new Error(ODD) }
}

/** The versions newer than this one, the newest first. */
export async function newerVersions(mine: string, net: Fetch, url = LIST, patience = 15_000, most = MOST_BYTES, cancel?: AbortSignal): Promise<Release[]> {
  const found = readReleases(await read(net, url, patience, most, cancel), mine)
  if (!found) throw new Error(ODD)
  return found
}
