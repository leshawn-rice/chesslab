import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { Download, Pause, Play, Trash2 } from 'lucide-react'
import { COACH_MODELS, fitOf, gb, LICENSE_NAME, ownCard, timeLeft, tooFull, TOO_SLOW, whyWeak, type CoachModelStatus } from '@shared/coach-model'
import { canUseModel } from '@shared/bots'
import { api } from '../api'
import { useApp } from '../state'

interface Setup { status: CoachModelStatus | null; error: string; look(): void; tell(what: 'start' | 'pause' | 'remove', id?: string, alone?: boolean): void }
const Ctx = createContext<Setup | null>(null)
const BUSY = ['downloading', 'checking', 'testing']

/** Follows the setup of the coach's model on every screen, so that the coach is on as soon as it is done. */
export function CoachModelProvider({ children }: { children: ReactNode }) {
  const { reload } = useApp()
  const [status, setStatus] = useState<CoachModelStatus | null>(null)
  const [error, setError] = useState('')
  const was = useRef(false)
  const take = useCallback((s: CoachModelStatus) => { setStatus(s); setError('') }, [])
  const fail = useCallback((e: Error) => setError(e.message), [])
  const look = useCallback(() => { api('model:status').then(take, fail) }, [take, fail])
  const tell = useCallback((what: 'start' | 'pause' | 'remove', id?: string, alone?: boolean) => {
    api('model:setup', what, id, alone).then((s) => { take(s); if (what === 'remove') void reload() }, fail)
  }, [take, fail, reload])
  const busy = !!status && BUSY.includes(status.state)
  useEffect(() => {
    if (was.current && !busy) void reload()
    was.current = busy
    if (!busy) return
    const t = setInterval(look, 700)
    return () => clearInterval(t)
  }, [busy, look, reload])
  return <Ctx.Provider value={{ status, error, look, tell }}>{children}</Ctx.Provider>
}

const WITHOUT = 'The coach still talks about every move in its own games and in reviews, with facts from Stockfish and the rules, and it can read them aloud.'

/**
 * Sets up a language model for the coach with one button.
 * On Home it is an offer that can be turned down, and it goes away once the coach is set up.
 */
export function EasyCoach({ home = false }: { home?: boolean }) {
  const { settings, setSetting } = useApp()
  const { status: s, error, look, tell } = useContext(Ctx)!
  const [sure, setSure] = useState(false)
  const [shown, setShown] = useState(false)
  // Someone who uses another model, or none on purpose, is left alone on Home.
  const quiet = home && (settings.coachOffer === 'off' || (canUseModel(settings) && !shown))
  useEffect(() => { if (!quiet) look() }, [quiet, look, settings.coachModel, settings.coachUrl])
  const busy = !!s && BUSY.includes(s.state)
  // The result stays on Home until the person leaves the screen.
  useEffect(() => { if (busy) setShown(true) }, [busy])
  if (!s || quiet) return error && !home ? <div className="note bad" role="alert">{error}</div> : null

  const { model, computer } = s
  const fit = fitOf(model, computer), card = ownCard(computer), other = COACH_MODELS.find((m) => m.id !== model.id && fitOf(m, computer) === 'fast')
  const problem = error || s.problem
  if (home && s.state === 'none' && fit === 'weak' && !problem) return null

  const title = s.state === 'ready' ? (s.on ? 'The coach can talk with you' : s.problem ? 'The coach’s model did not pass its test' : 'The coach’s model is ready') : 'Let the coach talk with you'
  const start = (id = model.id) => { setSure(false); tell('start', id) }
  const body = () => {
    if (s.state === 'none' && fit === 'weak') return (
      <div className="note info" data-testid="too-weak">
        <b>This computer is not strong enough for a language model.</b>
        {whyWeak(computer)} {WITHOUT}
      </div>
    )
    if (s.state === 'none') return <>
      <p className="muted">ChessLab can download a free language model. With it, the coach explains moves in its own words, answers your questions, and sets up games you ask for. It runs on this computer, so you need no account, it costs nothing, and it works without internet afterward.</p>
      <p className="small muted">{fit === 'fast' ? `Your ${card!.name} is a good fit, so answers should be quick.` : 'This computer has no separate graphics card that fits, so answers are slower. A fast processor took about 6 seconds an answer in our test, and others can take much longer. The test at the end shows how quick yours is, and you can turn the model off again.'}</p>
      {tooFull(s) && <div className="note bad" role="alert">Your disk has {gb(s.disk!)} free, and this needs about {gb(model.bytes + 1e9)}. Make some room first.</div>}
      <div className="row wrap">
        <button className={`btn ${home ? '' : 'primary'}`} disabled={tooFull(s)} onClick={() => start()}><Download size={17} /> Set up the coach</button>
        {home && <button className="btn quiet" onClick={() => void setSetting('coachOffer', 'off')}>No, thanks</button>}
      </div>
      <p className="small faint">{gb(model.bytes)} to download{s.disk === null ? '' : `, with ${gb(s.disk)} free on your disk`}. You can pause it and go on later, and ChessLab works as usual meanwhile.</p>
      <details className="more">
        <summary>About the model</summary>
        <div className="stack small" style={{ gap: 8, paddingTop: 10 }}>
          <p>{model.name} is made by Google and comes from huggingface.co, which sees your internet address like any website. ChessLab sends nothing about you. Its license is {LICENSE_NAME}, which lets anyone use it for free: www.apache.org/licenses/LICENSE-2.0.</p>
          <p>Stockfish does the chess analysis, and the model puts it into words. ChessLab checks its comments against the facts, but it can still explain something wrongly.</p>
          {!home && other && other.bytes < model.bytes && <div className="stack" style={{ gap: 8 }}>
            <p>{other.name} is a smaller choice, with {gb(other.bytes)} to download. In our tests it answered twice as fast, and made small mistakes more often.</p>
            <button className="btn start" onClick={() => start(other.id)}>Set up {other.name} instead</button>
          </div>}
        </div>
      </details>
    </>
    if (s.state === 'downloading' || s.state === 'paused') return <>
      <progress aria-label="Download" max={model.bytes} value={s.done} />
      <div className="row wrap">
        <p className="small muted num grow">{gb(s.done)} of {gb(model.bytes)}{s.state === 'paused' ? ', paused' : s.speed ? `, ${timeLeft(model.bytes - s.done, s.speed)} left` : ''}</p>
        {s.state === 'downloading' ? <button className="btn" onClick={() => tell('pause')}><Pause size={17} /> Pause</button> : <>
          <button className="btn quiet" onClick={() => tell('remove')}>Cancel the download</button>
          <button className="btn primary" onClick={() => start()}><Play size={17} /> Go on</button>
        </>}
      </div>
      {s.state === 'downloading' && <p className="small faint">You can use ChessLab meanwhile. If you close it, the download waits for you.</p>}
    </>
    if (s.state === 'checking') return <p className="muted">Checking that the file arrived complete. This takes under a minute.</p>
    if (s.state === 'testing') return <p className="muted">Trying it out. The first start can take a minute or two.</p>
    return <>
      {s.test ? <div className="note good">
        <b>It works. Here is what the coach says about a well-known mistake:</b>
        “{s.test.text}”
      </div> : s.on && <p className="muted">It runs on this computer with {model.name}{s.alone ? ', without the graphics card' : ''}. Stockfish does the analysis, and the model puts it into words. It can still explain something wrongly.</p>}
      {s.test && s.test.seconds > TOO_SLOW && <p className="muted">That took {Math.round(s.test.seconds)} seconds, which is slow for a game. If it bothers you, stop using the model. {WITHOUT}</p>}
      {!s.on && <p className="muted">{model.name} is on this computer, and the coach does not use it right now.</p>}
      {!home && (sure ? <div className="row wrap"><p className="grow">Delete the model? You would have to download {gb(model.bytes)} again.</p><button className="btn quiet" onClick={() => setSure(false)}>Keep it</button><button className="btn danger" onClick={() => { setSure(false); tell('remove') }}>Delete</button></div>
        : <div className="row wrap">
          {s.on ? <button className="btn" onClick={() => void setSetting('coachModel', '')}>Stop using it</button> : <button className="btn primary" onClick={() => start()}>Turn it on</button>}
          {s.alone && <button className="btn" onClick={() => tell('start', model.id, false)}>Use the graphics card again</button>}
          <button className="btn quiet" onClick={() => setSure(true)}><Trash2 size={17} /> Delete the model</button>
        </div>)}
    </>
  }
  const inside = <>
    {body()}
    {problem && <div className="note bad" role="alert">{problem}</div>}
    {s.tryAlone && !busy && <div className="stack" style={{ gap: 8 }}><p className="muted">It may still run on the processor alone. That is slower, and nothing has to be downloaded again.</p><button className="btn start" onClick={() => tell('start', model.id, true)}>Try it without the graphics card</button></div>}
    <p className="sr" role="status">{{ none: '', downloading: 'Downloading the model.', paused: 'The download is paused.', checking: 'Checking the file.', testing: 'Trying the model out.', ready: s.on ? 'The coach is ready.' : '' }[s.state]}</p>
  </>
  if (!home) return <div className="stack" data-testid="easy-coach">{inside}</div>
  return <section className="card stack" data-testid="easy-coach"><h2>{title}</h2>{inside}</section>
}
