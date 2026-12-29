import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { FileUp } from 'lucide-react'
import type { RivalMade } from '@shared/api'
import { goodUsername, PERIODS, SITE_NAMES, SITES, type Site } from '@shared/sites'
import { api } from '../api'
import { useApp } from '../state'
import { Unreadable } from '../components/Unreadable'
import { PageHeader, Segmented } from '../components/ui'

type Source = Site | 'file'
/** Makes an opponent out of somebody else's games. Those games are never added to the person's own. */
export function CopyPlayer() {
  const { setBots } = useApp()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [source, setSource] = useState<Source>(SITES.find((s) => s === params.get('site')) ?? 'chesscom')
  const [name, setName] = useState(params.get('name') ?? '')
  const [days, setDays] = useState(365)
  const [text, setText] = useState('')
  const [players, setPlayers] = useState<{ name: string; games: number }[] | null>(null)
  const [running, setRunning] = useState<{ done: number; online: boolean } | null>(null)
  const [error, setError] = useState('')
  useEffect(() => window.chesslab.onImportProgress((done) => setRunning((r) => r && { ...r, done })), [])
  const run = async (online: boolean, work: () => Promise<void>) => {
    setError(''); setRunning({ done: 0, online })
    try { await work() } catch (e) { setError((e as Error).message) } finally { setRunning(null) }
  }
  const made = ({ id, bots, problem }: RivalMade) => { setBots(bots); navigate(`/double/${encodeURIComponent(id)}`, { replace: true, state: { problem } }) }
  const read = (texts?: string[]) => run(false, async () => { const found = await (texts ? api('rivals:read', texts) : api('rivals:read')); if (found) setPlayers(found) })
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (source === 'file') return void read([text])
    if (!goodUsername(name.trim())) return setError('A username has only letters, numbers, dashes and underscores.')
    void run(true, async () => made(await api('rivals:fetch', { site: source, username: name.trim(), days })))
  }
  return (
    <div className="page narrow">
      <PageHeader title="Copy a player" sub="Make a bot that opens the way another player does, for example someone you are about to meet. Their games do not count in your statistics." back={{ to: '/play', label: 'Play' }} />
      <Unreadable kind="rivals" />
      {running ? (
        <section className="card stack" role="status" aria-label="Getting games">
          <div className="row"><h2 className="grow">{running.online ? 'Getting their games' : 'Reading games'}</h2>{running.online && <button className="btn sm" onClick={() => void api('sites:cancel')}>Stop</button>}</div>
          <div className="bar busy" />
          <p className="small muted num">{running.done ? `${running.done.toLocaleString('en-US')} so far` : 'Starting…'}</p>
        </section>
      ) : players ? (
        <section className="card stack">
          <h2>Whom do you want to copy?</h2>
          {error && <p className="note bad" role="alert">{error}</p>}
          <div className="stack" style={{ gap: 8 }}>{players.map((p) => <button key={p.name} className="btn row" onClick={() => void run(false, async () => made(await api('rivals:make', p.name)))}><span className="grow" style={{ textAlign: 'left' }}>{p.name}</span><span className="muted num">{p.games} {p.games === 1 ? 'game' : 'games'}</span></button>)}</div>
          <button className="btn quiet" onClick={() => { setPlayers(null); setError('') }}>Choose other games</button>
        </section>
      ) : (
        <form className="card stack" style={{ gap: 18 }} onSubmit={submit}>
          <Segmented fill label="Where are their games?" value={source} onChange={(s) => { setSource(s); setError('') }} options={[...SITES.map((s) => [s, SITE_NAMES[s]] as const), ['file', 'File or text']]} />
          {source === 'file' ? (
            <>
              <div className="dropzone"><FileUp size={26} aria-hidden /><p><b>Choose PGN files with their games</b><br /><span className="small muted">Collections of a famous player’s games work well.</span></p><button type="button" className="btn" onClick={() => void read()}>Choose files</button></div>
              <label className="field">Or paste their games<textarea rows={5} className="mono small" spellCheck={false} value={text} onChange={(e) => setText(e.target.value)} /></label>
              {error && <p className="note bad" role="alert">{error}</p>}
              <button className="btn primary start" disabled={!text.trim()}>Read the games</button>
            </>
          ) : (
            <>
              <label className="field">Their {SITE_NAMES[source]} username<input value={name} maxLength={30} spellCheck={false} autoComplete="off" aria-invalid={!!error} onChange={(e) => { setName(e.target.value); setError('') }} /></label>
              {error && <p className="note bad" role="alert">{error}</p>}
              <div className="field"><span aria-hidden>How far back</span><Segmented fill label="How far back" value={days} onChange={setDays} options={PERIODS} /></div>
              <button className="btn primary start" disabled={!name.trim()}>Get their games</button>
              <p className="small faint">ChessLab sends this username to {SITE_NAMES[source]} and reads that player’s public games and ratings.</p>
            </>
          )}
        </form>
      )}
    </div>
  )
}
