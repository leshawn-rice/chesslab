import { useCallback, useEffect, useRef, useState } from 'react'
import { Plus } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import type { Judged } from '@shared/api'
import { inWords, type Check, type Gap, type RepReport } from '@shared/rep-report'
import { joined, movesOfPgn, type Side } from '@shared/repertoire'
import { Chess } from 'chess.js'
import { api } from '../api'
import { MiniBoard } from '../components/MiniBoard'
import { Bar, Empty, PageHeader, Segmented } from '../components/ui'

const NAME = { white: 'White', black: 'Black' }
const count = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`
const sound = (j: Judged) => j.verdict === 'best' || j.verdict === 'good'
const lineOf = (moves: string[]) => { const g = new Chess(); for (const m of moves) g.move(m); return { fen: g.fen(), words: inWords(g.history()) } }
const board = (side: Side, moves: string[]) => `/practice/repertoire?side=${side}&at=${moves.join(',')}`
const keyOf = (g: Gap) => [...g.moves, g.uci].join()

/** Looks over one side of the repertoire: moves without an answer, moves Stockfish doubts, and where the person leaves it in games. */
export function RepertoireCheck() {
  const [params, setParams] = useSearchParams()
  const side: Side = params.get('side') === 'black' ? 'black' : 'white'
  return (
    <div className="page">
      <PageHeader title="Weak spots in my repertoire" sub="Likely moves you have no answer to, moves that Stockfish doubts, and where you leave your own lines." back={{ to: `/practice/repertoire?side=${side}`, label: 'My repertoire' }} />
      <Segmented label="Color" value={side} onChange={(s) => setParams({ side: s }, { replace: true })} options={[['white', 'With White'], ['black', 'With Black']]} />
      <Report key={side} side={side} />
    </div>
  )
}

function Report({ side }: { side: Side }) {
  const [report, setReport] = useState<RepReport | null>(null)
  const [error, setError] = useState('')
  /** The answer found for each gap, by its moves. */
  const [answers, setAnswers] = useState<Record<string, { uci: string; san: string; sound: boolean }>>({})
  const [added, setAdded] = useState<Record<string, string>>({})
  const [looked, setLooked] = useState(0)
  const [doubts, setDoubts] = useState<{ check: Check; judged: Judged }[]>([])
  const [stopped, setStopped] = useState('')
  const gone = useRef(false)
  useEffect(() => { gone.current = false; api('repertoire:report', side).then((r) => { if (!gone.current) setReport(r) }).catch((e) => setError(e.message)); return () => { gone.current = true } }, [side])

  // One position at a time, so that Stockfish stays free for the rest of the app.
  const look = useCallback(async (r: RepReport) => {
    const color = side === 'white' ? 'w' : 'b'
    try {
      for (const g of r.gaps) {
        if (gone.current) return
        const j = await api('openings:judge', { moves: [...g.moves, g.uci, g.answer], color })
        const found = sound(j) || !j.best ? { uci: g.answer, san: new Chess(g.fen).move(g.answer).san, sound: sound(j) } : { ...j.best, sound: true }
        if (!gone.current) setAnswers((a) => ({ ...a, [keyOf(g)]: found }))
      }
      for (const [i, check] of r.checks.entries()) {
        if (gone.current) return
        const judged = await api('openings:judge', { moves: check.moves, color })
        if (gone.current) return
        if (!sound(judged)) setDoubts((d) => [...d, { check, judged }])
        setLooked(i + 1)
      }
    } catch (e) { if (!gone.current) setStopped((e as Error).message) }
  }, [side])
  useEffect(() => { if (report?.own) void look(report) }, [report, look])

  const add = async (g: Gap) => {
    const a = answers[keyOf(g)]
    try {
      const { put } = joined(await api('repertoire:get'), movesOfPgn(lineOf([...g.moves, g.uci, a.uci]).words, side))
      await api('repertoire:change', { put, drop: [] })
      setAdded((x) => ({ ...x, [keyOf(g)]: a.san }))
    } catch (e) { setError((e as Error).message) }
  }

  if (!report) return error ? <div className="note bad" role="alert">{error}</div> : <p className="faint">Loading…</p>
  if (!report.own) return <Empty title={`No moves with ${NAME[side]} yet`}><p>Add the openings you play, and ChessLab can look for what is missing.</p><Link className="btn primary" to={`/practice/repertoire?side=${side}`}>Build it</Link></Empty>
  const finished = looked === report.checks.length
  return <>
    {error && <div className="note bad" role="alert">{error}</div>}
    <section className="section" aria-labelledby="gaps">
      <h2 id="gaps">Moves you have no answer to</h2>
      <p className="muted">{report.gaps.length ? 'The ones you are most likely to meet come first.' : 'You have an answer to every likely move in the opening book.'}</p>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 360px), 1fr))' }}>
        {report.gaps.map((g) => {
          const key = keyOf(g), a = answers[key], place = lineOf([...g.moves, g.uci]).words
          return (
            <div key={key} className="card row" style={{ alignItems: 'flex-start' }} data-testid="gap">
              <MiniBoard fen={g.fen} orientation={side} width={128} />
              <div className="stack grow" style={{ gap: 6 }}>
                <h3>{place}</h3>
                <p className="small muted">
                  {g.share !== null && `About ${Math.max(1, Math.round(g.share))} in 100 players near your rating choose ${g.san} here. `}
                  {g.games > 0 && `You met it in ${count(g.games, 'game')} and scored ${g.points} ${g.points === 1 ? 'point' : 'points'}.`}
                </p>
                {added[key] ? <p className="small" role="status">Added {added[key]} as your answer.</p>
                  : a ? <p className="small">You could answer <b>{a.san}</b>{g.from && a.uci === g.answer ? `, as in the opening lines “${g.from}”` : a.sound ? ', which Stockfish finds sound' : ', but Stockfish is not sure about it'}.</p>
                  : <p className="small faint">{stopped ? 'No suggestion.' : 'Looking for an answer…'}</p>}
                <div className="row wrap">
                  {a && !added[key] && <button className="btn sm" onClick={() => void add(g)}><Plus size={14} /> Add {a.san}</button>}
                  <Link className="btn sm quiet" aria-label={`Open ${place} on the board`} to={board(side, added[key] ? [...g.moves, g.uci] : g.moves)}>Open on the board</Link>
                </div>
              </div>
            </div>
          )
        })}
      </div>
      {report.moreGaps > 0 && <p className="small faint">{count(report.moreGaps, 'more move')} will show up here once you have answered some of these.</p>}
    </section>
    <section className="section" aria-labelledby="doubts">
      <h2 id="doubts">Moves that Stockfish doubts</h2>
      {stopped ? <div className="note bad" role="alert">{stopped}</div>
        : !finished ? <><p className="muted">Stockfish has looked at {looked} of {report.checks.length} of your moves.</p><Bar value={looked} max={report.checks.length} label="Moves looked at" /></>
        : <p className="muted" role="status">{doubts.length ? `Stockfish looked at ${count(report.checks.length, 'move')} and doubts ${doubts.length}.` : `Stockfish looked at ${count(report.checks.length, 'move')} and found nothing wrong.`}{report.left > 0 && ` ${count(report.left, 'move')} that you will rarely need were left out.`}</p>}
      <div className="stack">
        {doubts.map(({ check, judged }) => (
          <div key={check.moves.join()} className="card stack" data-testid="doubted" style={{ gap: 6 }}>
            <h3>{check.line}</h3>
            <p className="small">{judged.says}</p>
            {judged.best && <p className="small muted">Stockfish prefers {judged.best.san}{judged.best.ideas && `, which ${judged.best.ideas}`}.</p>}
            <Link className="btn sm start" aria-label={`Open ${check.line} on the board`} to={board(side, check.moves)}>Open on the board</Link>
          </div>
        ))}
      </div>
    </section>
    <section className="section" aria-labelledby="strays">
      <h2 id="strays">Where you leave your own lines</h2>
      <p className="muted">{!report.games ? `You have no finished games with ${NAME[side]} yet.` : `${report.followed} of your ${count(report.games, 'game')} with ${NAME[side]} began like your repertoire.${report.strays.length ? '' : ' You never left it yourself.'}`}</p>
      <div className="stack">
        {report.strays.map((s) => (
          <div key={s.moves.join()} className="card row wrap" data-testid="stray">
            <div className="grow"><h3>{s.line ? `After ${s.line}` : 'On your first move'}</h3><p className="small muted">Your repertoire has {s.mine.join(' or ')}. You played {s.played.map((p) => `${p.san}${p.times > 1 ? ` ${p.times} times` : ''}`).join(', ')} and scored {s.points} {s.points === 1 ? 'point' : 'points'} in {count(s.times, 'game')}.</p></div>
            <Link className="btn sm" aria-label={`Open ${s.line || 'the first move'} on the board`} to={board(side, s.moves)}>Open on the board</Link>
          </div>
        ))}
      </div>
      {report.moreStrays > 0 && <p className="small faint">Not shown: {count(report.moreStrays, 'more place')} where it happened less often or later in the game.</p>}
      {report.strays.length > 0 && <Link className="btn start" to={`/practice/repertoire/practice?side=${side}`}>Practice my repertoire</Link>}
    </section>
    <p className="small faint">How often a move is played comes from games on Lichess. A few games of your own say little about how good a line is.</p>
  </>
}
