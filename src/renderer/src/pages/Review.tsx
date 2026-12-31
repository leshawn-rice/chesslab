import { useEffect, useMemo, useRef, useState } from 'react'
import { Chess } from 'chess.js'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { deeperThan, formatEval, QUALITIES, qualityOf, reviewGame, turningPoint, winChance, type Evaluation, type ReviewedMove } from '@shared/review'
import { importedNames } from '@shared/insights'
import { SITE_NAMES } from '@shared/sites'
import { api } from '../api'
import { CoachPanel } from '../components/CoachPanel'
import { keepBoard, keptBoard, openGame, useEngine } from '../analysis'
import { addMove } from '@shared/tree'
import { EngineLines } from '../components/EngineLines'
import { draftOfReview } from '@shared/notebook'
import { AddToNotebook } from '../components/AddToNotebook'
import { SaveLine } from '../components/SaveLine'
import { botNear, useDrill } from '../drill'
import { useApp } from '../state'
import { Board, type Arrow } from '../components/Board'
import { LineChart } from '../components/LineChart'
import { MoveList } from '../components/MoveList'
import { endingWord, sides } from '@shared/ending'
import { outcome } from './Games'
import { gameRatings, knownRatings } from '@shared/game-rating'
import { stretchesOf, tellStretch } from '@shared/strategy'
import { GameSummary, WORDS } from '../components/GameSummary'
import { RetryMove } from '../components/RetryMove'
import { OpeningLine, openingOf } from '../components/OpeningLine'
import { VerdictIcon } from '../components/VerdictIcon'
import { BoardNav } from '../components/BoardNav'
import { Back, Bar, Empty, gameTitle, Segmented } from '../components/ui'

export function ReviewPage() {
  const { id } = useParams()
  const { bots, games, settings, reloadGames } = useApp()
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
  /** The move being tried again, alone or as one of all the mistakes. */
  const [retry, setRetry] = useState<{ ply: number; all: boolean } | null>(null)
  const total = game?.moves.length ?? 0
  const [engine, setEngine] = useState(false)

  const [again, setAgain] = useState(false)
  useEffect(() => {
    if (!id || (evals && !again)) return
    setProgress([0, 1])
    const off = window.chesslab.onReviewProgress((game, d, t) => { if (game === id) setProgress([d, t]) })
    let gone = false
    api('engine:review', id, { again }).then((e) => { if (!gone) { setEvals(e); setAgain(false); void reloadGames() } }).catch((e) => { if (!gone) { setError(e.message); setAgain(false) } })
    return () => { gone = true; off() }
  }, [id, again])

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
  // Going through a review means looking at the big mistakes, or at three of them when there are more.
  const looked = useRef(new Set<string>())
  useEffect(() => {
    if (!game || !moves) return
    const own = game.botId === 'imported' ? game.side : game.playerColor
    const big = moves.filter((m) => (!own || m.fenBefore.split(' ')[1] === own) && (m.verdict === 'mistake' || m.verdict === 'blunder') && m.bestUci)
    for (const at of [ply - 1, retry?.ply]) if (big.some((m) => m.ply === at)) looked.current.add(`${game.id}:${at}`)
    if (big.filter((m) => looked.current.has(`${game.id}:${m.ply}`)).length >= Math.min(3, big.length)) api('games:reviewed', game.id).catch(console.error)
  }, [game?.id, game?.side, moves, ply, retry])
  const slow = useMemo(() => {
    if (!game || !moves || !evals) return []
    const color = game.botId === 'imported' ? game.side ?? null : game.playerColor
    return stretchesOf(moves, evals, game.drill?.from ?? 0).slice(0, 2).map((s) => ({ ply: s.from, text: tellStretch(s, moves, evals, { color, playing: false, colors: true }) }))
  }, [game, moves, evals])
  // The better move is shown on the position before the mistake.
  const shownFen = positions?.fens[ply && better === ply ? ply - 1 : ply] ?? null
  const lines = useEngine(engine && shownFen && !retry && !new Chess(shownFen).isGameOver() ? shownFen : null)
  if (!game || !positions) return <div className="page"><Empty title="That game does not exist"><Link className="btn" to="/games">My games</Link></Empty></div>

  const imported = game.botId === 'imported'
  const firstWhite = game.startFen.split(' ')[1] === 'w'
  // In an imported game it may not be known which side was the person's. Both are reviewed then.
  const own = imported ? game.side ?? null : game.playerColor
  const isMine = (p: number) => !own || (p % 2 === 0) === (firstWhite === (own === 'w'))
  const current = ply > 0 ? moves?.[ply - 1] : undefined
  const weak = current && (current.verdict === 'inaccuracy' || current.verdict === 'mistake' || current.verdict === 'blunder')
  const mistakes = moves?.filter((m) => isMine(m.ply) && (m.verdict === 'mistake' || m.verdict === 'blunder') && m.bestUci) ?? []
  const sideOf = (m: ReviewedMove) => m.fenBefore.split(' ')[1]
  const mySide = own ?? 'w'
  const players = importedNames(game)
  const turning = moves && evals ? turningPoint(moves, evals) : null
  const ratings = evals ? gameRatings(game, evals, knownRatings(game, games, settings.placement)) : [null, null]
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
        startFen: game.startFen, moves: game.moves.slice(0, fromPly), color: own ?? here.turn(),
        ...(same ? { bot: same, rating: game.botRating } : botNear(bots, myRating)),
        drill: { id: `review:${game.id}`, title: `Replay: ${title.replace(/^Replay: /, '')}`, goal: 'play', area: pieces <= 6 ? 'endgame' : fromPly < 20 ? 'opening' : 'middlegame', brief: fromPly ? `From the position after ${positions.numbers[fromPly - 1]}${positions.sans[fromPly - 1]}.` : 'From the start.', plan: [] }
      })
    } catch (e) { setError((e as Error).message); setStarting(false) }
  }
  const [White, Black] = imported ? game.botName.split(' vs. ') : game.playerColor === 'w' ? ['You', game.botName] : [game.botName, 'You']
  const headers = { White, Black, Result: game.result, Date: game.createdAt.slice(0, 10).replace(/-/g, '.') }
  const analyze = () => {
    openGame({ startFen: game.startFen, moves: game.moves, ply: fromPly, title: imported ? game.botName : gameTitle(game), back: { to: `/review/${game.id}`, label: 'Back to the review' }, flipped: view === 'black', headers })
    navigate('/analysis')
  }
  /** Goes on with one of the engine's moves on the analysis board, where it can be followed. */
  const follow = (uci: string) => {
    analyze()
    const board = keptBoard()!, { tree, id } = addMove(board.tree, board.at, uci)
    keepBoard({ ...board, tree, at: id, tip: id })
  }
  const view = (game.playerColor === 'w') !== flipped ? 'white' : 'black'
  const chance = evals ? winChance(evals[ply]) : 50
  const nextKeys = mistakes.filter((m) => m.ply + 1 > ply).map((m) => m.ply + 1)
  const nextKey = nextKeys[0]
  const nextMoves = [ply + 1, ply + 2].filter((p) => p <= total)
  const nextPlies = step === 'key' && nextKeys.length ? nextKeys.slice(0, 2) : step === 'move' || !nextKeys.length ? nextMoves : [...new Set([nextKeys[0], ...nextMoves])].slice(0, 2)
  const label = (m: ReviewedMove) => `${positions.numbers[m.ply]}${m.san}`
  const deeper = qualityOf(settings.analysis)
  if (retry && moves && evals) {
    const at = mistakes.findIndex((m) => m.ply === retry.ply), next = retry.all ? mistakes[at + 1] : undefined
    return <RetryMove key={retry.ply} move={moves[retry.ply]} before={evals[retry.ply]} label={label(moves[retry.ply])} previous={game.moves[retry.ply - 1]} orientation={view}
      count={retry.all ? `${at + 1} of ${mistakes.length}` : undefined} onNext={next && (() => setRetry({ ply: next.ply, all: true }))} onClose={() => { setPly(retry.ply + 1); setRetry(null) }} />
  }
  return (
    <div className="table review">
      <div className="with-eval">
        <div className={`eval ${view === 'black' ? 'flip' : ''}`} role="img" aria-label={evals ? `White's chances ${Math.round(chance)}%` : 'Not evaluated yet'}><i style={{ height: `${chance}%` }} /></div>
        <Board fen={showBetter ? current.fenBefore : positions.fens[ply]} orientation={view} lastMove={showBetter ? undefined : game.moves[ply - 1]} arrows={arrows}
          badge={current && !showBetter ? { square: current.uci.slice(2, 4), kind: current.verdict } : undefined} />
      </div>
      <aside className="side panel">
        <div className="panel-head">
          <div><Back to="/games" label="My games" /><h1>{imported ? game.botName : gameTitle(game)}</h1><p className="small muted" data-testid="how-it-ended">{[outcome(game)[0], endingWord(game) ?? (game.drill && game.ending)].filter(Boolean).join(' · ')}{imported && ` · ${new Date(game.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`}{game.imported && [SITE_NAMES[game.imported.site], game.imported.pace].filter(Boolean).map((x) => ` · ${x}`).join('')}</p>
            {game.imported && (game.imported.whiteRating || game.imported.blackRating) && <p className="small faint num">White {game.imported.whiteRating ?? 'unrated'}, Black {game.imported.blackRating ?? 'unrated'}</p>}</div>
        </div>
        <div className="panel-body">
          {imported && <div className="row"><span className="grow small muted">{own ? 'You played' : 'Which side were you?'}</span><Segmented label="Your side" value={own ?? ''} onChange={(side) => { if (side) void api('games:side', game.id, side).then(reloadGames).catch((e) => setError((e as Error).message)) }} options={[['w', 'White'], ['b', 'Black']] as const} /></div>}
          {error && <div className="note bad" role="alert"><b>The review stopped</b>{error}</div>}
          {!evals && !error && <div className="stack"><p className="muted">Stockfish is checking every move.</p><Bar value={progress[0]} max={progress[1]} label="Review progress" /></div>}
          {evals && moves && (
            <>
              {current ? (
                <div className={`note is-${current.verdict}`} aria-live="polite">
                  <b className="row" style={{ gap: 9 }}><VerdictIcon kind={current.verdict} size={24} /><span>{WORDS[current.verdict]}: {current.san}</span></b>
                  {weak && current.bestSan && `${current.bestSan} was better.`}
                  {current.unsure && <p className="small" data-testid="unsure">This is a close call. Stockfish's score was still changing, so a deeper look could judge the move differently.</p>}
                  {current.practice && isMine(current.ply) && <> <Link to={`/puzzles?theme=${current.practice.theme}`}>Practice: {current.practice.label}</Link></>}
                  {weak && current.bestUci && <div className="row wrap" style={{ marginTop: 10, gap: 6 }}>
                    {isMine(current.ply) && !showBetter && <button className="btn sm" onClick={() => setRetry({ ply: current.ply, all: false })}>Retry this move</button>}
                    <button className={`btn sm ${showBetter ? 'on' : ''}`} aria-pressed={showBetter} onClick={() => setBetter(showBetter ? 0 : ply)}>{showBetter ? 'Show what was played' : 'Show the better move'}</button>
                  </div>}
                </div>
              ) : (
                <GameSummary sides={[{ name: own ? 'You' : 'White', moves: moves.filter((m) => sideOf(m) === mySide), rating: ratings[mySide === 'w' ? 0 : 1] }, { name: !own ? 'Black' : imported ? players[own === 'w' ? 1 : 0] : game.botName, moves: moves.filter((m) => sideOf(m) !== mySide), rating: ratings[mySide === 'w' ? 1 : 0] }]}
                  opening={openingOf(game.startFen, game.moves)?.name ?? null} turning={turning && { ...turning, label: label(moves[turning.ply]) }} slow={slow} retries={mistakes.length}
                  onRetry={() => setRetry({ ply: mistakes[0].ply, all: true })} onPly={setPly} />
              )}
              {!current && (again
                ? <div className="stack"><p className="small muted">Stockfish is checking every move again.</p><Bar value={progress[0]} max={progress[1]} label="Review progress" /></div>
                : deeperThan(deeper, game.quality ?? 'normal') && <p className="small muted">This review is {QUALITIES[game.quality ?? 'normal'].label.toLowerCase()}. <button className="link" onClick={() => setAgain(true)}>Check the game again with {QUALITIES[deeper].label.toLowerCase()} analysis</button></p>)}
              <CoachPanel startFen={game.startFen} moves={game.moves.slice(0, ply)} color={own} playing={false} colors evals={evals} game={{ moves: game.moves, result: game.result, ending: endingWord(game), from: game.drill?.from ?? 0, names: sides(game) }} ahead={nextPlies.map((p) => game.moves.slice(0, p))} />
              <EngineLines fen={shownFen!} on={engine} onToggle={() => setEngine(!engine)} view={lines} onPlay={follow} />
              <LineChart values={evals.map(winChance)} min={0} max={100} height={60} baseline={50} selected={ply} onSelect={setPly} label="White's winning chances after each move"
                marks={moves.filter((m) => m.verdict === 'mistake' || m.verdict === 'blunder').map((m) => ({ i: m.ply + 1, color: m.verdict === 'blunder' ? 'var(--red)' : 'var(--orange)' }))}
                describe={(i) => `${i === 0 ? 'Start' : `After ${positions.numbers[i - 1]}${positions.sans[i - 1]}`}: White's chances ${Math.round(winChance(evals[i]))}% (${formatEval(evals[i])})`} />
            </>
          )}
          <OpeningLine startFen={game.startFen} moves={game.moves.slice(0, showBetter ? ply - 1 : ply)} />
          <MoveList sans={positions.sans} ply={ply} onSelect={setPly} blackFirst={!firstWhite} marks={moves?.map((m) => m.verdict)} />
        </div>
        <div className="panel-foot">
          <BoardNav ply={ply} total={total} onPly={(p) => { setStep('move'); setPly(p) }} onFlip={() => setFlipped(!flipped)} />
          {mistakes.length > 0 && <button className={`btn block ${ply ? 'primary' : ''}`} disabled={!nextKey} onClick={() => { if (nextKey) { setStep('key'); setPly(nextKey) } }}>{nextKey ? 'Next key moment' : 'No more moments'}</button>}
          <div className="pair">
            <button className="btn" onClick={analyze}>Analyze</button>
            <button className="btn" disabled={starting || here.isGameOver()} onClick={() => void playFrom()}>Play from here</button>
          </div>
          <SaveLine startFen={game.startFen} moves={positions.sans.slice(0, fromPly).map((san) => ({ san }))} side={view} />
          {moves && evals && <AddToNotebook make={() => draftOfReview(game, moves, evals, { title: imported ? game.botName : gameTitle(game), flipped: view === 'black', headers })} />}
        </div>
      </aside>
    </div>
  )
}
