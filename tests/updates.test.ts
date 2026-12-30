import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { isNewer, plainNotes, readReleases } from '../src/shared/updates'
import { newerVersions, RELEASES } from '../src/main/updates'

const release = (tag: string, body: unknown = '', more = {}) => ({ tag_name: tag, body, draft: false, prerelease: false, html_url: 'https://evil.example', ...more })

describe('versions', () => {
  it('compares them by number', () => {
    expect(isNewer('0.10.0', '0.9.0')).toBe(true)
    expect(isNewer('0.9.1', '0.9.0')).toBe(true)
    expect(isNewer('0.9.0', '0.9.0')).toBe(false)
    expect(isNewer('0.9.0', '0.10.0-dev')).toBe(false)
    expect(isNewer('0.10.0', '0.10.0-dev')).toBe(true)
    expect(isNewer('1.0.0', 'odd')).toBe(false)
  })
  it('lists what is newer, the newest first, and skips what is not a finished release', () => {
    const list = [release('v0.9.0', 'Now.'), release('v0.10.0', 'Ten.'), release('v0.9.1', null), release('v1.0.0-beta'), release('v2.0.0', '', { draft: true }), release('v3.0.0', '', { prerelease: true }), release('../../x'), release('0.12.0'), null, 7]
    expect(readReleases(list, '0.9.0')).toEqual([{ version: '0.10.0', notes: ['Ten.'] }, { version: '0.9.1', notes: [] }])
    expect(readReleases(list, '0.10.0')).toEqual([])
    for (const odd of [{ message: 'Not Found' }, [], null, 'x', [release('nightly')]]) expect(readReleases(odd, '0.9.0')).toBeNull()
  })
  it('makes plain lines of the notes', () => {
    expect(plainNotes('Short.\r\n\r\n- **Find weak spots** checks `this`.\n* See [the page](https://x.example/a).\n\n### More\n\nSHA-256 of `ChessLab.exe`: `abc`')).toEqual(['Short.', '- Find weak spots checks this.', '- See the page.', 'More'])
    expect(plainNotes('a\n'.repeat(500)).length).toBe(60)
    expect(plainNotes('b'.repeat(9000))[0].length).toBe(501)
    // Notes that would take many seconds if they were not cut first, and notes of old versions, which nobody needs.
    const began = Date.now()
    plainNotes('['.repeat(1_900_000))
    plainNotes('[\n'.repeat(900_000))
    readReleases([release('v0.9.0', '['.repeat(1_900_000))], '0.9.0')
    expect(Date.now() - began).toBeLessThan(1000)
  })
})

describe('asking GitHub', () => {
  let server: Server, url = '', answer: (res: import('node:http').ServerResponse) => void
  const seen: import('node:http').IncomingHttpHeaders[] = []
  beforeAll(async () => {
    server = createServer((req, res) => { seen.push(req.headers); answer(res) })
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/releases`
  })
  afterAll(() => { server.closeAllConnections(); server.close() })
  const ask = (patience = 5000, most = 10_000) => newerVersions('0.9.0', fetch, url, patience, most)

  it('reads the answer and says nothing about this computer', async () => {
    answer = (res) => res.end(JSON.stringify([release('v0.10.0', '- New.')]))
    expect(await ask()).toEqual([{ version: '0.10.0', notes: ['- New.'] }])
    expect(seen[0]['user-agent']).toBe('ChessLab')
    expect(JSON.stringify(seen[0])).not.toMatch(/0\.9\.0|windows|linux|cookie/i)
    expect(RELEASES).toBe('https://github.com/leshawn-rice/chesslab/releases')
  })
  it('stays calm about odd answers', async () => {
    const odd = 'does not understand'
    for (const [say, message] of [
      [(r) => r.end('<html>Sign in</html>'), odd], [(r) => r.end('{"message":"Not Found"}'), odd], [(r) => r.writeHead(500).end(), odd], [(r) => r.writeHead(404).end('{}'), odd],
      [(r) => r.end(`["${'x'.repeat(20_000)}"]`), odd], [(r) => r.writeHead(403).end('{}'), 'Try again in an hour'],
      [(r) => { r.writeHead(200, { 'Content-Length': 5000 }); r.write('[', () => r.destroy()) }, 'was lost']
    ] as Array<[typeof answer, string]>) { answer = say; await expect(ask()).rejects.toThrow(message) }
    answer = () => undefined
    const cancel = new AbortController()
    setTimeout(() => cancel.abort(), 30)
    await expect(newerVersions('0.9.0', fetch, url, 5000, 10_000, cancel.signal)).rejects.toThrow('The check was stopped.')
    await expect(ask(50)).rejects.toThrow('could not reach GitHub')
    await expect(newerVersions('0.9.0', fetch, 'http://127.0.0.1:1/')).rejects.toThrow('could not reach GitHub')
  })
})
