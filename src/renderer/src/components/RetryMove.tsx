import { useEffect, useRef, useState } from 'react'
import { Chess } from 'chess.js'
import { judgeRetry, type Evaluation, type ReviewedMove } from '@shared/review'
import { outcomeOf } from '../better'
import { playSound } from '../audio'
import { Board } from './Board'
import { Turn } from './Turn'

interface Props {
  move: ReviewedMove
  /** The position before the move, as Stockfish saw it. */
  before: Evaluation
  /** The move as written in the game, such as "12. d4". */
  label: string
  previous?: string
  orientation: 'white' | 'black'
  /** Which of the mistakes this is, such as "2 of 3". */
  count?: string
  onNext?: () => void
  onClose: () => void
}

/** The position before a mistake, to find something better. */
export function RetryMove({ move, before, label, previous, orientation, count, onNext, onClose }: Props) {
  const [tried, setTried] = useState<{ uci: string; san: string } | null>(null)
  const [state, setState] = useState<'solving' | 'checking' | 'wrong' | 'solved' | 'shown'>('solving')
  const [said, setSaid] = useState('')
  const [error, setError] = useState('')
  const timer = useRef(0)
  const gone = useRef(false)
  useEffect(() => { gone.current = false; return () => { gone.current = true; clearTimeout(timer.current) } }, [])
  const side = move.fenBefore.split(' ')[1] as 'w' | 'b'
  const game = new Chess(move.fenBefore)
  if (tried) game.move(tried.uci)

  const onMove = async (uci: string) => {
    const san = new Chess(move.fenBefore).move(uci).san
    setTried({ uci, san }); setError(''); setSaid('')
    let after = { loss: uci === move.bestUci ? 0 : move.loss, mates: false }
    if (uci !== move.bestUci && uci !== move.uci) {
      // Another move may be just as good, so Stockfish decides.
      setState('checking')
      try { after = await outcomeOf(move.fenBefore, uci, before) } catch (e) {
        if (!gone.current) { setError((e as Error).message); setTried(null); setState('solving') }
        return
      }
      if (gone.current) return
    }
    const result = judgeRetry(move, uci, before, after), right = result === 'right'
    playSound(right ? 'correct' : 'wrong', 0.15)
    if (right) return setState('solved')
    setState('wrong')
    setSaid(result === 'played' ? `${san} is what you played. Look for something else.` : result === 'wins' ? `${san} still wins, but there is a forced checkmate.` : after.loss < move.loss * 0.6 ? `${san} is better than what you played, but there is something stronger.` : `${san} is not it. Look again at checks, captures and threats.`)
    timer.current = window.setTimeout(() => { setTried(null); setState('solving') }, 1100)
  }
  const over = state === 'solved' || state === 'shown'
  const best = move.bestUci!
  return (
    <div className="table">
      <div><Board fen={game.fen()} orientation={orientation} movable={state === 'solving' ? side : null} onMove={(u) => void onMove(u)} lastMove={tried?.uci ?? previous}
        badge={tried && state !== 'checking' ? { square: tried.uci.slice(2, 4), kind: state === 'solved' ? 'right' : 'wrong' } : undefined}
        arrows={state === 'shown' ? [{ from: best.slice(0, 2), to: best.slice(2, 4) }] : []} /></div>
      <aside className="side panel">
        <div className="panel-head"><div><div className="row"><h1 className="grow">Retry this move</h1>{count && <span className="small faint num">{count}</span>}</div><p className="small muted">In the game you played {label}.</p></div></div>
        <div className="panel-body">
          {!over && <Turn side={side}>Find a better move for {side === 'w' ? 'White' : 'Black'}.</Turn>}
          <div aria-live="polite">
            {state === 'checking' && <div className="note">Checking your move…</div>}
            {!over && state !== 'checking' && said && <div className="note bad">{said}</div>}
            {state === 'solved' && <div className="note good"><b>Correct.</b>{tried!.uci === best ? `${tried!.san} is the strongest move.` : `${tried!.san} works. Stockfish’s first choice was ${move.bestSan}.`}</div>}
            {state === 'shown' && <div className="note info">{move.bestSan} was the strongest move.</div>}
          </div>
          {error && <div className="note bad" role="alert">{error}</div>}
        </div>
        <div className="panel-foot">
          {!over && <button className="btn block" disabled={state !== 'solving'} onClick={() => { setTried(null); setState('shown') }}>Show answer</button>}
          {over && onNext && <button className="btn primary lg block" onClick={onNext}>Next mistake</button>}
          <button className={`btn block ${over && !onNext ? 'primary lg' : 'quiet'}`} onClick={onClose}>Back to the review</button>
        </div>
      </aside>
    </div>
  )
}
