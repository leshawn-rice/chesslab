import { useState } from 'react'
import { Link } from 'react-router-dom'
import { LLAMA_CPP, type CustomBot } from '@shared/bots'
import { api } from '../api'
import { useApp } from '../state'
import { ModelPicker } from '../components/ModelPicker'
import { Unreadable } from '../components/Unreadable'
import { Badge, PageHeader } from '../components/ui'

const newId = () => `custom-${crypto.randomUUID()}`
const blank = {
  uci: (): CustomBot => ({ id: newId(), kind: 'uci', name: '', badge: 'E', blurb: 'My own engine.', command: '', args: [], moveTimeMs: 1000, options: {} }),
  llm: (): CustomBot => ({ id: newId(), kind: 'llm', name: '', badge: 'AI', blurb: 'A language model.', baseUrl: LLAMA_CPP, model: '', temperature: 0.4 })
}
const readOptions = (t: string) => Object.fromEntries(t.split('\n').map((l) => l.split('=')).filter((p) => p.length > 1 && p[0].trim()).map(([k, ...v]) => [k.trim(), v.join('=').trim()]))

export function Bots() {
  const { bots, setBots } = useApp()
  const mine = bots.filter((b): b is CustomBot => b.id.startsWith('custom-'))
  const [draft, setDraft] = useState<CustomBot | null>(null)
  const [removing, setRemoving] = useState('')
  return (
    <div className="page">
      <PageHeader title="My bots" section="bots" sub="Play against your own engines and models. ChessLab checks every move they make against the rules." />
      <Unreadable kind="custom_bots" after={bots} />
      {mine.map((b) => (
        <div key={b.id} className="card row">
          <Badge bot={b} />
          <span className="grow"><b>{b.name}</b><br /><span className="small muted">{b.kind === 'uci' ? b.command : b.baseUrl === LLAMA_CPP ? `${b.model}, run by ChessLab` : `${b.model} at ${b.baseUrl}`}</span></span>
          {removing === b.id ? <><button className="btn sm danger" onClick={async () => { setBots(await api('bots:delete', b.id)); setDraft(null) }}>Yes, remove</button><button className="btn sm quiet" onClick={() => setRemoving('')}>Keep</button></>
            : <><Link className="btn sm primary" to={`/play?bot=${b.id}`}>Play</Link><button className="btn sm" onClick={() => setDraft(b)}>Edit</button><button className="btn sm quiet" onClick={() => setRemoving(b.id)}>Remove</button></>}
        </div>
      ))}
      {draft ? <Editor key={draft.id} initial={draft} onClose={() => setDraft(null)} /> : (
        <div className="courses">
          <button className="card stack" onClick={() => setDraft(blank.uci())}><span className="row"><Badge bot={{ kind: 'uci' }} /><h2 className="h3">Add a chess engine</h2></span><p className="muted">Any program that speaks UCI, the usual protocol for chess engines. Leela Chess Zero and other builds of Stockfish both do.</p></button>
          <button className="card stack" onClick={() => setDraft(blank.llm())}><span className="row"><Badge bot={{ kind: 'llm' }} /><h2 className="h3">Add a language model</h2></span><p className="muted">A model file that ChessLab runs for you with llama.cpp, a local server such as Ollama or LM Studio, or an online service with an API key. Most of these play weakly.</p></button>
        </div>
      )}
    </div>
  )
}

function Editor({ initial, onClose }: { initial: CustomBot; onClose(): void }) {
  const { setBots } = useApp()
  const [bot, setBot] = useState(initial)
  const [rating, setRating] = useState(initial.rating?.toString() ?? '')
  const [args, setArgs] = useState(initial.kind === 'uci' ? initial.args.join('\n') : '')
  const [options, setOptions] = useState(initial.kind === 'uci' ? Object.entries(initial.options).map(([k, v]) => `${k}=${v}`).join('\n') : '')
  const [status, setStatus] = useState<{ kind: string; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const set = (p: object) => setBot((b) => ({ ...b, ...p }) as CustomBot)

  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    setStatus(null)
    try { await fn() } catch (e) { setStatus({ kind: 'bad', text: (e as Error).message }) } finally { setBusy(false) }
  }
  const complete = (): CustomBot => {
    const b = { ...bot, name: bot.name.trim(), rating: rating ? Number(rating) : undefined } as CustomBot
    if (b.kind === 'uci') { b.args = args.split('\n').map((a) => a.trim()).filter(Boolean); b.options = readOptions(options) }
    return b
  }
  const missing = !bot.name.trim() || (bot.kind === 'uci' ? !bot.command : !bot.model)
  return (
    <div className="card stack" style={{ gap: 16, maxWidth: 720, padding: 24 }}>
      <h2>{bot.kind === 'uci' ? 'Chess engine' : 'Language model'}</h2>
      <label className="field">Name<input value={bot.name} maxLength={40} onChange={(e) => set({ name: e.target.value })} /></label>
      {bot.kind === 'uci' ? (
        <>
          <div className="field small muted">Program
            <div className="row"><input className="grow" readOnly aria-label="Program" value={bot.command} placeholder="No program chosen" />
              <button className="btn" onClick={() => run(async () => { const f = await api('bots:pickProgram'); if (f) set({ command: f, name: bot.name || f.split(/[\\/]/).pop()!.replace(/\.exe$/i, '') }) })}>Browse…</button></div>
          </div>
          <div className="note bad"><b>An engine is a program with full access.</b> It runs like any other program you start: it can read, change and send your files. ChessLab does not check or limit it, so only add engines from a source you trust. ChessLab asks once more before it starts one.</div>
          <label className="field">Thinking time per move, in milliseconds<input type="number" min={50} max={60000} value={bot.moveTimeMs} onChange={(e) => set({ moveTimeMs: Number(e.target.value) })} /></label>
          <label className="field">Engine options, one per line (for example, Skill Level=5)<textarea rows={3} value={options} onChange={(e) => setOptions(e.target.value)} /></label>
          <label className="field">Command-line arguments, one per line (for example, --weights=C:\maia\maia-1500.pb.gz)<textarea rows={2} value={args} onChange={(e) => setArgs(e.target.value)} /></label>
        </>
      ) : (
        <>
          <ModelPicker use="bot" url={bot.baseUrl} model={bot.model} onChange={(n) => set({ baseUrl: n.url, model: n.model, name: bot.name || n.model.replace(/^.*\//, '').replace(/\.gguf$/i, '').slice(0, 40) })} />
          <label className="field">Randomness: {bot.temperature}<input type="range" min={0} max={1.5} step={0.1} value={bot.temperature} onChange={(e) => set({ temperature: Number(e.target.value) })} /></label>
        </>
      )}
      <label className="field">Approximate rating, if you know it. Games against unrated bots do not change your rating.<input type="number" min={100} max={4000} value={rating} onChange={(e) => setRating(e.target.value)} /></label>
      {status && <div className={`note ${status.kind}`} role="status">{status.text}</div>}
      <div className="row">
        <button className="btn primary" disabled={missing || busy} onClick={() => run(async () => { setBots(await api('bots:save', complete())); onClose() })}>Save</button>
        <button className="btn" disabled={missing || busy} onClick={() => run(async () => { const r = await api('bots:test', complete()); setStatus({ kind: r.ok ? 'good' : 'bad', text: r.message }) })}>{busy ? 'Working…' : 'Test'}</button>
        <button className="btn quiet" onClick={onClose}>Cancel</button>
      </div>
    </div>
  )
}
