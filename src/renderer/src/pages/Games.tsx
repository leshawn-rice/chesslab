import { useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import type { GameRecord } from '@shared/api'
import { openingName } from '@shared/openings'
import { api } from '../api'
import { useApp } from '../state'

function outcome(g: GameRecord): [string, string] {
  if (g.botId === 'imported') return [g.result === '*' ? 'Imported' : g.result, '']
  if (g.result === '*') return ['In progress', '']
  if (g.result === '1/2-1/2') return ['Draw', '']
  return (g.result === '1-0') === (g.playerColor === 'w') ? ['Won', 'good'] : ['Lost', 'bad']
}

export function Games() {
  const { games, reloadGames } = useApp()
  const navigate = useNavigate()
  const [message, setMessage] = useState<{ kind: string; text: string } | null>(null)
  const [removing, setRemoving] = useState('')
  const run = async (fn: () => Promise<void>) => { setMessage(null); try { await fn() } catch (e) { setMessage({ kind: 'bad', text: (e as Error).message }) } }
  return (
    <div className="page">
      <div className="row">
        <h1 className="grow">My games</h1>
        <button className="btn" onClick={() => run(async () => { const { games: g, skipped } = await api('games:import'); if (!g.length) return; await reloadGames(); if (g.length === 1 && !skipped) navigate(`/review/${g[0].id}`); else setMessage({ kind: 'good', text: `Imported ${g.length} ${g.length === 1 ? 'game' : 'games'}.${skipped ? ` Skipped ${skipped} with no moves, or that ChessLab could not read.` : ''}` }) })}>Import a PGN file</button>
      </div>
      {message && <div className={`note ${message.kind}`} role="status">{message.text}</div>}
      {games.length === 0 && <div className="card"><p className="muted">Games you play are saved here. <Link to="/play">Play your first one</Link>, or import a game from Lichess or Chess.com.</p></div>}
      {games.length > 0 && <div className="card" style={{ padding: 0 }}>
        {games.map((g) => {
          const [label, cls] = outcome(g)
          const playing = g.result === '*' && g.botId !== 'imported'
          return (
            <div key={g.id} className="lesson-row" data-testid="game-row">
              <span style={{ width: 88 }}><span className={`tag ${cls}`}>{label}</span></span>
              <span className="grow"><b>{g.botName}</b> <span className="muted small">{g.botRating ?? ''}</span><br />
                <span className="small muted">{new Date(g.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} · {Math.ceil(g.moves.length / 2)} moves · {g.drill?.title ?? openingName(g.moves) ?? 'Other opening'}</span></span>
              {removing === g.id
                ? <><button className="btn sm" onClick={() => run(async () => { await api('games:delete', g.id); await reloadGames() })}>Yes, delete</button>{g.result !== '*' && !g.assisted && g.botRating != null && <span className="small muted">Your rating will be worked out again without it.</span>}<button className="btn sm quiet" onClick={() => setRemoving('')}>Keep</button></>
                : <>
                    {playing ? <Link className="btn sm" to={`/game/${g.id}`}>Resume</Link> : g.moves.length > 0 && <Link className="btn sm" to={`/review/${g.id}`}>Review</Link>}
                    {g.moves.length > 0 && <button className="btn sm quiet" onClick={() => run(async () => { const f = await api('games:export', g.id); if (f) setMessage({ kind: 'good', text: `Saved ${f}.` }) })}>Export</button>}
                    <button className="btn sm quiet" onClick={() => setRemoving(g.id)}>Delete</button>
                  </>}
            </div>
          )
        })}
      </div>}
    </div>
  )
}
