import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Chess } from 'chess.js'
import { Flag, Lightbulb, RefreshCw, Undo2 } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import type { GameRecord } from '@shared/api'
import { reachedGoal } from '@shared/insights'
import { openingName } from '@shared/openings'
import { ratingHistory } from '@shared/rating'
import { api } from '../api'
import { useApp } from '../state'
import { useDrill } from '../drill'
import { Board, type Arrow } from '../components/Board'
import { MoveList } from '../components/MoveList'
import { Badge } from '../components/ui'

const wins = (c: 'w' | 'b') => (c === 'w' ? '1-0' : '0-1') as GameRecord['result']
const other = (c: 'w' | 'b') => (c === 'w' ? 'b' : 'w')
/** Moves to survive before the engine is asked whether a draw has been held. */
const HOLD = 20
const showTime = (ms: number) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }

function replay(g: GameRecord): Chess {
  const c = new Chess(g.startFen)
  for (const m of g.moves) c.move(m)
  return c
}
function ended(c: Chess): Pick<GameRecord, 'result' | 'ending'> | null {
  if (c.isCheckmate()) return { result: wins(other(c.turn())), ending: 'Checkmate' }
  if (!c.isGameOver()) return null
  return { result: '1/2-1/2', ending: c.isStalemate() ? 'Stalemate' : c.isInsufficientMaterial() ? 'Not enough pieces to mate' : c.isThreefoldRepetition() ? 'Threefold repetition' : 'Fifty moves without progress' }
}

export function GamePage() {
  const { id } = useParams()
  const { games } = useApp()
  const saved = games.find((g) => g.id === id)
  if (!saved) return <div className="page">That game does not exist.</div>
  return <Table key={id} saved={saved} />
}

function Table({ saved }: { saved: GameRecord }) {
  const { bots, games, reloadGames } = useApp()
  const { start } = useDrill()
  const [game, setGame] = useState(saved)
  const [ply, setPly] = useState(saved.moves.length)
  const [error, setError] = useState('')
  const [problem, setProblem] = useState('')
  const [note, setNote] = useState('')
  const [hint, setHint] = useState<Arrow[]>([])
  const [confirming, setConfirming] = useState(false)
  const [retry, setRetry] = useState(0)
  const [now, setNow] = useState(() => performance.now())
  const turnStart = useRef(performance.now())
  const token = useRef(0)
  const latest = useRef(game)
  latest.current = game
  const bot = bots.find((b) => b.id === game.botId)
  const chess = useMemo(() => replay(game), [game])
  const me = game.playerColor
  const live = game.result === '*'
  const myTurn = live && chess.turn() === me
  // The clocks start once both sides have moved.
  const ticking = live && !!game.clock && game.moves.length >= 2

  const update = useCallback((g: GameRecord) => {
    const next = { ...g, updatedAt: new Date().toISOString() }
    latest.current = next
    setGame(next)
    setPly(next.moves.length)
    setHint([])
    setProblem('')
    api('games:save', next).then(() => (next.result !== '*' ? reloadGames() : undefined)).catch((e) => setProblem(`This game could not be saved. ${e.message}`))
  }, [reloadGames])

  const play = useCallback((uci: string) => {
    const g = latest.current
    const c = replay(g)
    const i = c.turn() === 'w' ? 0 : 1
    c.move(uci)
    let timeLeft = g.timeLeft
    if (g.clock && timeLeft) {
      timeLeft = [...timeLeft]
      if (g.moves.length >= 2) timeLeft[i] = timeLeft[i] - (performance.now() - turnStart.current) + g.clock.increment * 1000
    }
    turnStart.current = performance.now()
    update({ ...g, moves: [...g.moves, uci], timeLeft, ...ended(c) })
  }, [update])

  useEffect(() => {
    if (!live || chess.turn() === me) return
    const t = ++token.current
    setError('')
    // A short pause makes instant replies easier to follow.
    Promise.all([api('bots:move', { botId: game.botId, rating: game.botRating ?? undefined, startFen: game.startFen, moves: game.moves }), new Promise((r) => setTimeout(r, 450))])
      .then(([r]) => { if (t === token.current) { setNote(r.note ?? ''); play(r.uci) } })
      .catch((e) => { if (t === token.current) setError(e.message) })
    return () => { token.current++ }
  }, [game.moves, live, retry])

  // Few people want to play fifty quiet moves, so a held draw ends the game early.
  const { drill } = game
  const from = drill?.from ?? 0
  const holding = myTurn && drill?.goal === 'draw' && game.moves.length - from >= HOLD * 2 && (game.moves.length - from) % 10 < 2
  useEffect(() => {
    if (!holding) return
    const at = game.moves.length
    api('engine:hint', chess.fen()).then((e) => {
      const g = latest.current
      if (g.moves.length !== at || g.result !== '*') return
      const mine = (e.mate !== undefined ? Math.sign(e.mate) * 10000 : e.cp) * (me === 'w' ? 1 : -1)
      if (mine > -150) update({ ...g, result: '1/2-1/2', ending: `You held on for ${Math.floor((at - from) / 2)} moves` })
    }).catch((e) => setProblem((e as Error).message))
  }, [holding, game.moves])

  // Leaving the page refreshes the shared list, and keeps the time already spent on this move.
  const saveClock = useCallback(async () => {
    const g = latest.current
    if (g.result !== '*' || !g.timeLeft || g.moves.length < 2) return
    const left: [number, number] = [...g.timeLeft]
    left[g.moves.length % 2] -= performance.now() - turnStart.current
    await api('games:save', { ...g, timeLeft: left })
  }, [])
  useEffect(() => {
    // Every few seconds as well, in case the whole window is closed.
    const timer = setInterval(() => void saveClock(), 3000)
    return () => { clearInterval(timer); void saveClock().then(reloadGames) }
  }, [reloadGames, saveClock])

  const left = (c: 'w' | 'b') => {
    const base = game.timeLeft?.[c === 'w' ? 0 : 1] ?? 0
    return ticking && chess.turn() === c ? base - (now - turnStart.current) : base
  }
  useEffect(() => {
    if (!ticking) return
    const timer = setInterval(() => {
      setNow(performance.now())
      const g = latest.current
      const c = replay(g)
      const side = c.turn()
      if (g.result !== '*' || g.timeLeft![side === 'w' ? 0 : 1] - (performance.now() - turnStart.current) > 0) return
      token.current++
      const bare = c.board().flat().filter((p) => p?.color === other(side)).length === 1
      const timeLeft: [number, number] = [...g.timeLeft!]
      timeLeft[side === 'w' ? 0 : 1] = 0
      update({ ...g, timeLeft, result: bare ? '1/2-1/2' : wins(other(side)), ending: bare ? 'Out of time, but a lone king cannot win' : 'Out of time' })
    }, 200)
    return () => clearInterval(timer)
  }, [ticking, update])

  const takeBack = () => {
    token.current++
    const drop = myTurn ? 2 : 1
    turnStart.current = performance.now()
    setNote('')
    update({ ...game, moves: game.moves.slice(0, -drop), assisted: true })
  }
  // The bot's own first move, and a practice position's opening moves, stay on the board.
  const whiteFirst = game.startFen.split(' ')[1] === 'w'
  const botFirst = (whiteFirst === (from % 2 === 0)) !== (me === 'w')
  const canTakeBack = live && game.moves.length - (myTurn ? 2 : 1) >= from + Number(botFirst)
  const askHint = async () => {
    const at = game.moves.length
    try {
      const e = await api('engine:hint', chess.fen())
      if (latest.current.moves.length !== at || latest.current.result !== '*' || !e.best) return
      const g = { ...latest.current, assisted: true }
      setGame(g)
      void api('games:save', g)
      setHint([{ from: e.best.slice(0, 2), to: e.best.slice(2, 4) }])
    } catch (e) { setProblem((e as Error).message) }
  }

  const shown = useMemo(() => { const c = new Chess(game.startFen); game.moves.slice(0, ply).forEach((m) => c.move(m)); return c.fen() }, [game.moves, game.startFen, ply])
  const atEnd = ply === game.moves.length
  const change = useMemo(() => {
    if (live) return null
    const order = [...games].reverse()
    const i = order.findIndex((g) => g.id === game.id)
    if (i < 0) return null
    const before = ratingHistory(order.slice(0, i)), after = ratingHistory(order.slice(0, i + 1))
    return after.length > before.length && order[i].result !== '*' ? { to: after.at(-1)!, by: after.at(-1)! - before.at(-1)! } : null
  }, [games, game.id, live])

  const player = (c: 'w' | 'b') => (
    <div className="player">
      {c !== me && <Badge bot={bot ?? { badge: '?', kind: 'uci' }} />}
      <span className="grow"><b>{c === me ? 'You' : game.botName}</b> <span className="muted small">{c !== me && (game.botRating ?? 'unrated')}{c !== me && live && !myTurn && !error && ' · thinking…'}</span></span>
      {game.clock && <span className={`clock ${ticking && chess.turn() === c ? 'on' : ''} ${ticking && left(c) < 20000 ? 'low' : ''}`}>{showTime(left(c))}</span>}
    </div>
  )
  const again = () => {
    if (drill && bot) start({ startFen: game.startFen, moves: game.moves.slice(0, from), color: me, bot, rating: game.botRating, drill }).catch((e) => setProblem((e as Error).message))
  }
  const won = game.result === wins(me)
  return (
    <div className="table">
      <div>
        {player(other(me))}
        <Board fen={shown} orientation={me === 'w' ? 'white' : 'black'} movable={live && atEnd ? me : null} onMove={(u) => { setNote(''); play(u) }} lastMove={game.moves[ply - 1]} arrows={atEnd ? hint : []} />
        {player(me)}
      </div>
      <div className="side">
        <div><h2>{drill?.title ?? `Game with ${game.botName}`}</h2><p className="muted small">{drill?.brief ?? openingName(game.moves) ?? (game.moves.length ? 'Opening moves' : 'Starting position')}</p></div>
        {!live && (
          <div className={`note ${won || (drill?.goal === 'draw' && reachedGoal(game)) ? 'good' : game.result === '1/2-1/2' ? 'info' : 'bad'}`} role="status">
            <b>{drill && drill.goal !== 'play' ? (reachedGoal(game) ? 'Goal reached' : 'Not this time') : won ? 'You won' : game.result === '1/2-1/2' ? 'Draw' : 'You lost'}</b>
            {game.ending}. {change ? `Your rating is now ${change.to} (${change.by >= 0 ? '+' : ''}${change.by}).` : drill ? '' : game.assisted ? 'Unrated, because you used a hint or a takeback.' : ''}
          </div>
        )}
        {error && <div className="note bad"><b>{game.botName} could not move</b>{error}<div style={{ marginTop: 8 }}><button className="btn sm" onClick={() => setRetry(retry + 1)}><RefreshCw size={14} /> Try again</button></div></div>}
        {problem && <div className="note bad">{problem}</div>}
        {note && <div className="note info">{note}</div>}
        <MoveList sans={chess.history()} ply={ply} onSelect={setPly} blackFirst={!whiteFirst} />
        {!atEnd && <button className="btn sm" onClick={() => setPly(game.moves.length)}>Back to the current position</button>}
        {live ? (
          <div className="row wrap">
            <button className="btn sm" disabled={!canTakeBack} onClick={takeBack}><Undo2 size={15} /> Take back</button>
            <button className="btn sm" disabled={!myTurn} onClick={askHint}><Lightbulb size={15} /> Hint</button>
            {confirming
              ? <><button className="btn sm" onClick={() => { token.current++; setConfirming(false); update({ ...game, result: wins(other(me)), ending: 'You resigned' }) }}>Yes, resign</button><button className="btn sm quiet" onClick={() => setConfirming(false)}>Keep playing</button></>
              : <button className="btn sm" onClick={() => setConfirming(true)}><Flag size={15} /> Resign</button>}
          </div>
        ) : (
          <div className="row wrap">
            {game.moves.length > 0 && <Link className="btn primary" to={`/review/${game.id}`}>Review this game</Link>}
            {drill
              ? <><button className="btn" onClick={again}>Play it again</button><Link className="btn quiet" to={drill.area === 'opening' ? '/practice/openings' : `/practice/positions?kind=${drill.area}`}>More to practice</Link></>
              : <Link className="btn" to={`/play?bot=${game.botId}`}>Play again</Link>}
          </div>
        )}
        {drill && live && <details className="small"><summary>What to aim for</summary><ul>{drill.plan.map((p) => <li key={p}>{p}</li>)}</ul></details>}
        {live && <p className="small faint">{drill ? 'Practice positions are never rated.' : 'Hints and takebacks make a game unrated.'}</p>}
      </div>
    </div>
  )
}
