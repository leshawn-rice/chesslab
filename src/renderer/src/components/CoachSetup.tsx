import { useState } from 'react'
import { LLAMA_CPP } from '@shared/bots'
import { api } from '../api'
import { useApp } from '../state'
import { ModelPicker } from './ModelPicker'

/** Chooses the coach's language model, and tries it before keeping it. */
export function CoachSetup() {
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
