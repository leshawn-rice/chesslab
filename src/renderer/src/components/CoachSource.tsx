import { useId, useState } from 'react'
import { Flag } from 'lucide-react'
import type { SaidBy } from '@shared/reports'
import { formatEval, type Evaluation } from '@shared/review'
import { readLine } from './EngineLines'

/** A line of Stockfish's behind a comment. */
export interface Proof { label: string; fen: string; view: Evaluation }

const SOURCES: Record<SaidBy, { tag: string; tone: string; title: string }> = {
  checked: { tag: 'Checked', tone: 'good', title: 'ChessLab wrote this from the rules, Stockfish or a lesson.' },
  worded: { tag: 'Model, checked', tone: '', title: 'A language model wrote this. ChessLab compared it with the facts below, but may have missed something.' },
  unchecked: { tag: 'Not checked', tone: 'bad', title: 'A language model wrote this, and nothing in ChessLab could check it.' }
}

/** Who wrote something the coach said, what it rests on, and a way to report it as wrong. */
export function CoachSource({ by, facts, proof, onReport }: { by: SaidBy; facts: string[]; proof: Proof[]; onReport: (note: string) => Promise<void> }) {
  const [asking, setAsking] = useState(false)
  const [note, setNote] = useState('')
  const [state, setState] = useState<'' | 'saving' | 'saved' | 'failed'>('')
  const field = useId()
  const { tag, tone, title } = SOURCES[by], lines = proof.filter((p) => p.view.line?.length)
  const send = async () => {
    setState('saving')
    try { await onReport(note.trim()); setAsking(false); setState('saved') } catch { setState('failed') }
  }
  return (
    <div className="coach-source small">
      <div className="row wrap">
        <span className={`tag ${tone}`} title={title} data-testid="said-by">{tag}</span>
        {(facts.length > 0 || lines.length > 0) && (
          <details>
            <summary>What this is based on</summary>
            {by !== 'checked' && <p className="muted">{title}</p>}
            {facts.length > 0 && <ul>{facts.map((f) => <li key={f}>{f}</li>)}</ul>}
            {lines.map((p) => <p key={p.label} className="num" data-testid="proof"><b>{p.label}</b> <span className="muted">({formatEval(p.view)})</span> {readLine(p.fen, p.view.line!)}</p>)}
          </details>
        )}
        {state === 'saved' ? <span className="muted" role="status">Saved. Your reports are in Settings, under Coach.</span>
          : !asking && <button className="btn sm quiet" onClick={() => setAsking(true)}><Flag size={14} aria-hidden /> Report a mistake</button>}
      </div>
      {asking && (
        <form className="stack" style={{ gap: 6 }} onSubmit={(e) => { e.preventDefault(); void send() }}>
          <label htmlFor={field}>What is wrong with it? You can leave this empty.</label>
          <textarea id={field} rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
          <p className="muted">The report stays on this computer.</p>
          {state === 'failed' && <p role="alert">The report could not be saved.</p>}
          <div className="row"><button className="btn sm primary" disabled={state === 'saving'}>Save report</button><button type="button" className="btn sm" onClick={() => { setAsking(false); setState('') }}>Cancel</button></div>
        </form>
      )}
    </div>
  )
}
