import { Fragment } from 'react'
import type { ReviewedMove, Turning, Label } from '@shared/review'
import { accuracyOf } from '@shared/review'
import { VerdictIcon } from './VerdictIcon'

export const WORDS: Record<Label, string> = { best: 'Best move', good: 'Good move', book: 'Book move', inaccuracy: 'Inaccuracy', mistake: 'Mistake', missed: 'Missed win', blunder: 'Blunder' }

interface Side { name: string; moves: ReviewedMove[]; rating: number | null }
interface Props {
  /** The two sides' names, moves and estimated ratings, with the person's own side first. */
  sides: [Side, Side]
  opening: string | null
  turning: (Turning & { label: string }) | null
  /** Slow changes, each with the move it starts from. */
  slow: Array<{ ply: number; text: string }>
  /** How many of the person's own mistakes can be tried again. */
  retries: number
  onRetry: () => void
  onPly: (ply: number) => void
}

/** The whole game at a glance, before stepping through it. */
export function GameSummary({ sides, opening, turning, slow, retries, onRetry, onPly }: Props) {
  return (
    <section className="stack" style={{ gap: 14 }} aria-label="Game summary">
      <div className="accuracy">
        {sides.map((s, i) => { const a = accuracyOf(s.moves); return <div key={s.name}><span className="small muted">{s.name}</span><div className="value num" data-testid={i ? 'accuracy-other' : 'accuracy'}>{a === null ? 'No moves' : `${a}%`}</div><span className="small faint">accuracy</span>{s.rating !== null && <span className="small" data-testid={i ? 'game-rating-other' : 'game-rating'} style={{ display: 'block', marginTop: 4, whiteSpace: 'normal' }}>Played like about <b className="num">{s.rating}</b></span>}</div> })}
      </div>
      <p className="small faint" data-testid="game-rating-note">{sides.some((s) => s.rating !== null)
        ? `“Played like” is a rough estimate from one game. It compares the moves with those of people on Lichess, and is often 100 points away from the player's rating there, or 300 when no rating is known${sides.every((s) => s.rating !== null) ? '' : '. One side made too few moves for it'}. It does not change your rating.`
        : 'This game has too few moves to estimate how strong the play was. Opening moves and moves in decided positions do not count.'}</p>
      <div className="counts" role="table" aria-label="Moves of each kind">
        <span role="row" style={{ display: 'contents' }}><span role="columnheader"><span className="sr">Kind</span></span>{sides.map((s) => <span key={s.name} role="columnheader" className="faint" title={s.name}>{s.name}</span>)}</span>
        {(Object.keys(WORDS) as Label[]).map((v) => <Fragment key={v}><span role="row" style={{ display: 'contents' }}><span role="rowheader" className="row" style={{ gap: 8 }}><VerdictIcon kind={v} />{WORDS[v]}</span>{sides.map((s) => <span key={s.name} role="cell">{s.moves.filter((m) => m.label === v).length}</span>)}</span></Fragment>)}
      </div>
      <dl className="facts">
        {opening && <><dt>Opening</dt><dd>{opening}</dd></>}
        <dt>Turning point</dt>
        <dd>{turning ? <><button className="link" onClick={() => onPly(turning.ply + 1)}>{turning.label}</button> took {turning.white ? 'White' : 'Black'}’s chances from {Math.round(turning.from)}% to {Math.round(turning.to)}%.</> : 'No single move decided this game.'}</dd>
      </dl>
      {slow.length > 0 && <div className="stack" style={{ gap: 8 }} data-testid="slow-changes">
        <h3 className="small faint" style={{ margin: 0 }}>What changed over several moves</h3>
        {slow.map((s) => <p key={s.ply} className="small" style={{ margin: 0 }}>{s.text} <button className="link" onClick={() => onPly(s.ply)}>Show where it started</button></p>)}
      </div>}
      {retries > 0
        ? <button className="btn primary block" onClick={onRetry}>{retries === 1 ? 'Retry your mistake' : `Retry your ${retries} mistakes`}</button>
        : <div className="note good"><b>No big mistakes. Well played.</b></div>}
    </section>
  )
}
