import { Fragment } from 'react'
import type { ReviewedMove, Turning, Verdict } from '@shared/review'
import { accuracyOf } from '@shared/review'
import { VerdictIcon } from './VerdictIcon'

export const WORDS: Record<Verdict, string> = { best: 'Best move', good: 'Good move', inaccuracy: 'Inaccuracy', mistake: 'Mistake', blunder: 'Blunder' }

interface Props {
  /** The two sides' names and moves, with the person's own side first. */
  sides: [{ name: string; moves: ReviewedMove[] }, { name: string; moves: ReviewedMove[] }]
  opening: string | null
  turning: (Turning & { label: string }) | null
  /** How many of the person's own mistakes can be tried again. */
  retries: number
  onRetry: () => void
  onPly: (ply: number) => void
}

/** The whole game at a glance, before stepping through it. */
export function GameSummary({ sides, opening, turning, retries, onRetry, onPly }: Props) {
  return (
    <section className="stack" style={{ gap: 14 }} aria-label="Game summary">
      <div className="accuracy">
        {sides.map((s, i) => { const a = accuracyOf(s.moves); return <div key={s.name}><span className="small muted">{s.name}</span><div className="value num" data-testid={i ? 'accuracy-other' : 'accuracy'}>{a === null ? 'No moves' : `${a}%`}</div><span className="small faint">accuracy</span></div> })}
      </div>
      <div className="counts" role="table" aria-label="Moves of each kind">
        <span role="row" style={{ display: 'contents' }}><span role="columnheader"><span className="sr">Kind</span></span>{sides.map((s) => <span key={s.name} role="columnheader" className="faint" title={s.name}>{s.name}</span>)}</span>
        {(Object.keys(WORDS) as Verdict[]).map((v) => <Fragment key={v}><span role="row" style={{ display: 'contents' }}><span role="rowheader" className="row" style={{ gap: 8 }}><VerdictIcon kind={v} />{WORDS[v]}</span>{sides.map((s) => <span key={s.name} role="cell">{s.moves.filter((m) => m.verdict === v).length}</span>)}</span></Fragment>)}
      </div>
      <dl className="facts">
        {opening && <><dt>Opening</dt><dd>{opening}</dd></>}
        <dt>Turning point</dt>
        <dd>{turning ? <><button className="link" onClick={() => onPly(turning.ply + 1)}>{turning.label}</button> took {turning.white ? 'White' : 'Black'}’s chances from {Math.round(turning.from)}% to {Math.round(turning.to)}%.</> : 'No single move decided this game.'}</dd>
      </dl>
      {retries > 0
        ? <button className="btn primary block" onClick={onRetry}>{retries === 1 ? 'Retry your mistake' : `Retry your ${retries} mistakes`}</button>
        : <div className="note good"><b>No big mistakes. Well played.</b></div>}
    </section>
  )
}
