import { canUseModel } from '@shared/bots'
import { useEffect, useRef } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useApp } from '../state'
import { audioSettings } from '../audio'
import { PlanGame } from '../components/PlanGame'
import { CoachSetup } from '../components/CoachSetup'
import { PageHeader, Segmented } from '../components/ui'

export function CoachPage() {
  const { games, settings, setSetting } = useApp()
  const on = canUseModel(settings)
  const last = games.find((g) => g.botId !== 'imported' && g.result !== '*' && g.moves.length > 0)
  // A link from a game leads straight to the setup.
  const [params] = useSearchParams()
  const box = useRef<HTMLElement>(null)
  useEffect(() => { if (params.has('setup')) setTimeout(() => box.current?.scrollIntoView(), 60) }, [])
  const { voiceOn } = audioSettings(settings)
  const setup = (
    <section ref={box} className="card stack" style={{ gap: 14 }}>
      <div className="row"><h2 className="grow">{on ? 'The coach’s model' : 'Get fuller answers'}</h2><span className={`tag ${on ? 'good' : ''}`}>{on ? 'On' : 'Optional'}</span></div>
      {on ? <p className="muted">Stockfish does the analysis, and this model puts it into words. Models sometimes explain things wrongly.</p> : <>
        <p className="muted">The coach works without this. With a language model, it also explains more, answers your questions, and sets up games you ask for in your own words.</p>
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
      <PageHeader title="Coach" section="coach" sub="The coach talks about your moves in its own games, in reviews, and when you play on from a review. It stays silent in your games against other bots." />
      <PlanGame />
      <section className="card settings">
        <div className="setting"><div><b>Review with the coach</b><p className="small muted">{last ? `Your last game was against ${last.botName}. ${last.ending}.` : 'Finish a game first, then go through it together.'}</p></div>{last && <Link className="btn" to={`/review/${last.id}`}>Review it</Link>}</div>
        <div className="setting"><div><b>Speak comments aloud</b><p className="small muted">{voiceOn ? 'You can also mute the coach during a game.' : 'The voice is off in Settings.'}</p></div>
          <Segmented label="Speak comments aloud" value={voiceOn && settings.coachVoice !== 'off' ? 'on' : 'off'} onChange={(v) => void (async () => { if (v === 'on' && !voiceOn) await setSetting('voiceOn', 'on'); await setSetting('coachVoice', v) })()} options={[['on', 'On'], ['off', 'Off']]} /></div>
      </section>
      {setup}
    </div>
  )
}
