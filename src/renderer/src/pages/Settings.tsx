import { useState } from 'react'
import { LLAMA_CPP } from '@shared/bots'
import { api } from '../api'
import { readPlacement } from '@shared/placement'
import { Link } from 'react-router-dom'
import { useApp } from '../state'
import { BOARD_COLORS } from '../components/Board'
import { AudioSettings } from '../components/AudioSettings'
import { ModelPicker } from '../components/ModelPicker'
import { PIECES } from '../components/pieces'
import { PageHeader, Segmented } from '../components/ui'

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
    <div className="page narrow">
      <PageHeader title="Settings" />
      <section className="card">
        <h2 style={{ marginBottom: 4 }}>Appearance</h2>
        <div className="setting">
          <div><b>Theme</b><p className="small muted">Changes the whole app.</p></div>
          <Segmented label="Theme" value={theme} onChange={(v) => void setSetting('theme', v)} options={[['dark', 'Dark'], ['light', 'Light']]} />
        </div>
        <div className="setting">
          <div><b>Board</b><p className="small muted">Used in lessons, games and puzzles.</p></div>
          <div className="swatches" role="group" aria-label="Board">{Object.entries(BOARD_COLORS).map(([k, b]) => (
            <button key={k} className={`swatch ${board === k ? 'on' : ''}`} aria-pressed={board === k} onClick={() => setSetting('board', k)}>
              <i aria-hidden>{[b.light, b.dark, b.dark, b.light].map((c, i) => <span key={i} style={{ background: c }}>{i === 1 && PIECES.wN()}{i === 0 && PIECES.bP()}</span>)}</i>{b.name}
            </button>
          ))}</div>
        </div>
      </section>
      <section className="card">
        <h2 style={{ marginBottom: 4 }}>Your level</h2>
        <div className="setting">
          <div><b>Placement</b><p className="small muted">{readPlacement(settings.placement)?.rating ? `Last time it gave you ${readPlacement(settings.placement)!.rating}. ` : ''}Taking it sets your playing and puzzle ratings again. Your games and lessons stay.</p></div>
          <Link className="btn" to="/placement">{readPlacement(settings.placement)?.rating ? 'Take it again' : 'Find my level'}</Link>
        </div>
      </section>
      <AudioSettings />
      <section className="card stack" style={{ gap: 14 }}>
        <div className="row"><h2 className="grow">Coach</h2><span className={`tag ${on ? 'good' : ''}`}>{on ? 'On' : 'Off'}</span></div>
        <p className="muted">A language model can put the engine's findings into words when you review a game. Stockfish still does the analysis. Models sometimes explain things wrongly.</p>
        <ModelPicker url={coach.url} model={coach.model} onChange={setCoach} />
        {status && <div className={`note ${status.kind}`} role="status">{status.text}</div>}
        <div className="row">
          <button className="btn primary" disabled={busy || !coach.model} onClick={turnOn}>{busy ? 'Testing…' : on ? 'Save and test' : 'Turn on and test'}</button>
          {on && <button className="btn quiet" onClick={() => { void setSetting('coachModel', ''); setStatus(null) }}>Turn the coach off</button>}
        </div>
      </section>
      <p className="small faint">ChessLab is free software under the GNU GPL, version 3 or later. It includes Stockfish, llama.cpp, the Maia-2 network and puzzles from the Lichess open database. Your games and progress stay on this computer.</p>
    </div>
  )
}
