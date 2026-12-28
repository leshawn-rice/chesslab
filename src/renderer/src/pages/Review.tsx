import { Fragment, useEffect, useMemo, useState } from 'react'
import { Chess } from 'chess.js'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { accuracyOf, formatEval, reviewGame, winChance, type Evaluation, type ReviewedMove } from '@shared/review'
import { api } from '../api'
import { CoachPanel } from '../components/CoachPanel'
import { openGame } from '../analysis'
import { SaveLine } from '../components/SaveLine'
import { botNear, useDrill } from '../drill'
import { useApp } from '../state'
import { Board, type Arrow } from '../components/Board'
import { LineChart } from '../components/LineChart'
import { MoveList } from '../components/MoveList'
import { OpeningLine } from '../components/OpeningLine'
import { VerdictIcon } from '../components/VerdictIcon'
import { BoardNav } from '../components/BoardNav'
import { Back, Bar, Empty, gameTitle } from '../components/ui'

const WORDS = { best: 'Best move', good: 'Good move', inaccuracy: 'Inaccuracy', mistake: 'Mistake', blunder: 'Blunder' }

export function ReviewPage() {
  const { id } = useParams()
  const { bots, games, reloadGames } = useApp()
  const { start, myRating } = useDrill()
  const navigate = useNavigate()
  const game = games.find((g) => g.id === id)
  const [evals, setEvals] = useState<Evaluation[] | null>(game?.evals ?? null)
  const [progress, setProgress] = useState<[number, number]>([0, 1])
  const [error, setError] = useState('')
  const [ply, setPly] = useState(0)
  /** How the player last moved on, which tells the coach what to prepare. */
  const [step, setStep] = useState<'move' | 'key' | null>(null)
  /** The move whose better alternative is on the board, if any. */
  const [better, setBetter] = useState(0)
  const [flipped, setFlipped] = useState(false)
  const [starting, setStarting] = useState(false)
  const total = game?.moves.length ?? 0

  useEffect(() => {
    if (!id || evals) return
    const off = window.chesslab.onReviewProgress((game, d, t) => { if (game === id) setProgress([d, t]) })
    let gone = false
    api('engine:review', id).then((e) => { if (!gone) { setEvals(e); void reloadGames() } }).catch((e) => !gone && setError(e.message))
    return () => { gone = true; off() }
  }, [id])

  const moves = useMemo(() => (game && evals ? reviewGame(game.startFen, game.moves, evals) : null), [game, evals])
  const positions = useMemo(() => {
    if (!game) return null
    const c = new Chess(game.startFen)
    const fens = [c.fen()]
    for (const m of game.moves) { c.move(m); fens.push(c.fen()) }
    // White or Black may have made the first move, as in an imported position.
    const [side, , , , n] = game.startFen.split(' ').slice(1)
    const offset = side === 'b' ? 1 : 0
    const numbers = game.moves.map((_, i) => { const at = i + offset; return `${Number(n) + Math.floor(at / 2)}${at % 2 ? '...' : '.'} ` })
    return { fens, sans: c.history(), numbers }
  }, [game])
  if (!game || !positions) return <div className="page"><Empty title="That game does not exist"><Link className="btn" to="/games">My games</Link></Empty></div>

  const imported = game.botId === 'imported'
  const firstWhite = game.startFen.split(' ')[1] === 'w'
  const isMine = (p: number) => imported || (p % 2 === 0) === (firstWhite === (game.playerColor === 'w'))
  const current = ply > 0 ? moves?.[ply - 1] : undefined
  const weak = current && (current.verdict === 'inaccuracy' || current.verdict === 'mistake' || current.verdict === 'blunder')
  const mistakes = moves?.filter((m) => isMine(m.ply) && (m.verdict === 'mistake' || m.verdict === 'blunder')) ?? []
  const accuracy = moves && accuracyOf(moves.filter((m) => isMine(m.ply)))
  const showBetter = !!weak && better === ply && !!current.bestUci
  const arrows: Arrow[] = showBetter && current.bestUci ? [{ from: current.bestUci.slice(0, 2), to: current.bestUci.slice(2, 4) }] : []

  // While the better move is on the board, the position before the mistake is the one to play.
  const fromPly = showBetter ? ply - 1 : ply
  const here = new Chess(positions.fens[fromPly])
  const playFrom = async () => {
    const same = bots.find((b) => b.id === game.botId)
    const pieces = here.board().flat().filter((p) => p && p.type !== 'p' && p.type !== 'k').length
    const title = imported ? game.botName : gameTitle(game)
    setStarting(true)
    try {
      await start({
        startFen: game.startFen, moves: game.moves.slice(0, fromPly), color: imported ? here.turn() : game.playerColor,
        ...(same ? { bot: same, rating: game.botRating } : botNear(bots, myRating)),
        drill: { id: `review:${game.id}`, title: `Replay: ${title.replace(/^Replay: /, '')}`, goal: 'play', area: pieces <= 6 ? 'endgame' : fromPly < 20 ? 'opening' : 'middlegame', brief: fromPly ? `From the position after ${positions.numbers[fromPly - 1]}${positions.sans[fromPly - 1]}.` : 'From the start.', plan: [] }
      })
    } catch (e) { setError((e as Error).message); setStarting(false) }
  }
  const analyze = () => {
    const [White, Black] = imported ? game.botName.split(' vs. ') : game.playerColor === 'w' ? ['You', game.botName] : [game.botName, 'You']
    openGame({ startFen: game.startFen, moves: game.moves, ply: fromPly, title: imported ? game.botName : game.drill?.title ?? `Game with ${game.botName}`, back: { to: `/review/${game.id}`, label: 'Back to the review' }, flipped: view === 'black', headers: { White, Black, Result: game.result, Date: game.createdAt.slice(0, 10).replace(/-/g, '.') } })
    navigate('/analysis')
  }
  const view = (game.playerColor === 'w') !== flipped ? 'white' : 'black'
  const chance = evals ? winChance(evals[ply]) : 50
  const nextKeys = mistakes.filter((m) => m.ply + 1 > ply).map((m) => m.ply + 1)
  const nextKey = nextKeys[0]
  const nextMoves = [ply + 1, ply + 2].filter((p) => p <= total)
  const nextPlies = step === 'key' && nextKeys.length ? nextKeys.slice(0, 2) : step === 'move' || !nextKeys.length ? nextMoves : [...new Set([nextKeys[0], ...nextMoves])].slice(0, 2)
  const label = (m: ReviewedMove) => `${positions.numbers[m.ply]}${m.san}`
  const tally = (v: ReviewedMove['verdict'], mine: boolean) => moves!.filter((m) => m.verdict === v && ((m.ply % 2 === 0) === (firstWhite === (game.playerColor === 'w'))) === mine).length
  return (
    <div className="table review">
      <div className="with-eval">
        <div className={`eval ${view === 'black' ? 'flip' : ''}`} role="img" aria-label={evals ? `White's chances ${Math.round(chance)}%` : 'Not evaluated yet'}><i style={{ height: `${chance}%` }} /></div>
        <Board fen={showBetter ? current.fenBefore : positions.fens[ply]} orientation={view} lastMove={showBetter ? undefined : game.moves[ply - 1]} arrows={arrows}
          badge={current && !showBetter ? { square: current.uci.slice(2, 4), kind: current.verdict } : undefined} />
      </div>
      <aside className="side panel">
        <div className="panel-head">
          <div><Back to="/games" label="My games" /><h2>{imported ? game.botName : gameTitle(game)}</h2><p className="small muted">{game.ending}</p></div>
        </div>
        <div className="panel-body">
          {error && <div className="note bad" role="alert"><b>The review stopped</b>{error}</div>}
          {!evals && !error && <div className="stack"><p className="muted">Stockfish is checking every move.</p><Bar value={progress[0]} max={progress[1]} label="Review progress" /></div>}
          {evals && moves && (
            <>
              {current ? (
                <div className={`note is-${current.verdict}`} aria-live="polite">
                  <b className="row" style={{ gap: 9 }}><VerdictIcon kind={current.verdict} size={24} /><span>{WORDS[current.verdict]}: {current.san}</span></b>
                  {weak && current.bestSan && `${current.bestSan} was better.`}
                  {current.practice && isMine(current.ply) && <> <Link to={`/puzzles?theme=${current.practice.theme}`}>Practice: {current.practice.label}</Link></>}
                  {weak && current.bestUci && <div className="row wrap" style={{ marginTop: 10 }}>
                    <button className={`btn sm ${showBetter ? 'on' : ''}`} aria-pressed={showBetter} onClick={() => setBetter(showBetter ? 0 : ply)}>{showBetter ? 'Show what was played' : 'Show the better move'}</button>
                  </div>}
                </div>
              ) : (
                <div className="note info">
                  <b>{mistakes.length === 0 ? 'No big mistakes. Well played.' : `${mistakes.length} ${mistakes.length === 1 ? 'moment' : 'moments'} to learn from`}</b>
                  {mistakes.length > 0 && <div className="row wrap" style={{ marginTop: 8, gap: 6 }}>{mistakes.slice(0, 8).map((m) => <button key={m.ply} className="btn sm" onClick={() => setPly(m.ply + 1)}><VerdictIcon kind={m.verdict} size={16} />{label(m)}<span className="sr">, {m.verdict}</span></button>)}</div>}
                </div>
              )}
              <CoachPanel startFen={game.startFen} moves={game.moves.slice(0, ply)} color={imported ? null : game.playerColor} playing={false} evals={evals} ahead={nextPlies.map((p) => game.moves.slice(0, p))} />
              <LineChart values={evals.map(winChance)} min={0} max={100} height={60} baseline={50} selected={ply} onSelect={setPly} label="White's winning chances after each move"
                marks={moves.filter((m) => m.verdict === 'mistake' || m.verdict === 'blunder').map((m) => ({ i: m.ply + 1, color: m.verdict === 'blunder' ? 'var(--red)' : 'var(--orange)' }))}
                describe={(i) => `${i === 0 ? 'Start' : `After ${positions.numbers[i - 1]}${positions.sans[i - 1]}`}: White's chances ${Math.round(winChance(evals[i]))}% (${formatEval(evals[i])})`} />
              {ply === 0 && <>
                <div className="row"><span className="grow muted">{imported ? 'Accuracy for both sides' : 'Your accuracy'}</span><b className="num" style={{ fontSize: 24 }} data-testid="accuracy">{accuracy !== null && `${accuracy}%`}</b></div>
                <div className="counts">
                  <span /><span className="faint">{imported ? 'White' : 'You'}</span><span className="faint">{imported ? 'Black' : 'Bot'}</span>
                  {(['best', 'good', 'inaccuracy', 'mistake', 'blunder'] as const).map((v) => <Fragment key={v}><span className="row" style={{ gap: 8 }}><VerdictIcon kind={v} />{WORDS[v]}</span><span>{tally(v, true)}</span><span>{tally(v, false)}</span></Fragment>)}
                </div>
              </>}
            </>
          )}
          <OpeningLine startFen={game.startFen} moves={game.moves.slice(0, showBetter ? ply - 1 : ply)} />
          <MoveList sans={positions.sans} ply={ply} onSelect={setPly} blackFirst={!firstWhite} marks={moves?.map((m) => m.verdict)} />
        </div>
        <div className="panel-foot">
          <BoardNav ply={ply} total={total} onPly={(p) => { setStep('move'); setPly(p) }} onFlip={() => setFlipped(!flipped)} />
          {mistakes.length > 0 && <button className="btn primary block" disabled={!nextKey} onClick={() => { if (nextKey) { setStep('key'); setPly(nextKey) } }}>{nextKey ? 'Next key moment' : 'No more moments'}</button>}
          <div className="pair">
            <button className="btn" onClick={analyze}>Analyze</button>
            <button className="btn" disabled={starting || here.isGameOver()} onClick={() => void playFrom()}>Play from here</button>
          </div>
          <SaveLine startFen={game.startFen} moves={positions.sans.slice(0, fromPly).map((san) => ({ san }))} side={view} />
        </div>
      </aside>
    </div>
  )
}
