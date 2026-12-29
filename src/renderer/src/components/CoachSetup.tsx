import { useState } from 'react'
import { LLAMA_CPP } from '@shared/bots'
import { COACH_MODELS } from '@shared/coach-model'
import { api } from '../api'
import { useApp } from '../state'
import { EasyCoach } from './EasyCoach'
import { ModelPicker } from './ModelPicker'

/** The coach's language model: the easy way first, and everything else for people who know what they want. */
export function CoachSetup() {
  const { settings } = useApp()
  const [open] = useState(!!settings.coachModel && !COACH_MODELS.some((m) => m.file === settings.coachModel))
  return (
    <>
      <EasyCoach />
      <details className="more" open={open}>
        <summary>Use another model, a server or an API key</summary>
        <div className="stack" style={{ gap: 14, paddingTop: 12 }}><OwnModel /></div>
      </details>
    </>
  )
}

/** Chooses the coach's language model, and tries it before keeping it. */
function OwnModel() {
  const { settings, setSetting } = useApp()
  const [coach, setCoach] = useState({ url: settings.coachUrl || LLAMA_CPP, model: settings.coachModel ?? '' })
  const [status, setStatus] = useState<{ kind: string; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const on = !!settings.coachModel

  const turnOn = async () => {
    setBusy(true)
    const before = [settings.coachUrl ?? '', settings.coachModel ?? '']
    setStatus({ kind: 'info', text: coach.url === LLAMA_CPP ? 'Loading the model. The first time can take a minute.' : 'Asking the model a test question.' })
    try {
      await setSetting('coachUrl', coach.url)
      await setSetting('coachModel', coach.model)
      const answer = await api('coach:explain', { fen: 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3', played: 'Nf6', best: 'g6', evalBefore: '+0.2', evalAfter: '+M1', reply: 'h5f7' })
      setStatus({ kind: 'good', text: `The coach is on, and it said: “${answer}”` })
    } catch (e) {
      // Keep whatever worked before.
      await setSetting('coachUrl', before[0])
      await setSetting('coachModel', before[1])
      setStatus({ kind: 'bad', text: (e as Error).message })
    } finally { setBusy(false) }
  }
  return (
    <>
      <ModelPicker use="coach" url={coach.url} model={coach.model} onChange={setCoach} />
      {status && <div className={`note ${status.kind}`} role="status">{status.text}</div>}
      <div className="row">
        <button className="btn primary" disabled={busy || !coach.model} onClick={turnOn}>{busy ? 'Testing…' : on ? 'Save and test' : 'Turn on and test'}</button>
        {on && <button className="btn quiet" onClick={() => { void setSetting('coachModel', ''); setStatus(null) }}>Stop using the model</button>}
      </div>
    </>
  )
}
