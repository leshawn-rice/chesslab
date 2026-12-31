import { useEffect, useRef, useState } from 'react'
import { LLAMA_CPP } from '@shared/bots'
import { COACH_MODELS } from '@shared/coach-model'
import { api } from '../api'
import { useApp } from '../state'
import { EasyCoach } from './EasyCoach'
import { ModelPicker } from './ModelPicker'
import { useKept } from './useKept'

type Form = { url: string; model: string; status: { kind: string; text: string } | null; busy: boolean; /** The person changed something. */ chosen?: boolean } | null
const NO_FORM: Form = null

/** The coach's language model: the easy way first, and everything else for people who know what they want. */
export function CoachSetup() {
  const { settings } = useApp()
  const [form] = useKept<Form>('coach-form', NO_FORM)
  const [open] = useState(!!form || (!!settings.coachModel && !COACH_MODELS.some((m) => m.file === settings.coachModel)))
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
  // An unfinished form stays when someone leaves, for example to turn the internet on. A typed API key does not.
  const [form, setForm] = useKept<Form>('coach-form', NO_FORM)
  const [first] = useState({ url: settings.coachUrl || LLAMA_CPP, model: settings.coachModel ?? '', status: null, busy: false })
  const coach = form ?? first, { status, busy } = coach
  const change = (next: Partial<NonNullable<Form>>) => setForm((now) => ({ ...(now ?? first), ...next }))
  const on = !!settings.coachModel
  const saved = useRef(settings)
  saved.current = settings
  useEffect(() => () => setForm((now) => {
    if (!now || now.busy) return now
    const { coachUrl, coachModel } = saved.current
    const same = now.url === (coachUrl || LLAMA_CPP) && now.model === (coachModel ?? '')
    return same || !now.chosen ? null : { ...now, status: null }
  }), [setForm])

  const turnOn = async () => {
    const before = [settings.coachUrl ?? '', settings.coachModel ?? '']
    change({ busy: true, status: { kind: 'info', text: coach.url === LLAMA_CPP ? 'Loading the model. The first time can take a minute.' : 'Asking the model a test question.' } })
    try {
      await setSetting('coachUrl', coach.url)
      await setSetting('coachModel', coach.model)
      const answer = await api('coach:explain', { fen: 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3', played: 'Nf6', best: 'g6', evalBefore: '+0.2', evalAfter: '+M1', reply: 'h5f7' })
      change({ status: { kind: 'good', text: `The coach is on, and it said: “${answer}”` } })
    } catch (e) {
      // Keep whatever worked before.
      const back = await setSetting('coachUrl', before[0]).then(() => setSetting('coachModel', before[1])).then(() => true, () => false)
      change({ status: { kind: 'bad', text: `${(e as Error).message}${before[1] && back ? ' The model you used before is on again.' : ''}` } })
    } finally { change({ busy: false }) }
  }
  return (
    <>
      <ModelPicker use="coach" url={coach.url} model={coach.model} onChange={(next, auto) => change(auto ? next : { ...next, chosen: true })} />
      {status && <div className={`note ${status.kind}`} role="status">{status.text}</div>}
      <div className="row">
        <button className="btn primary" disabled={busy || !coach.model} onClick={turnOn}>{busy ? 'Testing…' : on ? 'Save and test' : 'Turn on and test'}</button>
        {on && <button className="btn quiet" onClick={() => { void setSetting('coachModel', ''); change({ status: null }) }}>Stop using the model</button>}
      </div>
    </>
  )
}
