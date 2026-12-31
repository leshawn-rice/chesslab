import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import { freshBoard, keepBoard } from '../analysis'
import { api } from '../api'
import { useApp } from '../state'
import { UndoNote } from './BackupSettings'
import { forget, useJob, useUndoable } from './useKept'

type What = 'progress' | 'everything'
const PROGRESS = 'your games, including imported ones, your ratings, puzzle and practice results, finished lessons, goals and achievements, your own opening lines, your notebooks and puzzle collections, and your Chess.com and Lichess usernames'

export function ResetSettings() {
  const { reload } = useApp()
  const [asking, setAsking] = useState<What | null>(null)
  const [saved, setSaved] = useState('')
  const [keys, setKeys] = useState<string[]>([])
  const { busy, message, run, say } = useJob('reset')
  const [undoable, setUndoable] = useUndoable()
  const ask = (what: What) => { say(null); setSaved(''); setAsking(what); api('ai:status').then((s) => setKeys(s.keyOrigins.map((o) => o.replace(/^https?:\/\//, ''))), () => setKeys([])) }
  const clear = (what: What) => run(async () => {
    const { copy } = await api('data:reset', what)
    keepBoard(freshBoard())
    setAsking(null)
    setUndoable(what)
    forget('coach-form')
    await reload()
    return { kind: 'good', undo: true, text: `${what === 'progress' ? 'Your progress is cleared.' : 'Everything is cleared.'} A copy of what you had is in ${copy}. Delete that file if you do not want to keep it.` }
  })
  const undo = () => run(async () => { const { copy } = await api('backup:undo'); setUndoable(null); forget('coach-form'); await reload(); return { kind: 'good', text: `Everything is back, apart from any API keys that were cleared. What you had until now is saved in ${copy}.` } })
  return (
    <section className="card">
      <h2 style={{ marginBottom: 4 }}>Reset ChessLab</h2>
      <div className="setting">
        <div><b>Clear progress</b><p className="small muted">Start over with no games, ratings or history. Your settings, bots and API keys stay.</p></div>
        <button className="btn" disabled={busy} onClick={() => ask('progress')}><Trash2 size={17} /> Clear progress</button>
      </div>
      <div className="setting">
        <div><b>Clear everything</b><p className="small muted">Also clears your settings, bots and API keys, as if ChessLab were new. Downloaded models and voices stay.</p></div>
        <button className="btn" disabled={busy} onClick={() => ask('everything')}><Trash2 size={17} /> Clear everything</button>
      </div>
      {asking && (
        <div className="note bad" role="alertdialog" aria-label={asking === 'progress' ? 'Clear your progress?' : 'Clear everything?'}>
          <b>{asking === 'progress' ? 'Clear your progress?' : 'Clear everything?'}</b>
          This removes {PROGRESS}.{asking === 'everything' && <> It also removes your settings and your own bots.{keys.length > 0 && <b style={{ display: 'block', margin: '8px 0' }}>It deletes your API {keys.length === 1 ? 'key' : 'keys'} for {keys.join(', ')} for good. No backup or copy has {keys.length === 1 ? 'it' : 'them'}, and Undo does not bring {keys.length === 1 ? 'it' : 'them'} back.</b>}</>} ChessLab keeps a copy of {asking === 'progress' ? 'all this' : 'everything else'} on this computer.
          {saved && <p role="status">Saved {saved}.</p>}
          <div className="row wrap" style={{ marginTop: 10 }}>
            <button className="btn sm danger" disabled={busy} onClick={() => void clear(asking)}>{asking === 'progress' ? 'Yes, clear my progress' : 'Yes, clear everything'}</button>
            <button className="btn sm" disabled={busy} onClick={() => void run(async () => { setSaved((await api('backup:save')) ?? '') })}>Save a backup first</button>
            <button className="btn sm" disabled={busy} onClick={() => setAsking(null)}>Cancel</button>
          </div>
        </div>
      )}
      {message && !message.undo && <div className={`note ${message.kind}`} role="status" style={{ overflowWrap: 'anywhere' }}>{message.text}</div>}
      {(undoable === 'progress' || undoable === 'everything') && <UndoNote said={message?.undo ? message.text : undoable === 'progress' ? 'You cleared your progress.' : 'You cleared everything.'} label="Undo" busy={busy} onUndo={() => void undo()} />}
    </section>
  )
}
