import { useState } from 'react'
import { Download, Upload } from 'lucide-react'
import type { BackupSummary } from '@shared/api'
import { api } from '../api'
import { useApp } from '../state'

const some = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`

export function BackupSettings() {
  const { reload } = useApp()
  const [found, setFound] = useState<BackupSummary | null>(null)
  const [message, setMessage] = useState<{ kind: string; text: string; undo?: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  const [protect, setProtect] = useState(false)
  const [password, setPassword] = useState(['', ''])
  const [locked, setLocked] = useState<string | null>(null)
  const run = async (fn: () => Promise<void>) => {
    setMessage(null)
    setBusy(true)
    try { await fn() } catch (e) { setMessage({ kind: 'bad', text: (e as Error).message }) } finally { setBusy(false) }
  }
  const save = () => run(async () => {
    const name = await (protect ? api('backup:save', password[0]) : api('backup:save'))
    if (!name) return
    setMessage({ kind: 'good', text: `Saved ${name}.${protect ? ' It opens only with your password.' : ''}` })
    setProtect(false)
    setPassword(['', ''])
  })
  const open = () => run(async () => {
    setFound(null)
    setLocked(null)
    const r = await api('backup:open')
    if (r === 'locked') setLocked('')
    else setFound(r)
  })
  const unlock = () => run(async () => { setFound(await api('backup:unlock', locked!)); setLocked(null) })
  const ready = !protect || (password[0].length >= 8 && password[0] === password[1])
  const restore = () => run(async () => {
    const { copy, skipped, models } = await api('backup:restore')
    setFound(null)
    await reload()
    setMessage({ kind: 'good', undo: true, text: `Your backup is restored.${skipped.length ? ` Add ${skipped.join(' and ')} again under My bots, because a backup cannot choose programs to run or how they start.` : ''}${models.length ? ` Choose ${models.join(' and ')} again where you use ${models.length === 1 ? 'it' : 'them'}, because a backup cannot choose model files.` : ''} What you had before is saved in ${copy}.` })
  })
  const undo = () => run(async () => { await api('backup:undo'); await reload(); setMessage({ kind: 'good', text: 'Everything is back to how it was.' }) })
  return (
    <section className="card">
      <h2 style={{ marginBottom: 4 }}>Backup</h2>
      <div className="setting">
        <div><b>Save a backup</b><p className="small muted">One file with your games, progress, ratings, bots and settings. API keys are left out.</p>
          <label className="row small" style={{ marginTop: 8 }}><input type="checkbox" checked={protect} onChange={(e) => setProtect(e.target.checked)} /> Protect it with a password</label></div>
        <button className="btn" disabled={busy || !ready} onClick={() => void save()}><Download size={17} /> Save a backup</button>
      </div>
      {protect && (
        <div className="stack" style={{ gap: 10, paddingBottom: 14 }}>
          <label className="field">Password, at least 8 characters<input type="password" autoComplete="new-password" maxLength={200} value={password[0]} onChange={(e) => setPassword([e.target.value, password[1]])} /></label>
          <label className="field">The same password again<input type="password" autoComplete="new-password" maxLength={200} value={password[1]} onChange={(e) => setPassword([password[0], e.target.value])} /></label>
          <p className="small faint">{password[1] && password[0] !== password[1] ? 'The two passwords are not the same.' : 'Without the password nobody can open the file, not even you. ChessLab does not keep it.'}</p>
        </div>
      )}
      <div className="setting">
        <div><b>Restore a backup</b><p className="small muted">Replaces everything in ChessLab with what is in the file. You see what is in it first.</p></div>
        <button className="btn" disabled={busy} onClick={() => void open()}><Upload size={17} /> Choose a file</button>
      </div>
      {locked !== null && (
        <form className="note info" onSubmit={(e) => { e.preventDefault(); void unlock() }}>
          <label className="field">This backup is protected. What is its password?<input type="password" autoComplete="off" autoFocus maxLength={200} value={locked} onChange={(e) => setLocked(e.target.value)} /></label>
          <div className="row" style={{ marginTop: 10 }}><button className="btn sm primary" disabled={busy || !locked}>{busy ? 'Opening…' : 'Open it'}</button><button type="button" className="btn sm" disabled={busy} onClick={() => setLocked(null)}>Cancel</button></div>
        </form>
      )}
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
