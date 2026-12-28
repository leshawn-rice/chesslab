import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useApp } from '../state'
import { audioSettings } from '../audio'
import { CoachSetup } from '../components/CoachSetup'
import { PageHeader, Segmented } from '../components/ui'

export function CoachPage() {
  const { games, settings, setSetting } = useApp()
  const on = !!settings.coachModel && !!settings.coachUrl
  // Setup comes first until it is done. It stays where it was while it is being tested.
  const [setupFirst] = useState(!on)
  const last = games.find((g) => g.botId !== 'imported' && g.result !== '*' && g.moves.length > 0)
  const { voiceOn } = audioSettings(settings)
  const setup = (
    <section className="card stack" style={{ gap: 14 }}>
      <div className="row"><h2 className="grow">{on ? 'The coach’s model' : 'Give the coach a voice of its own'}</h2><span className={`tag ${on ? 'good' : ''}`}>{on ? 'On' : 'Off'}</span></div>
      {on ? <p className="muted">Stockfish does the analysis, and this model puts it into words. Models sometimes explain things wrongly.</p> : <>
        <p className="muted">The coach already gives short comments. With a language model, it explains more and answers your questions.</p>
        <ol className="steps">
          <li>Choose where the model runs. <b>Inside ChessLab</b> is private and free, and works offline.</li>
          <li>Pick a model file ending in .gguf, with <b>Browse</b> if it is not listed. Gemma 4 12B needs about 8 GB of graphics memory.</li>
          <li>Press <b>Turn on and test</b>. The first load can take a minute.</li>
        </ol>
      </>}
      <CoachSetup />
    </section>
  )
  return (
    <div className="page narrow">
      <PageHeader title="Coach" sub="The coach talks about your moves in its own games, in reviews, and when you play on from a review. It stays silent in your games against other bots." />
      {setupFirst && setup}
      <section className="card">
        <div className="setting"><div><b>Play the coach</b><p className="small muted">Pick a level. The coach plays at it and comments on every move you make.</p></div><Link className="btn primary" to="/play?bot=coach">Choose a level</Link></div>
        <div className="setting"><div><b>Review with the coach</b><p className="small muted">{last ? `Your last game was against ${last.botName}. ${last.ending}.` : 'Finish a game first, then go through it together.'}</p></div>{last && <Link className="btn" to={`/review/${last.id}`}>Review it</Link>}</div>
        <div className="setting"><div><b>Speak comments aloud</b><p className="small muted">{voiceOn ? 'You can also mute the coach during a game.' : 'The voice is off in Settings.'}</p></div>
          <Segmented label="Speak comments aloud" value={voiceOn && settings.coachVoice !== 'off' ? 'on' : 'off'} onChange={(v) => void (async () => { if (v === 'on' && !voiceOn) await setSetting('voiceOn', 'on'); await setSetting('coachVoice', v) })()} options={[['on', 'On'], ['off', 'Off']]} /></div>
      </section>
      {!setupFirst && setup}
    </div>
  )
}
