import { useEffect, useState } from 'react'
import { Download, Trash2 } from 'lucide-react'
import type { TableStatus } from '@shared/tablebase'
import { api } from '../api'

const mb = (n: number) => `${Math.round(n / 1e6).toLocaleString('en-US')} MB`

/** The optional download of the endgame tables for 5 pieces. */
export function TableSettings() {
  const [status, setStatus] = useState<TableStatus | null>(null)
  const [error, setError] = useState('')
  const [sure, setSure] = useState(false)
  useEffect(() => { api('table:status').then(setStatus).catch((e) => setError(e.message)) }, [])
  const running = status?.running
  useEffect(() => {
    if (!running) return
    const t = setInterval(() => { api('table:status').then(setStatus).catch((e) => setError(e.message)) }, 500)
    return () => clearInterval(t)
  }, [running])
  const tell = (what: 'start' | 'stop' | 'remove') => { setError(''); setSure(false); api('table:download', what).then(setStatus).catch((e) => setError(e.message)) }
  const problem = error || status?.problem
  return (
    <section className="card">
      <h2 style={{ marginBottom: 4 }}>Endgame tables</h2>
      <div className="setting">
        <div>
          <b>Endings with 5 pieces</b>
          <p className="small muted">
            Tables hold the exact result of every position. The ones for up to 4 pieces come with ChessLab. {status?.complete ? `Those for 5 pieces are on this computer and take ${mb(status.total)}.`
              : `Those for 5 pieces, such as a rook and pawn against a rook, are a download of ${status ? mb(status.total) : 'about 980 MB'} from Lichess.`}
          </p>
        </div>
        {status && (running ? <button className="btn" onClick={() => tell('stop')}>Stop</button>
          : status.complete ? (sure ? <div className="row"><button className="btn quiet" onClick={() => setSure(false)}>Keep them</button><button className="btn danger" onClick={() => tell('remove')}>Delete</button></div> : <button className="btn" onClick={() => setSure(true)}><Trash2 size={17} /> Delete</button>)
          : <button className="btn" onClick={() => tell('start')}><Download size={17} /> {status.done ? 'Go on' : 'Download'}</button>)}
      </div>
      {status && !status.complete && (running || status.done > 0) && (
        <div className="stack" style={{ gap: 6 }}>
          <progress aria-label="Download" max={status.total} value={status.done} />
          <p className="small muted num">{mb(status.done)} of {mb(status.total)}{running ? '' : ', stopped'}</p>
        </div>
      )}
      {problem && <div className="note bad" role="alert">{problem}</div>}
    </section>
  )
}
