import { useEffect, useId, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import type { AiStatus } from '@shared/api'
import { isLocal, LLAMA_CPP } from '@shared/bots'
import { api } from '../api'
import { useApp } from '../state'
import { useArrows } from './useArrows'
import { WhatIsSent } from './Privacy'

const SERVICES = [
  { name: 'Anthropic', url: 'https://api.anthropic.com/v1' },
  { name: 'OpenAI', url: 'https://api.openai.com/v1' },
  { name: 'Google Gemini', url: 'https://generativelanguage.googleapis.com/v1beta/openai' },
  { name: 'OpenRouter', url: 'https://openrouter.ai/api/v1' }
]
type Source = 'llama' | 'server' | 'online'
const sourceOf = (url: string): Source => (url === LLAMA_CPP ? 'llama' : url.startsWith('https:') ? 'online' : 'server')
const originOf = (url: string) => { try { return new URL(url).origin } catch { return '' } }

/** Chooses where a language model runs, and which one: inside ChessLab, on a local server, or online with a key. */
export function ModelPicker({ url, model, use, onChange }: { url: string; model: string; use: 'coach' | 'bot'; /** `auto` when nobody chose it. */ onChange: (next: { url: string; model: string }, auto?: boolean) => void }) {
  const list = useId()
  const offline = useApp().settings.offline === 'on'
  const [source, setSource] = useState<Source>(sourceOf(url))
  const [address, setAddress] = useState(url === LLAMA_CPP ? '' : url)
  const [ai, setAi] = useState<AiStatus | null>(null)
  const [key, setKey] = useState('')
  const [models, setModels] = useState<string[]>([])
  const [status, setStatus] = useState<{ kind: string; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { void api('ai:status').then(setAi) }, [])
  const known = ai?.llamaModels ?? []
  // Start with the first model ChessLab already has.
  const suggestion = source === 'llama' && !model ? known[0] : undefined
  useEffect(() => { if (suggestion) onChange({ url: LLAMA_CPP, model: suggestion }, true) }, [suggestion]) // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    setStatus(null)
    try { await fn() } catch (e) { setStatus({ kind: 'bad', text: (e as Error).message }) } finally { setBusy(false) }
  }
  const pick = (s: Source) => {
    setSource(s); setStatus(null); setModels([])
    const next = s === 'llama' ? LLAMA_CPP : s === 'online' ? SERVICES[0].url : 'http://localhost:11434/v1'
    setAddress(s === 'llama' ? '' : next)
    onChange({ url: next, model: '' })
  }
  const move = (next: string) => { setAddress(next); setModels([]); setStatus(null); onChange({ url: next, model: '' }) }
  const find = () => run(async () => {
    const m = await api('bots:localModels', address)
    setModels(m)
    onChange({ url: address, model: m.includes(model) ? model : source === 'server' ? m[0] ?? '' : model })
    setStatus({ kind: 'info', text: m.length ? `Found ${m.length} ${m.length === 1 ? 'model' : 'models'}.` : 'It answered, but has no models yet.' })
  })
  const hasKey = !!ai?.keyOrigins.includes(originOf(address))
  const service = SERVICES.find((s) => s.url === address)
  const box = useRef<HTMLDivElement>(null)
  const keys = useArrows(box)
  return (
    <div className="stack">
      <div ref={box} {...keys} className="seg" role="group" aria-label="Where the model runs">
        {([['llama', 'Inside ChessLab'], ['server', 'Local server'], ['online', 'Online, with an API key']] as const).map(([s, l]) => (
          <button key={s} className={`btn sm ${source === s ? 'on' : ''}`} aria-pressed={source === s} onClick={() => pick(s)}>{l}</button>
        ))}
      </div>
      {source === 'llama' && (
        <>
          <div className="row">
            <select className="grow" aria-label="Model file" value={model} onChange={(e) => onChange({ url: LLAMA_CPP, model: e.target.value })}>
              {!model && <option value="">No model file chosen</option>}
              {[...new Set([...(model ? [model] : []), ...known])].map((m) => <option key={m}>{m}</option>)}
            </select>
            <button className="btn" onClick={() => run(async () => { const s = await api('ai:pickModel'); setAi(s); if (s.picked) onChange({ url: LLAMA_CPP, model: s.picked }) })}>Browse…</button>
          </div>
          <p className="small faint">ChessLab runs llama.cpp with any GGUF model, for example one from Hugging Face. One model is loaded at a time, when it is needed, and it unloads after ten quiet minutes.</p>
        </>
      )}
      {source === 'online' && (
        <>
          <label className="field">Service
            <select value={service?.url ?? ''} onChange={(e) => move(e.target.value || 'https://')}>
              {SERVICES.map((s) => <option key={s.url} value={s.url}>{s.name}</option>)}
              <option value="">Another service</option>
            </select>
          </label>
          {!service && <label className="field">Service address<input value={address} onChange={(e) => move(e.target.value)} /></label>}
        </>
      )}
      {source === 'server' && (
        <>
          <label className="field">Server address<input value={address} onChange={(e) => move(e.target.value)} /></label>
          <p className="small faint">Ollama uses http://localhost:11434/v1 and LM Studio uses http://localhost:1234/v1.</p>
        </>
      )}
      {source !== 'llama' && (
        <>
          {hasKey ? (
            <div className="row"><span className="tag good">API key saved</span><button className="btn sm quiet" onClick={() => run(async () => setAi(await api('ai:setKey', { url: address, key: '' })))}>Remove key</button></div>
          ) : (
            <div className="row">
              <input className="grow" type="password" autoComplete="off" aria-label="API key" placeholder={source === 'online' ? 'API key' : 'API key, only if your server needs one'} value={key} onChange={(e) => setKey(e.target.value)} />
              <button className="btn" disabled={!key.trim() || !originOf(address)} onClick={() => run(async () => { setAi(await api('ai:setKey', { url: address, key })); setKey('') })}>Save key</button>
            </div>
          )}
          {source === 'online' && <p className="small faint">Your system encrypts the key on this computer.</p>}
          <div className="row">
            <label className="field grow">Model<input list={list} value={model} onChange={(e) => onChange({ url: address, model: e.target.value })} /></label>
            <button className="btn" style={{ alignSelf: 'flex-end' }} disabled={busy} onClick={find}>{busy ? 'Looking…' : 'Find models'}</button>
          </div>
          <WhatIsSent url={address} use={use} />
          {offline && !isLocal(address) && <div className="note bad">Internet is off under {use === 'coach' ? <Link to="/settings/privacy">Privacy in Settings</Link> : 'Privacy in Settings'}, so ChessLab does not use this model.</div>}
          <datalist id={list}>{models.map((m) => <option key={m} value={m} />)}</datalist>
        </>
      )}
      {status && <div className={`note ${status.kind}`} role="status">{status.text}</div>}
    </div>
  )
}
