import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { timesOf, type DoubleView, type Repeat } from '@shared/double'
import type { Bot } from '@shared/bots'
import { START_FEN as START } from '@shared/position'
import { api } from '../api'
import { useDrill } from '../drill'
import { useApp } from '../state'
import { MiniBoard } from '../components/MiniBoard'
import { Badge, Empty, PageHeader } from '../components/ui'

const MOST_OPENINGS = 6
const times = (r: Repeat) => `${timesOf(r)} you were there`

/** What a double has learned from the person's games, or from somebody else's. */
export function DoublePage() {
  const { bots, setBots } = useApp()
  const { id = 'double' } = useParams()
  const navigate = useNavigate()
  const problem = (useLocation().state as { problem?: string } | null)?.problem
  const [removing, setRemoving] = useState(false)
  const { start } = useDrill()
  const [d, setD] = useState<DoubleView | null>(null)
  const [error, setError] = useState('')
  const [all, setAll] = useState(false)
  useEffect(() => { setD(null); api('double:get', id).then(setD).catch((e) => setError(e.message)) }, [id])
  const bot = bots.find((b) => b.id === id)
  if (!d || !bot) return <div className="page">{error ? <div className="note bad" role="alert">{error}</div> : <p className="faint">Loading…</p>}</div>
  const punish = (r: Repeat) => start({
    startFen: START, moves: [...r.moves, r.slip.uci], color: r.color === 'w' ? 'b' : 'w', bot, rating: d.rating,
    drill: { id: 'double:repeat', title: 'Punish your own mistake', goal: 'play', area: 'opening', brief: `Your double just played ${label(r)}, as you did ${times(r)}. Find out what is wrong with it.`, plan: [] }
  }).catch((e) => setError(e.message))
  if (id !== 'double') {
    // Copies from a file have nowhere to get newer games from.
    const site = d.site !== 'pgn' && d.site
    return (
      <div className="page">
        <PageHeader title={bot.name} sub="An opponent that opens the way this player does." back={{ to: '/play', label: 'Play' }}>
          <Link className="btn primary" to={`/play?bot=${encodeURIComponent(id)}`}>Play {bot.name}</Link>
        </PageHeader>
        {problem && <p className="note info" role="status">{problem}</p>}
        {error && <div className="note bad" role="alert">{error}</div>}
        <How bot={bot} text={`That strength comes from ${d.from}. You can change it before a game. In a position from their games, it picks one of the moves ${bot.name} played there, as often as they played it. Anywhere else it plays like others at that strength, so it will not have their style in the middlegame or endgame.`} title={`It knows ${d.games} of their games and plays at about ${d.rating}`} />
        <Openings d={d} scores />
        <div className="row wrap">
          <span className="small faint grow">Games read on {new Date(d.at!).toLocaleDateString('en-US', { dateStyle: 'long' })}.</span>
          {site && <Link className="btn sm" to={`/double/new?site=${site}&name=${encodeURIComponent(bot.name)}`}>Get newer games</Link>}
          {removing
            ? <><button className="btn sm danger" onClick={() => void api('rivals:delete', id).then((b) => { navigate('/play', { replace: true }); setBots(b) }).catch((e) => setError(e.message))}>Yes, remove</button><button className="btn sm quiet" onClick={() => setRemoving(false)}>Keep</button></>
            : <button className="btn sm quiet" onClick={() => setRemoving(true)}>Remove</button>}
        </div>
      </div>
    )
  }
  return (
    <div className="page">
      <PageHeader title="Your double" sub="An opponent that opens the way you do. It learns from every game you finish or import." back={{ to: '/play', label: 'Play' }}>
        {!d.missing && <Link className="btn primary" to="/play?bot=double">Play your double</Link>}
      </PageHeader>
      {error && <div className="note bad" role="alert">{error}</div>}
      {d.missing > 0
        ? <Empty title={`${d.missing} more ${d.missing === 1 ? 'game' : 'games'} to go`}>
            <p>Your double needs at least {d.games + d.missing} games to learn your openings from, and there {d.games === 1 ? 'is 1' : `are ${d.games}`} so far. Import your games from Chess.com or Lichess, or play some here.</p>
            <div className="row wrap" style={{ justifyContent: 'center' }}><Link className="btn primary" to="/games/import">Import games</Link><Link className="btn" to="/play">Play a game</Link></div>
          </Empty>
        : <>
            <How bot={bot} title={`It knows ${d.games} of your games and plays at about ${d.rating}`} text={`That strength comes from ${d.from}. You can change it before a game. In a position from your games, it picks one of the moves you played there, as often as you played it. Anywhere else it plays like others at that strength, so it will not have your style in the middlegame or endgame.`} />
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
            <Openings d={d} />
            <p className="small faint"><Link to="/practice/openings/results">How these openings went for you</Link></p>
          </>}
    </div>
  )
}
const How = ({ bot, title, text }: { bot: Bot; title: string; text: string }) => (
  <section className="card row" style={{ gap: 16, alignItems: 'flex-start' }} data-testid="double-how">
    <Badge bot={bot} size="lg" />
    <div className="grow stack" style={{ gap: 6 }}><b>{title}</b><p className="muted">{text}</p></div>
  </section>
)
/** Below this many games, a score says little. */
const FEW = 5
/** What it plays with each color. `scores` adds how those games went for the player, to find what they handle badly. */
const Openings = ({ d, scores }: { d: DoubleView; scores?: boolean }) => <>{(['w', 'b'] as const).map((color) => {
  const list = d.openings.filter((o) => o.color === color), n = list.reduce((a, o) => a + o.games, 0)
  return list.length > 0 && (
    <section key={color} className="section" data-testid={`double-${color}`}>
      <h2>When it plays {color === 'w' ? 'White' : 'Black'}</h2>
      <div className="card stack">
        {list.slice(0, MOST_OPENINGS).map((o) => <div key={o.name} className="row"><span className="grow">{o.name}</span>{scores && o.games >= FEW && <span className="small muted num">scored {Math.round((100 * o.points) / o.games)}%</span>}<span className="muted num">{o.games} of {n} games</span></div>)}
        {list.length > MOST_OPENINGS && <p className="small faint">And {list.length - MOST_OPENINGS} played less often.</p>}
      </div>
    </section>
  )
})}</>
/** A move with its number, such as "4. Bc4" or "4… Nf6". */
const label = ({ moves, slip }: Repeat) => `${Math.floor(moves.length / 2) + 1}${moves.length % 2 ? '…' : '.'} ${slip.san}`
