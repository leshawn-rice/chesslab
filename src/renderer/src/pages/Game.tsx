import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Chess } from 'chess.js'
import { Flag, Handshake, Lightbulb, RefreshCw, Undo2, User } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import type { GameRecord } from '@shared/api'
import { LLAMA_CPP } from '@shared/bots'
import { OFFER_AGAIN, takesDraw } from '@shared/draw'
import { OWN } from '@shared/exercise'
import { reachedGoal } from '@shared/insights'
import { readPlacement } from '@shared/placement'
import { neverRated, ratingHistory } from '@shared/rating'
import { api } from '../api'
import { playSound } from '../audio'
import { useApp } from '../state'
import { inTables, slip } from '@shared/tablebase'
import { useDrill } from '../drill'
import { sparOf } from '@shared/spar'
import { inGauntlet } from '@shared/gauntlet'
import { Board, type Arrow } from '../components/Board'
import { OpeningLine } from '../components/OpeningLine'
import { MoveList } from '../components/MoveList'
import { BoardNav } from '../components/BoardNav'
import { endingWord, sides } from '@shared/ending'
import { CoachPanel } from '../components/CoachPanel'
import { Captured } from '../components/Captured'
import { Badge, Empty, gameTitle } from '../components/ui'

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

const atLeastOneMove = (g: GameRecord, from: number) => g.moves.length >= from + 2
const learningFrom = (g: GameRecord) => (g.botId === 'coach' ? 'the coach' : g.botId === 'double' ? 'your double' : `a copy of ${g.botName}`)
const playsOn = (g: GameRecord) => g.drill?.id.startsWith('review:')

export function GamePage() {
  const { id } = useParams()
  const { games } = useApp()
  const saved = games.find((g) => g.id === id)
  if (!saved) return <div className="page"><Empty title="That game does not exist"><Link className="btn" to="/games">My games</Link></Empty></div>
  return <Table key={id} saved={saved} />
}

function Table({ saved }: { saved: GameRecord }) {
  const { bots, games, settings, reloadGames } = useApp()
  const { start } = useDrill()
  const [game, setGame] = useState(saved)
  const [ply, setPly] = useState(saved.moves.length)
  const [error, setError] = useState('')
  const [problem, setProblem] = useState('')
  const [note, setNote] = useState('')
  const [hint, setHint] = useState<Arrow[]>([])
  const [confirming, setConfirming] = useState(false)
  /** The move at which a draw was last offered. */
  const [offered, setOffered] = useState(-Infinity)
  const [retry, setRetry] = useState(0)
  const [flipped, setFlipped] = useState(false)
  const [now, setNow] = useState(() => performance.now())
  const turnStart = useRef(performance.now())
  const token = useRef(0)
  const latest = useRef(game)
  latest.current = game
  const bot = bots.find((b) => b.id === game.botId)
  const chess = useMemo(() => replay(game), [game])
  const me = game.playerColor
  const live = game.result === '*'
  // The coach talks in its own games and when playing on from a review. In every other game it stays out of the way.
  const coached = game.botId === 'coach' || !!playsOn(game)
  const myTurn = live && chess.turn() === me
  // The clocks start once both sides have moved.
  const ticking = live && !!game.clock && game.moves.length >= 2

  const unsaved = useCallback((e: Error) => setProblem(`This game could not be saved. ${e.message}`), [])
  const update = useCallback((g: GameRecord) => {
    if (latest.current.result === '*' && g.result !== '*') playSound(g.result === '1/2-1/2' ? 'draw' : g.result === wins(g.playerColor) ? 'win' : 'loss', 0.3)
    const next = { ...g, updatedAt: new Date().toISOString() }
    latest.current = next
    setGame(next)
    setPly(next.moves.length)
    setHint([])
    setProblem('')
    api('games:save', next).then(() => (next.result !== '*' ? reloadGames() : undefined)).catch(unsaved)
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
    const left = game.timeLeft?.[me === 'w' ? 1 : 0]
    // A short pause makes instant replies easier to follow. It gets shorter when the bot is short of time.
    Promise.all([api('bots:move', { botId: game.botId, rating: game.botRating ?? undefined, startFen: game.startFen, moves: game.moves, plan: game.plan, left }), new Promise((r) => setTimeout(r, Math.min(450, (left ?? Infinity) / 40)))])
      .then(([r]) => { if (t === token.current) { setNote(r.note ?? ''); play(r.uci) } })
      .catch((e) => { if (t === token.current) setError(e.message) })
    return () => { token.current++ }
  }, [game.moves, live, retry])

  // A held draw ends the game early, so that nobody has to play fifty quiet moves.
  const { drill } = game
  const from = drill?.from ?? 0
  const gauntlet = !drill && inGauntlet(game.botId)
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

  // In endgame practice, says when a move has given away the win or the draw, because playing on would teach nothing.
  const [slipped, setSlipped] = useState<{ at: number; text: string } | null>(null)
  const practiced = live && drill?.area === 'endgame' && drill.goal !== 'play'
  useEffect(() => {
    const at = game.moves.length
    if (!practiced || myTurn || at <= from) return
    const before = replay({ ...game, moves: game.moves.slice(0, -1) }), fen = before.fen()
    if (!inTables(fen)) return
    const san = before.move(game.moves[at - 1]).san
    api('table:look', fen).then((t) => {
      const m = t?.moves.find((x) => x.uci === game.moves[at - 1] || x.san === san)
      const lost = t && m ? slip(t.wdl, m.wdl) : 'same'
      if (lost !== 'same') setSlipped({ at, text: `${san} ${{ 'win to draw': 'gave away the win. With best play the game is now a draw.', 'win to loss': 'gave away the win, and the position is now lost.', 'draw to loss': 'gave away the draw. With best play you now lose.' }[lost]}` })
    }).catch(console.error)
  }, [practiced, myTurn, game.moves])
  const slipNote = slipped && live && game.moves.length >= slipped.at ? slipped : null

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
    const timer = setInterval(() => { saveClock().catch(unsaved) }, 3000)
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

  const hurry = ticking && left(me) < 20000
  useEffect(() => { if (hurry) playSound('lowTime') }, [hurry])
  useEffect(() => { if (live && !saved.moves.length) playSound('start') }, [])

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
      api('games:save', g).catch(unsaved)
      setHint([{ from: e.best.slice(0, 2), to: e.best.slice(2, 4) }])
    } catch (e) { setProblem((e as Error).message) }
  }

  const canOffer = myTurn && atLeastOneMove(game, from) && game.moves.length - offered >= OFFER_AGAIN * 2
  const offerDraw = async () => {
    const at = game.moves.length
    setOffered(at)
    setNote('')
    try {
      const e = await api('engine:hint', chess.fen())
      const g = latest.current
      if (g.moves.length !== at || g.result !== '*') return
      if (takesDraw(e, other(me), chess.moveNumber())) { token.current++; update({ ...g, result: '1/2-1/2', ending: `${g.botName} accepted your draw offer` }) }
      else setNote(`${g.botName} wants to play on. You can offer again in ${OFFER_AGAIN} moves.`)
    } catch (e) { setProblem((e as Error).message) }
  }

  const shown = useMemo(() => { const c = new Chess(game.startFen); game.moves.slice(0, ply).forEach((m) => c.move(m)); return c.fen() }, [game.moves, game.startFen, ply])
  const atEnd = ply === game.moves.length
  const change = useMemo(() => {
    if (live) return null
    const order = [...games].reverse()
    const i = order.findIndex((g) => g.id === game.id)
    if (i < 0) return null
    const p = readPlacement(settings.placement)
    // A game from before the placement keeps the rating change it had then.
    const placement = p && p.at <= game.createdAt ? p : null
    const before = ratingHistory(order.slice(0, i), placement), after = ratingHistory(order.slice(0, i + 1), placement)
    return after.length > before.length && order[i].result !== '*' ? { to: after.at(-1)!, by: after.at(-1)! - before.at(-1)! } : null
  }, [games, game.id, live, settings.placement])

  const player = (c: 'w' | 'b') => (
    <div className="player">
      {c === me ? <span className="badge sm gold" aria-hidden><User size={19} /></span> : <Badge size="sm" bot={bot ?? { kind: 'uci' }} />}
      <div className="grow">
        <span className="who"><b>{c === me ? 'You' : game.botName}</b><span className="muted small num">{c !== me && (game.botRating ?? 'unrated')}</span>{c !== me && live && !myTurn && !error && <span className="faint small dots">thinking</span>}</span>
        <Captured start={game.startFen} fen={shown} by={c} />
      </div>
      {game.clock && <span className={`clock ${ticking && chess.turn() === c ? 'on' : ''} ${ticking && left(c) < 20000 ? 'low' : ''}`}>{showTime(left(c))}</span>}
    </div>
  )
  const again = () => {
    if (drill && bot) start({ startFen: game.startFen, moves: game.moves.slice(0, from), color: me, bot, rating: game.botRating, drill, plan: game.plan }).catch((e) => setProblem((e as Error).message))
  }
  const won = game.result === wins(me)
  const bottom = flipped ? other(me) : me
  return (
    <div className="table players">
      <div>
        {player(other(bottom))}
        <Board fen={shown} orientation={bottom === 'w' ? 'white' : 'black'} movable={live && atEnd ? me : null} onMove={(u) => { setNote(''); play(u) }} lastMove={game.moves[ply - 1]} arrows={atEnd ? hint : []} />
        {player(bottom)}
      </div>
      <aside className="side panel">
        <div className="panel-head">
          <div><h1>{gameTitle(game)}</h1><p className="muted small">{drill?.brief ?? `You play ${me === 'w' ? 'White' : 'Black'}, ${game.clock ? `${game.clock.minutes} min${game.clock.increment ? ` + ${game.clock.increment} sec a move` : ''}` : 'no clock'}`}</p></div>
        </div>
        <div className="panel-body">
          {!live && (
            <div className={`note ${won || (drill?.goal === 'draw' && reachedGoal(game)) ? 'good' : game.result === '1/2-1/2' ? 'info' : 'bad'}`} role="status">
              <b style={{ fontSize: 'var(--fs-xl)' }}>{drill && drill.goal !== 'play' ? (reachedGoal(game) ? 'Goal reached' : 'Not this time') : won ? 'You won' : game.result === '1/2-1/2' ? 'Draw' : 'You lost'}</b>
              {game.ending}. {change ? `Your rating is now ${change.to} (${change.by >= 0 ? '+' : ''}${change.by}).` : drill ? '' : neverRated(game.botId) ? `Games with ${learningFrom(game)} are not rated.` : game.assisted ? 'Unrated, because you used a hint or a takeback.' : ''}
            </div>
          )}
          {error && <div className="note bad" role="alert"><b>{game.botName} could not move</b>{error}<div style={{ marginTop: 8 }}><button className="btn sm" onClick={() => setRetry(retry + 1)}><RefreshCw size={14} /> Try again</button></div></div>}
          {problem && <div className="note bad" role="alert">{problem}</div>}
          {note && <div className="note info" role="status">{note}</div>}
          {slipNote && <div className="note bad" role="status"><b>That was the moment</b>{slipNote.text} {canTakeBack && slipNote.at >= game.moves.length - 1 ? 'Take it back and try another move.' : 'You can start over to try again.'}</div>}
          {drill && live && drill.plan.length > 0 && <details className="note"><summary>{drill.id.startsWith(OWN) ? 'Your hints' : 'What to aim for'}</summary><ul>{drill.plan.map((p) => <li key={p}>{p}</li>)}</ul></details>}
          {coached && <CoachPanel startFen={game.startFen} moves={game.moves} from={from} color={me} playing={game.botId === 'coach'} shared={bot?.kind === 'llm' && bot.baseUrl === LLAMA_CPP} myTurn={myTurn || !live} opening={game.plan?.opening} hello={game.plan?.says} game={{ moves: game.moves, result: game.result, ending: endingWord(game), from, names: game.botId === 'coach' ? undefined : sides(game) }} live />}
          <OpeningLine startFen={game.startFen} moves={game.moves.slice(0, ply)} />
          <MoveList sans={chess.history()} ply={ply} onSelect={setPly} blackFirst={!whiteFirst} />
          {live && !atEnd && <button className="btn sm" onClick={() => setPly(game.moves.length)}>Back to the current position</button>}
        </div>
        <div className="panel-foot">
          <BoardNav ply={ply} total={game.moves.length} onPly={setPly} onFlip={() => setFlipped(!flipped)} />
          {live ? (confirming
            ? <div className="row"><span className="grow small muted">Give up this game?</span><button className="btn sm quiet" onClick={() => setConfirming(false)}>Keep playing</button><button className="btn sm danger" onClick={() => { token.current++; setConfirming(false); update({ ...game, result: wins(other(me)), ending: 'You resigned' }) }}>Yes, resign</button></div>
            : <>
                <div className="board-nav">
                  <button className="btn" disabled={!canTakeBack} onClick={takeBack}><Undo2 size={16} /> Take back</button>
                  <button className="btn" disabled={!myTurn} onClick={askHint}><Lightbulb size={16} /> Hint</button>
                  {(!drill || drill.goal === 'play') && <button className="btn" disabled={!canOffer} title="Offer a draw" onClick={() => void offerDraw()}><Handshake size={16} /> Draw</button>}
                  <button className="btn" onClick={() => setConfirming(true)}><Flag size={16} /> Resign</button>
                </div>
                <p className="small faint">{drill ? 'Practice positions are never rated.' : neverRated(game.botId) ? `Games with ${learningFrom(game)} are never rated, so take back as often as you like.` : game.assisted ? 'This game is unrated, because you used a hint or a takeback.' : 'Hints and takebacks make a game unrated.'}</p>
              </>
          ) : (
            <div className="row wrap">
              {sparOf(game) && game.moves.length > from && <Link className="btn primary" to={`/practice/spar?game=${game.id}`}>See how you did</Link>}
              {gauntlet && game.moves.length > 0 && <Link className="btn primary" to={`/gauntlet?game=${game.id}`}>See how you did</Link>}
              {game.moves.length > 0 && <Link className={`btn ${sparOf(game) || gauntlet ? '' : 'primary'}`} to={`/review/${game.id}`}>Review this game</Link>}
              {drill ? <button className="btn" onClick={again}>Play it again</button> : <Link className="btn" to={game.botId === 'coach' ? '/coach' : gauntlet ? `/gauntlet?with=${game.botId}` : `/play?bot=${game.botId}`}>Play again</Link>}
              {sparOf(game) ? <Link className="btn quiet" to="/practice/spar">More sparring</Link> : drill?.id.startsWith('review:') ? <Link className="btn quiet" to={`/review/${drill.id.slice(7)}`}>Back to the review</Link> : drill?.id.startsWith('double:') ? <Link className="btn quiet" to="/double">More about your double</Link> : drill?.id === 'custom' ? <Link className="btn quiet" to="/analysis">Back to the analysis</Link> : drill && <Link className="btn quiet" to={drill.id.startsWith(OWN) ? '/practice/positions?kind=mine' : drill.area === 'opening' ? '/practice/openings' : `/practice/positions?kind=${drill.area}`}>More to practice</Link>}
            </div>
          )}
        </div>
      </aside>
    </div>
  )
}
