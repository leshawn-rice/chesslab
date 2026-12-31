import { useState } from 'react'
import { Chess } from 'chess.js'
import { botRating } from '@shared/bots'
import { phaseOf } from '@shared/position'
import { botNear, useDrill } from '../drill'
import { useApp } from '../state'
import { Segmented } from './ui'

/** Chooses a bot and a side, then starts an unrated game from a position. */
export function PlayHere({ startFen, moves = [], onCancel, onStart }: { startFen: string; moves?: string[]; onCancel: () => void; onStart?: () => void }) {
  const bots = useApp().bots.filter((b) => b.kind !== 'human')
  const { start, myRating } = useDrill()
  const near = botNear(bots, myRating)
  const [here] = useState(() => { const c = new Chess(startFen); for (const m of moves) c.move(m); return c })
  const [botId, setBotId] = useState(near.bot.id)
  const [strength, setStrength] = useState<Record<string, number>>(near.bot.range && near.rating ? { [near.bot.id]: near.rating } : {})
  const [color, setColor] = useState<'w' | 'b'>(here.turn())
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const bot = bots.find((b) => b.id === botId) ?? bots[0]
  const rating = botRating(bot, strength[bot.id])
  const go = async () => {
    setBusy(true)
    onStart?.()
    try {
      const last = here.history().at(-1)
      await start({
        startFen, moves, color, bot, rating: rating ?? null,
        drill: { id: 'custom', title: 'Custom position', goal: 'play', area: phaseOf(here.fen(), startFen === new Chess().fen() ? moves.length : 20), brief: last ? `Started after ${last}.` : `Started with ${startFen.split(' ')[1] === 'w' ? 'White' : 'Black'} to move.`, plan: [] }
      })
    } catch (e) { setError((e as Error).message); setBusy(false) }
  }
  return (
    <div className="stack" role="group" aria-label="Play from here">
      <label className="field">Opponent
        <select value={bot.id} onChange={(e) => setBotId(e.target.value)}>{bots.map((b) => <option key={b.id} value={b.id}>{b.name}{!b.range && b.rating ? ` (${b.rating})` : ''}</option>)}</select>
      </label>
      {bot.range && <label className="field"><span className="row"><span className="grow">Strength</span><b className="num">{rating}</b></span>
        <input type="range" aria-label="Strength" {...bot.range} value={rating} onChange={(e) => setStrength({ ...strength, [bot.id]: Number(e.target.value) })} />
      </label>}
      <Segmented fill label="You play" value={color} onChange={setColor} options={[['w', 'White'], ['b', 'Black']]} />
      {error && <div className="note bad" role="alert">{error}</div>}
      <div className="row"><button className="btn quiet" onClick={onCancel}>Cancel</button><button className="btn primary grow" disabled={busy} onClick={() => void go()}>Start game</button></div>
      <p className="small faint">Games from a set position are never rated.</p>
    </div>
  )
}
