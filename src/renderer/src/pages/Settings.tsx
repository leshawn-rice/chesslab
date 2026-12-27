import { useState } from 'react'
import { LLAMA_CPP } from '@shared/bots'
import { api } from '../api'
import { useApp } from '../state'
import { BOARD_COLORS } from '../components/Board'
import { AudioSettings } from '../components/AudioSettings'
import { ModelPicker } from '../components/ModelPicker'

export function SettingsPage() {
  const { settings, setSetting } = useApp()
  const [coach, setCoach] = useState({ url: settings.coachUrl || LLAMA_CPP, model: settings.coachModel ?? '' })
  const [status, setStatus] = useState<{ kind: string; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const on = !!settings.coachModel
  const theme = settings.theme ?? 'dark'
  const board = settings.board ?? 'green'

  const turnOn = async () => {
    setBusy(true)
    const before = [settings.coachUrl ?? '', settings.coachModel ?? '']
    setStatus({ kind: 'info', text: coach.url === LLAMA_CPP ? 'Loading the model. The first time can take a minute.' : 'Asking the model a test question.' })
    try {
      await setSetting('coachUrl', coach.url)
      await setSetting('coachModel', coach.model)
      const answer = await api('coach:explain', { fen: 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3', played: 'Nf6', best: 'g6', evalBefore: '+0.2', evalAfter: '+M1', reply: 'h5f7' })
      setStatus({ kind: 'good', text: `The coach is on. It said: “${answer}”` })
    } catch (e) {
      // Keep whatever worked before.
      await setSetting('coachUrl', before[0])
      await setSetting('coachModel', before[1])
      setStatus({ kind: 'bad', text: (e as Error).message })
    } finally { setBusy(false) }
  }
  return (
    <div className="page" style={{ maxWidth: 760 }}>
      <h1>Settings</h1>
      <div className="card stack">
        <h3>Appearance</h3>
        <div className="seg">{[['dark', 'Dark'], ['light', 'Light']].map(([v, l]) => <button key={v} className={`btn ${theme === v ? 'on' : ''}`} aria-pressed={theme === v} onClick={() => setSetting('theme', v)}>{l}</button>)}</div>
        <span className="eyebrow">Board</span>
        <div className="seg">{Object.entries(BOARD_COLORS).map(([k, b]) => (
          <button key={k} className={`btn ${board === k ? 'on' : ''}`} aria-pressed={board === k} onClick={() => setSetting('board', k)}>
            <span aria-hidden style={{ width: 28, height: 14, background: `linear-gradient(90deg, ${b.light} 50%, ${b.dark} 50%)`, borderRadius: 3 }} />{b.name}
          </button>
        ))}</div>
      </div>
      <AudioSettings />
      <div className="card stack">
        <div className="row"><h3 className="grow">Coach</h3><span className={`tag ${on ? 'good' : ''}`}>{on ? 'On' : 'Off'}</span></div>
        <p className="muted">A language model can put the engine's findings into words when you review a game. Stockfish still does the analysis. Models sometimes explain things wrongly.</p>
        <ModelPicker url={coach.url} model={coach.model} onChange={setCoach} />
        {status && <div className={`note ${status.kind}`} role="status">{status.text}</div>}
        <div className="row">
          <button className="btn primary" disabled={busy || !coach.model} onClick={turnOn}>{busy ? 'Testing…' : on ? 'Save and test' : 'Turn on and test'}</button>
          {on && <button className="btn quiet" onClick={() => { void setSetting('coachModel', ''); setStatus(null) }}>Turn the coach off</button>}
        </div>
      </div>
      <p className="small faint">ChessLab is free software under the GNU GPL, version 3 or later. It includes Stockfish, llama.cpp, the Maia-2 network and puzzles from the Lichess open database. Your games and progress stay on this computer.</p>
    </div>
  )
}
