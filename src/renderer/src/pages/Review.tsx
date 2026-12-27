import { useEffect, useMemo, useState } from 'react'
import { Chess } from 'chess.js'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { accuracyOf, formatEval, reviewGame, winChance, type Evaluation } from '@shared/review'
import { api } from '../api'
import { useApp } from '../state'
import { Board, type Arrow } from '../components/Board'
import { LineChart } from '../components/LineChart'
import { MoveList } from '../components/MoveList'
import { Bar } from '../components/ui'

const MARKS = { best: '', good: '', inaccuracy: '?!', mistake: '?', blunder: '??' }
const WORDS = { best: 'Best move', good: 'Good move', inaccuracy: 'Inaccuracy', mistake: 'Mistake', blunder: 'Blunder' }

export function ReviewPage() {
  const { id } = useParams()
  const { games, settings, reloadGames } = useApp()
  const game = games.find((g) => g.id === id)
  const [evals, setEvals] = useState<Evaluation[] | null>(game?.evals ?? null)
  const [progress, setProgress] = useState<[number, number]>([0, 1])
  const [error, setError] = useState('')
  const [ply, setPly] = useState(0)
  const [coach, setCoach] = useState<{ ply: number; text?: string; error?: string } | null>(null)
  const total = game?.moves.length ?? 0

  useEffect(() => {
    if (!id || evals) return
    const off = window.chesslab.onReviewProgress((game, d, t) => { if (game === id) setProgress([d, t]) })
    let gone = false
    api('engine:review', id).then((e) => { if (!gone) { setEvals(e); void reloadGames() } }).catch((e) => !gone && setError(e.message))
    return () => { gone = true; off() }
  }, [id])

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') setPly((p) => Math.max(0, p - 1))
      if (e.key === 'ArrowRight') setPly((p) => Math.min(total, p + 1))
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [total])

  const moves = useMemo(() => (game && evals ? reviewGame(game.startFen, game.moves, evals) : null), [game, evals])
  const positions = useMemo(() => {
    if (!game) return null
    const c = new Chess(game.startFen)
    const fens = [c.fen()]
    for (const m of game.moves) { c.move(m); fens.push(c.fen()) }
    return { fens, sans: c.history() }
  }, [game])
  if (!game || !positions) return <div className="page">That game does not exist.</div>

  const imported = game.botId === 'imported'
  const firstWhite = game.startFen.split(' ')[1] === 'w'
  const isMine = (p: number) => imported || (p % 2 === 0) === (firstWhite === (game.playerColor === 'w'))
  const current = ply > 0 ? moves?.[ply - 1] : undefined
  const weak = current && (current.verdict === 'inaccuracy' || current.verdict === 'mistake' || current.verdict === 'blunder')
  const mistakes = moves?.filter((m) => isMine(m.ply) && (m.verdict === 'mistake' || m.verdict === 'blunder')) ?? []
  const accuracy = moves && accuracyOf(moves.filter((m) => isMine(m.ply)))
  const arrows: Arrow[] = weak && current.bestUci ? [{ from: current.bestUci.slice(0, 2), to: current.bestUci.slice(2, 4), color: '#1f7a4d' }] : []

  const explain = async () => {
    if (!current || !evals) return
    const at = ply
    setCoach({ ply: at })
    try {
      const text = await api('coach:explain', { fen: current.fenBefore, played: current.san, best: current.bestSan ?? '', evalBefore: formatEval(evals[at - 1]), evalAfter: formatEval(evals[at]), reply: evals[at].best ?? undefined })
      setCoach((c) => (c?.ply === at ? { ply: at, text } : c))
    } catch (e) { setCoach((c) => (c?.ply === at ? { ply: at, error: (e as Error).message } : c)) }
  }
  return (
    <div className="table">
      <div className="stack">
        {/* On a weak move, show the position it was played in, so the better move can be seen. */}
        <Board fen={weak ? current.fenBefore : positions.fens[ply]} orientation={game.playerColor === 'w' ? 'white' : 'black'} lastMove={weak ? current.uci : game.moves[ply - 1]} arrows={arrows} />
        <div className="row" style={{ justifyContent: 'center' }}>
          <button className="btn sm" aria-label="Previous move" disabled={ply === 0} onClick={() => setPly(ply - 1)}><ChevronLeft size={18} /></button>
          <span className="small muted">{ply === 0 ? 'Start' : `${Math.ceil(ply / 2)}${ply % 2 ? '.' : '...'} ${positions.sans[ply - 1]}`}</span>
          <button className="btn sm" aria-label="Next move" disabled={ply === total} onClick={() => setPly(ply + 1)}><ChevronRight size={18} /></button>
        </div>
      </div>
      <div className="side">
        <div><Link to="/games" className="small">My games</Link><h2>{imported ? game.botName : `Game with ${game.botName}`}</h2><p className="small muted">{game.ending}</p></div>
        {error && <div className="note bad"><b>The review stopped</b>{error}</div>}
        {!evals && !error && <div className="stack"><p className="muted">Stockfish is checking every move.</p><Bar value={progress[0]} max={progress[1]} label="Review progress" /></div>}
        {evals && moves && (
          <>
            <p className="muted">{accuracy !== null && `${imported ? 'Accuracy for both sides' : 'Your accuracy'}: `}<b data-testid="accuracy">{accuracy !== null && `${accuracy}%`}</b></p>
            <LineChart values={evals.map(winChance)} min={0} max={100} baseline={50} selected={ply} onSelect={setPly} label="White's winning chances after each move"
              describe={(i) => `${i === 0 ? 'Start' : `After ${Math.ceil(i / 2)}${i % 2 ? '.' : '...'} ${positions.sans[i - 1]}`}: White's chances ${Math.round(winChance(evals[i]))}% (${formatEval(evals[i])})`} />
            {current ? (
              <div className={`note ${weak ? 'bad' : 'good'}`} aria-live="polite">
                <b>{WORDS[current.verdict]}: {current.san}</b>
                {weak && current.bestSan && `${current.bestSan} was better, shown by the arrow.`}
                {current.practice && isMine(current.ply) && <> <Link to={`/puzzles?theme=${current.practice.theme}`}>Practice: {current.practice.label}</Link></>}
              </div>
            ) : (
              <div className="note info">
                <b>{mistakes.length === 0 ? 'No big mistakes. Well played.' : `${mistakes.length} ${mistakes.length === 1 ? 'moment' : 'moments'} to learn from`}</b>
                <div className="row wrap" style={{ marginTop: 6 }}>{mistakes.slice(0, 8).map((m) => <button key={m.ply} className="btn sm" onClick={() => setPly(m.ply + 1)}>{Math.floor(m.ply / 2) + 1}{m.ply % 2 ? '...' : '.'} {m.san}{MARKS[m.verdict]}</button>)}</div>
              </div>
            )}
            {weak && settings.coachModel && settings.coachUrl && (coach?.ply === ply
              ? <div className={`note ${coach.error ? 'bad' : 'info'}`}><b>Coach</b>{coach.error ?? coach.text ?? 'Thinking…'}</div>
              : <button className="btn sm" style={{ alignSelf: 'start' }} onClick={explain}>Explain this</button>)}
          </>
        )}
        <MoveList sans={positions.sans} ply={ply} onSelect={setPly} blackFirst={!firstWhite} marks={moves?.map((m) => ({ cls: m.verdict, mark: MARKS[m.verdict] }))} />
      </div>
    </div>
  )
}
