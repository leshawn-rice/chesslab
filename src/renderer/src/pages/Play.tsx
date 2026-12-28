import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams, Link } from 'react-router-dom'
import { Chess } from 'chess.js'
import type { GameRecord } from '@shared/api'
import type { DoubleView } from '@shared/double'
import { botRating, type Bot } from '@shared/bots'
import { api } from '../api'
import { readPlacement } from '@shared/placement'
import { botNear } from '../drill'
import { useApp } from '../state'
import { ClockPicker, type Clock } from '../components/ClockPicker'
import { useArrows } from '../components/useArrows'
import { Badge, PageHeader, Segmented } from '../components/ui'

const GROUPS: Array<{ title: string; about: string; has: (b: Bot) => boolean }> = [
  { title: 'Play and learn', about: 'A game that is also a lesson', has: (b) => b.kind === 'coach' },
  { title: 'Doubles', about: 'Opponents that open like you, or like a player you choose', has: (b) => b.kind === 'double' },
  { title: 'Characters', about: 'Opponents with their own habits, from first steps to strong club player', has: (b) => b.kind === 'house' },
  { title: 'Adjustable engines', about: 'Set the strength yourself', has: (b) => b.kind === 'maia' || b.kind === 'stockfish' },
  { title: 'Your bots', about: 'Engines and models you added', has: (b) => b.kind === 'uci' || b.kind === 'llm' }
]

export function Play() {
  const { bots, games, settings, reloadGames } = useApp()
  const level = readPlacement(settings.placement)?.rating
  const near = botNear(bots, level ?? 0)
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [botId, setBotId] = useState(params.get('bot') ?? games.find((g) => bots.some((b) => b.id === g.botId))?.botId ?? near.bot.id)
  const bot = bots.find((b) => b.id === botId) ?? bots[0]
  const [ratings, setRatings] = useState<Record<string, number>>({ coach: Math.min(2200, Math.max(400, Math.round((level ?? 800) / 100) * 100)), ...(near.bot.range && near.rating ? { [near.bot.id]: near.rating } : {}) })
  const [color, setColor] = useState<'w' | 'b' | 'random'>('w')
  const [clock, setClock] = useState<Clock>(null)
  const [error, setError] = useState('')
  const [double, setDouble] = useState<DoubleView | null>(null)
  useEffect(() => { if (bot.kind === 'double') { let on = true; setDouble(null); api('double:get', bot.id).then((d) => { if (on) { setDouble(d); setRatings((r) => ({ [bot.id]: d.rating, ...r })) } }).catch((e) => { if (on) setError(e.message) }); return () => { on = false } } }, [bot.id])
  const learning = bot.kind === 'double' && !!double?.missing
  const opponents = useRef<HTMLDivElement>(null)
  const keys = useArrows(opponents)
  const rating = botRating(bot, ratings[bot.id])
  const open = games.find((g) => g.result === '*' && g.botId !== 'imported')

  const start = async () => {
    const now = new Date().toISOString()
    const game: GameRecord = {
      id: crypto.randomUUID(), createdAt: now, updatedAt: now, botId: bot.id, botName: bot.name, botRating: rating ?? null,
      playerColor: color === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : color, startFen: new Chess().fen(), moves: [], result: '*', ending: '',
      clock, timeLeft: clock && [clock.minutes * 60000, clock.minutes * 60000], assisted: false, evals: null
    }
    try {
      await api('games:save', game)
      await reloadGames()
      navigate(`/game/${game.id}`)
    } catch (e) { setError((e as Error).message) }
  }
  return (
    <div className="page" style={{ maxWidth: 1240 }}>
      <PageHeader title="Play" section="play" sub="Choose an opponent. Games without hints or takebacks count toward your rating." />
      {open && <div className="note info row"><span className="grow">You have an unfinished game against {open.botId === 'double' ? 'your double' : open.botName}.</span><Link className="btn sm" to={`/game/${open.id}`}>Resume</Link></div>}
      <div className="setup">
        <div className="stack" style={{ gap: 26 }}>
          <div ref={opponents} {...keys} className="stack" style={{ gap: 26 }} role="group" aria-label="Opponent" aria-description="Use the arrow keys, and Enter to choose">
          {GROUPS.map(({ title, about, has }) => bots.some(has) && (
            <section key={title} className="section">
              <div className="section-head"><h2>{title}</h2><span className="small faint">{about}</span>{title === 'Doubles' && <Link className="btn sm quiet" style={{ marginLeft: 'auto' }} to="/double/new">Copy a player</Link>}</div>
              <div className="grid">
                {bots.filter(has).map((b) => (
                  <button key={b.id} className={`card row ${b.id === bot.id ? 'selected' : ''}`} style={{ alignItems: 'flex-start', padding: 14, gap: 14 }} aria-pressed={b.id === bot.id} onClick={() => setBotId(b.id)}>
                    <Badge bot={b} />
                    <span className="grow">
                      <span className="row"><b className="grow">{b.name}</b><span className="small muted num">{b.range ? `${b.range.min} to ${b.range.max}` : b.rating ?? 'unrated'}</span></span>
                      <span className="small muted">{b.blurb}</span>
                    </span>
                  </button>
                ))}
              </div>
            </section>
          ))}
          </div>
          <p className="small faint">Want to practice something? <Link to="/coach">Tell the coach what</Link>. Bot ratings are approximate: they come from games between bots, not against people. <Link to="/bots">Add your own engine or local model</Link></p>
        </div>
        <div className="card stack" style={{ gap: 18 }}>
          <div className="row" style={{ gap: 14 }}>
            <Badge bot={bot} size="lg" />
            <div><h2>{bot.name}</h2><p className="muted num">{rating ? `${bot.kind === 'coach' || bot.kind === 'double' ? 'Plays at' : 'Rated'} about ${rating}` : 'Unrated'}</p></div>
          </div>
          {bot.kind === 'double' && double && <p className="small muted">{learning ? `It needs ${double.missing} more of your games to learn your openings from.` : `Learned from ${double.games} of ${bot.id === 'double' ? 'your' : 'their'} games.`} <Link to={bot.id === 'double' ? '/double' : `/double/${encodeURIComponent(bot.id)}`}>{learning ? 'How to add them' : 'What it plays'}</Link></p>}
          {bot.range && (
            <label className="field"><span className="row"><span className="grow">Strength</span><b className="num" style={{ color: 'var(--text)' }}>{rating}</b></span>
              <input type="range" aria-label="Strength" {...bot.range} value={rating} onChange={(e) => setRatings({ ...ratings, [bot.id]: Number(e.target.value) })} />
            </label>
          )}
          <div className="stack" style={{ gap: 8 }}><span className="eyebrow">You play</span>
            <Segmented fill label="You play" value={color} onChange={setColor} options={[['w', 'White'], ['b', 'Black'], ['random', 'Random']]} />
          </div>
          <ClockPicker onChange={setClock} />
          {error && <div className="note bad" role="alert">{error}</div>}
          <button className="btn primary lg block" disabled={bot.kind === 'double' && (!double || learning)} onClick={start}>Start game</button>
        </div>
      </div>
    </div>
  )
}
