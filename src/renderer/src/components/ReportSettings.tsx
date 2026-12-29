import { useEffect, useState } from 'react'
import { Copy, Trash2 } from 'lucide-react'
import { reportText, type CoachReport } from '@shared/reports'
import { api } from '../api'
import { Unreadable } from './Unreadable'

/** What the person reported as wrong. Nothing is sent anywhere, so copying is how a report gets to someone else. */
export function ReportSettings() {
  const [reports, setReports] = useState<CoachReport[]>([])
  const [message, setMessage] = useState('')
  useEffect(() => { api('reports:list').then(setReports).catch((e) => setMessage((e as Error).message)) }, [])
  if (!reports.length && !message) return <Unreadable kind="reports" after={reports} />
  const copy = async () => {
    try { await navigator.clipboard.writeText(reports.map(reportText).join('\n\n')); setMessage('Copied.') } catch { setMessage('Your system did not allow copying.') }
  }
  const remove = (id: string) => { api('reports:delete', id).then(setReports).catch((e) => setMessage((e as Error).message)) }
  return (
    <section className="card stack" data-testid="reports">
      <div className="row"><h2 className="grow">Reported mistakes</h2>{reports.length > 0 && <button className="btn sm" onClick={() => void copy()}><Copy size={15} aria-hidden /> Copy all</button>}</div>
      <p className="small muted">What you reported as wrong in the coach's explanations. The reports are only on this computer.</p>
      <Unreadable kind="reports" after={reports} />
      {reports.map((r) => (
        <div key={r.id} className="setting">
          <div><p>{r.said}</p>{r.note && <p className="small muted">You wrote: {r.note}</p>}<p className="small faint">{new Date(r.at).toLocaleDateString('en-US', { dateStyle: 'medium' })}</p></div>
          <button className="btn sm quiet icon" aria-label={`Delete the report from ${new Date(r.at).toLocaleString('en-US')}`} title="Delete" onClick={() => remove(r.id)}><Trash2 size={16} /></button>
        </div>
      ))}
      {message && <p className="small muted" role="status">{message}</p>}
    </section>
  )
}
