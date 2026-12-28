import { useState } from 'react'
import { Download, Upload } from 'lucide-react'
import type { BackupSummary } from '@shared/api'
import { api } from '../api'
import { useApp } from '../state'

const some = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`

/** Saves everything to one file, and puts it back. */
export function BackupSettings() {
  const { reload } = useApp()
  const [found, setFound] = useState<BackupSummary | null>(null)
  const [message, setMessage] = useState<{ kind: string; text: string; undo?: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  const run = async (fn: () => Promise<void>) => {
    setMessage(null)
    setBusy(true)
    try { await fn() } catch (e) { setMessage({ kind: 'bad', text: (e as Error).message }) } finally { setBusy(false) }
  }
  const save = () => run(async () => { const name = await api('backup:save'); if (name) setMessage({ kind: 'good', text: `Saved ${name}.` }) })
  const open = () => run(async () => setFound(await api('backup:open')))
  const restore = () => run(async () => {
    const { copy, skipped } = await api('backup:restore')
    setFound(null)
    await reload()
    setMessage({ kind: 'good', undo: true, text: `Your backup is restored.${skipped.length ? ` Add ${skipped.join(' and ')} again under My bots, because a backup cannot choose programs to run or how they start.` : ''} What you had before is saved in ${copy}.` })
  })
  const undo = () => run(async () => { await api('backup:undo'); await reload(); setMessage({ kind: 'good', text: 'Everything is back to how it was.' }) })
  return (
    <section className="card">
      <h2 style={{ marginBottom: 4 }}>Backup</h2>
      <div className="setting">
        <div><b>Save a backup</b><p className="small muted">One file with your games, progress, ratings, bots and settings. API keys are left out.</p></div>
        <button className="btn" disabled={busy} onClick={() => void save()}><Download size={17} /> Save a backup</button>
      </div>
      <div className="setting">
        <div><b>Restore a backup</b><p className="small muted">Replaces everything in ChessLab with what is in the file. You see what is in it first.</p></div>
        <button className="btn" disabled={busy} onClick={() => void open()}><Upload size={17} /> Choose a file</button>
      </div>
      {found && (
        <div className="note info" role="alertdialog" aria-label="Restore this backup?">
          <b>Replace everything with this backup?</b>
          It is from {new Date(found.createdAt).toLocaleString('en-US', { dateStyle: 'long', timeStyle: 'short' })} and has {some(found.games, 'game')}, {some(found.lessons, 'finished lesson')} and {some(found.puzzles, 'solved puzzle')}. ChessLab keeps a copy of what you have now.
          {found.servers.length > 0 && <p style={{ marginTop: 10, overflowWrap: 'anywhere' }}><b>It also sends chess positions and your questions to {found.servers.length === 1 ? 'a server' : 'servers'} you do not use now:</b> {found.servers.join(', ')}. Only go on if you know {found.servers.length === 1 ? 'it' : 'them'}.</p>}
          <div className="row wrap" style={{ marginTop: 10 }}>
            <button className="btn sm primary" disabled={busy} onClick={() => void restore()}>Replace everything</button>
            <button className="btn sm" disabled={busy} onClick={() => setFound(null)}>Cancel</button>
          </div>
        </div>
      )}
      {message && <div className={`note ${message.kind}`} role="status" style={{ overflowWrap: 'anywhere' }}>{message.text}
        {message.undo && <div style={{ marginTop: 10 }}><button className="btn sm" disabled={busy} onClick={() => void undo()}>Undo the restore</button></div>}
      </div>}
    </section>
  )
}
