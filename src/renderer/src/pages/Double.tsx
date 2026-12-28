import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { timesOf, type DoubleView, type Repeat } from '@shared/double'
import { START_FEN as START } from '@shared/position'
import { api } from '../api'
import { useDrill } from '../drill'
import { useApp } from '../state'
import { MiniBoard } from '../components/MiniBoard'
import { Badge, Empty, PageHeader } from '../components/ui'

const MOST_OPENINGS = 6
const times = (r: Repeat) => `${timesOf(r)} you were there`

/** What the double has learned from the person's games. */
export function DoublePage() {
  const { bots } = useApp()
  const { start } = useDrill()
  const [d, setD] = useState<DoubleView | null>(null)
  const [error, setError] = useState('')
  const [all, setAll] = useState(false)
  useEffect(() => { api('double:get').then(setD).catch((e) => setError(e.message)) }, [])
  if (!d) return <div className="page">{error ? <div className="note bad" role="alert">{error}</div> : <p className="faint">Loading…</p>}</div>
  const bot = bots.find((b) => b.kind === 'double')!
  const punish = (r: Repeat) => start({
    startFen: START, moves: [...r.moves, r.slip.uci], color: r.color === 'w' ? 'b' : 'w', bot, rating: d.rating,
    drill: { id: 'double:repeat', title: 'Punish your own mistake', goal: 'play', area: 'opening', brief: `Your double just played ${label(r)}, as you did ${times(r)}. Make it regret that.`, plan: [] }
  }).catch((e) => setError(e.message))
  return (
    <div className="page">
      <PageHeader title="Your double" sub="An opponent that opens the way you do. It learns from every game you finish or import." back={{ to: '/play', label: 'Play' }}>
        {!d.missing && <Link className="btn primary" to="/play?bot=double">Play your double</Link>}
      </PageHeader>
      {error && <div className="note bad" role="alert">{error}</div>}
      {d.missing > 0
        ? <Empty title={`${d.missing} more ${d.missing === 1 ? 'game' : 'games'} to go`}>
            <p>Your double needs at least {d.games + d.missing} games to learn your openings from, and there {d.games === 1 ? 'is 1' : `are ${d.games}`} so far. Import your games from chess.com or Lichess, or play some here.</p>
            <div className="row wrap" style={{ justifyContent: 'center' }}><Link className="btn primary" to="/games/import">Import games</Link><Link className="btn" to="/play">Play a game</Link></div>
          </Empty>
        : <>
            <section className="card row" style={{ gap: 16, alignItems: 'flex-start' }} data-testid="double-how">
              <Badge bot={bot} size="lg" />
              <div className="grow stack" style={{ gap: 6 }}>
                <b>It knows {d.games} of your games and plays at about {d.rating}</b>
                <p className="muted">That strength comes from {d.from}. You can change it before a game. In a position from your games, it picks one of the moves you played there, as often as you played it. Anywhere else it plays like others at that strength, so it will not have your style in the middlegame or endgame.</p>
              </div>
            </section>
            <section className="section">
              <h2>Mistakes it will repeat</h2>
              <p className="muted">Opening moves of yours that lost ground, and that your double still plays. Take the other side and find out what is wrong with them.</p>
              {d.repeats.length === 0 && <p className="note">{d.unreviewed === d.games ? 'Stockfish has not looked at any of these games yet, so their mistakes are not known. Review some first.' : 'No repeated opening mistake in the games Stockfish has looked at.'}</p>}
              <div className="grid">
                {(all ? d.repeats : d.repeats.slice(0, 4)).map((r) => (
                  <div key={r.slip.fen + r.slip.uci} className="card stack" data-testid="repeat">
                    <div className="row" style={{ gap: 14, alignItems: 'flex-start' }}>
                      <MiniBoard fen={r.slip.fen} orientation={r.color === 'w' ? 'black' : 'white'} width={132} />
                      <div className="grow stack" style={{ gap: 6 }}>
                        <h3>{label(r)}</h3>
                        <p className="small muted">You played it {times(r)}.</p>
                        <button className="btn sm" onClick={() => void punish(r)}>Punish it</button>
                      </div>
                    </div>
                    <details className="small"><summary>What is wrong with it</summary><p>{r.slip.what} {r.slip.bestSan} was stronger.</p></details>
                  </div>
                ))}
              </div>
              {d.repeats.length > 4 && !all && <button className="btn quiet" onClick={() => setAll(true)}>Show all {d.repeats.length}</button>}
              {d.repeats.length > 0 && d.unreviewed > 0 && <p className="small faint">{d.unreviewed} of these games {d.unreviewed === 1 ? 'has' : 'have'} not been reviewed, so there may be more.</p>}
            </section>
            {(['w', 'b'] as const).map((color) => {
              const list = d.openings.filter((o) => o.color === color), n = list.reduce((a, o) => a + o.games, 0)
              return list.length > 0 && (
                <section key={color} className="section" data-testid={`double-${color}`}>
                  <h2>When it plays {color === 'w' ? 'White' : 'Black'}</h2>
                  <div className="card stack">
                    {list.slice(0, MOST_OPENINGS).map((o) => <div key={o.name} className="row"><span className="grow">{o.name}</span><span className="muted num">{o.games} of {n} games</span></div>)}
                    {list.length > MOST_OPENINGS && <p className="small faint">And {list.length - MOST_OPENINGS} played less often.</p>}
                  </div>
                </section>
              )
            })}
            <p className="small faint"><Link to="/practice/openings/results">How these openings went for you</Link></p>
          </>}
    </div>
  )
}
/** A move with its number, such as "4. Bc4" or "4… Nf6". */
const label = ({ moves, slip }: Repeat) => `${Math.floor(moves.length / 2) + 1}${moves.length % 2 ? '…' : '.'} ${slip.san}`
