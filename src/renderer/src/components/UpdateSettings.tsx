import { useEffect, useState } from 'react'
import { ExternalLink } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { UpdateAnswer } from '@shared/updates'
import { api } from '../api'
import { useKept } from './useKept'

/** The lines of release notes, with the points of a list together. */
function Notes({ lines }: { lines: string[] }) {
  const groups: Array<{ list: boolean; lines: string[] }> = []
  for (const l of lines) {
    const list = l.startsWith('- '), last = groups.at(-1)
    if (last && list && last.list) last.lines.push(l.slice(2))
    else groups.push({ list, lines: [list ? l.slice(2) : l] })
  }
  return <>{groups.map((g, i) => (g.list ? <ul key={i} style={{ margin: 0, paddingLeft: 20 }}>{g.lines.map((l, k) => <li key={k}>{l}</li>)}</ul> : <p key={i}>{g.lines[0]}</p>))}</>
}

const NOTHING: { found: UpdateAnswer | null; error: string; busy: boolean } = { found: null, error: '', busy: false }

/** Looks for a newer version when asked, and leads to its page. It never downloads one. */
export function UpdateSettings() {
  const [mine, setMine] = useState('')
  // Kept, because the answer sends people to Progress and backup first.
  const [{ found, error, busy }, setCheck] = useKept('update', NOTHING)
  const setError = (error: string) => setCheck((now) => ({ ...now, error }))
  useEffect(() => () => setCheck((now) => (now.busy ? now : now.found?.newer.length ? { ...now, error: '' } : NOTHING)), [setCheck])
  useEffect(() => { api('update:version').then(setMine, () => undefined) }, [])
  const check = async () => {
    setCheck({ ...NOTHING, busy: true })
    try { setCheck({ ...NOTHING, found: await api('update:check') }) } catch (e) { setCheck({ ...NOTHING, error: (e as Error).message }) }
  }
  const newest = found?.newer[0]
  return (
    <section className="card" data-testid="updates">
      <h2 style={{ marginBottom: 4 }}>Updates</h2>
      <div className="setting">
        <div><b>{mine ? `You have ChessLab ${mine}` : 'ChessLab'}</b><p className="small muted">ChessLab looks for a newer version only when you press the button. It asks GitHub, where new versions are published, and sends nothing about you.</p></div>
        <button className="btn" disabled={busy} onClick={() => void check()}>{busy ? 'Checking…' : 'Check for updates'}</button>
      </div>
      <div role="status">
        {found && !newest && <div className="note good">This is the newest version.</div>}
        {newest && (
          <div className="note info stack" style={{ gap: 10 }}>
            <b>ChessLab {newest.version} is available</b>
            <p>Save a backup first, under <Link to="/settings/data">Progress and backup</Link>. Then get the new version from its page and install it over this one. Your games and settings stay.</p>
            <button className="btn start" onClick={() => { api('update:open').catch((e) => setError(e.message)) }}><ExternalLink size={17} /> Open the download page</button>
          </div>
        )}
      </div>
      {newest && <div className="stack" style={{ gap: 12, marginTop: 14 }}>{found!.newer.map((r, i) => (
        <details key={r.version} className="more" open={i === 0}>
          <summary>What is new in {r.version}</summary>
          <div className="stack small" style={{ gap: 8, paddingTop: 10 }}>{r.notes.length ? <Notes lines={r.notes} /> : <p>There are no notes for this version.</p>}</div>
        </details>
      ))}</div>}
      {error && <div className="note bad" role="alert">{error}</div>}
    </section>
  )
}
