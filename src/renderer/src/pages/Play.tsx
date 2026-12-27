import { useState } from 'react'
import { useNavigate, useSearchParams, Link } from 'react-router-dom'
import { Chess } from 'chess.js'
import type { GameRecord } from '@shared/api'
import { botRating } from '@shared/bots'
import { api } from '../api'
import { useApp } from '../state'
import { Badge } from '../components/ui'

const CLOCKS = [{ label: 'No clock', clock: null }, { label: '5 min', clock: { minutes: 5, increment: 0 } }, { label: '10 min', clock: { minutes: 10, increment: 0 } }, { label: '15 min + 10 sec', clock: { minutes: 15, increment: 10 } }]

export function Play() {
  const { bots, games, reloadGames } = useApp()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [botId, setBotId] = useState(params.get('bot') ?? games.find((g) => bots.some((b) => b.id === g.botId))?.botId ?? 'pip')
  const bot = bots.find((b) => b.id === botId) ?? bots[0]
  const [ratings, setRatings] = useState<Record<string, number>>({})
  const [color, setColor] = useState<'w' | 'b' | 'random'>('w')
  const [clock, setClock] = useState(0)
  const [error, setError] = useState('')
  const rating = botRating(bot, ratings[bot.id])
  const open = games.find((g) => g.result === '*' && g.botId !== 'imported')

  const start = async () => {
    const now = new Date().toISOString()
    const c = CLOCKS[clock].clock
    const game: GameRecord = {
      id: crypto.randomUUID(), createdAt: now, updatedAt: now, botId: bot.id, botName: bot.name, botRating: rating ?? null,
      playerColor: color === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : color, startFen: new Chess().fen(), moves: [], result: '*', ending: '',
      clock: c, timeLeft: c && [c.minutes * 60000, c.minutes * 60000], assisted: false, evals: null
    }
    try {
      await api('games:save', game)
      await reloadGames()
      navigate(`/game/${game.id}`)
    } catch (e) { setError((e as Error).message) }
  }
  return (
    <div className="page" style={{ maxWidth: 1240 }}>
      <h1>Play</h1>
      {open && <div className="note info row"><span className="grow">You have an unfinished game against {open.botName}.</span><Link className="btn sm" to={`/game/${open.id}`}>Resume</Link></div>}
      <div className="setup">
      <div className="stack">
      <div className="grid">
        {bots.map((b) => (
          <button key={b.id} className={`card row ${b.id === bot.id ? 'selected' : ''}`} style={{ alignItems: 'flex-start', display: 'flex' }} aria-pressed={b.id === bot.id} onClick={() => setBotId(b.id)}>
            <Badge bot={b} />
            <span className="grow">
              <span className="row"><b className="grow">{b.name}</b><span className="small muted">{b.range ? `${b.range.min} to ${b.range.max}` : b.rating ? `about ${b.rating}` : 'unrated'}</span></span>
              <span className="small muted">{b.blurb}</span>
            </span>
          </button>
        ))}
      </div>
      <p className="small faint">Bot ratings are estimates. <Link to="/bots">Add your own engine or local model</Link></p>
      </div>
      <div className="card stack">
        <h3>Game against {bot.name}</h3>
        {bot.range && (
          <label className="field">Strength: {rating}
            <input type="range" {...bot.range} value={rating} onChange={(e) => setRatings({ ...ratings, [bot.id]: Number(e.target.value) })} />
          </label>
        )}
        <div className="row wrap" style={{ gap: 28 }}>
          <div className="stack" style={{ gap: 6 }}><span className="eyebrow">You play</span>
            <div className="seg">{([['w', 'White'], ['b', 'Black'], ['random', 'Random']] as const).map(([v, l]) => <button key={v} className={`btn sm ${color === v ? 'on' : ''}`} aria-pressed={color === v} onClick={() => setColor(v)}>{l}</button>)}</div>
          </div>
          <div className="stack" style={{ gap: 6 }}><span className="eyebrow">Clock</span>
            <div className="seg">{CLOCKS.map((c, i) => <button key={c.label} className={`btn sm ${clock === i ? 'on' : ''}`} aria-pressed={clock === i} onClick={() => setClock(i)}>{c.label}</button>)}</div>
          </div>
        </div>
        {error && <div className="note bad">{error}</div>}
        <button className="btn primary" style={{ alignSelf: 'start' }} onClick={start}>Start game</button>
      </div>
      </div>
    </div>
  )
}
