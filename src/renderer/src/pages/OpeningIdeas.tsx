import { useEffect, useMemo, useState } from 'react'
import { Chess } from 'chess.js'
import { useParams, Link } from 'react-router-dom'
import { SPOT_KINDS, spotCard, spotOf, type OpeningCourse, type Spot } from '@shared/practice'
import { START_FEN } from '@shared/position'
import { api } from '../api'
import { playSound, prepare } from '../audio'
import { comesBack, useEffort } from '../comes-back'
import { Board, type Arrow } from '../components/Board'
import { Speak } from '../components/Speak'
import { Empty, PageHeader } from '../components/ui'

/** What to do after an opening: plans, and positions with its traps and tactics. */
export function OpeningIdeas() {
  const { id } = useParams()
  const [data, setData] = useState<{ opening?: OpeningCourse; due: string[]; seen: string[] } | null>(null)
  const [error, setError] = useState('')
  const [at, setAt] = useState<number | null>(null)
  useEffect(() => { Promise.all([api('practice:content'), api('practice:report')]).then(([c, r]) => setData({ opening: c.openings.find((o) => o.id === id), due: r.openingsDue, seen: r.openingsSeen })).catch((e) => setError(e.message)) }, [id, at === null])
  if (!data) return <div className="page">{error ? <div className="note bad" role="alert">{error}</div> : <p className="faint">Loading…</p>}</div>
  const { opening } = data
  if (!opening?.ideas) return <div className="page"><Empty title="There are no plans for that opening"><Link className="btn" to="/practice/openings">All openings</Link></Empty></div>
  const { plans, theirs, spots } = opening.ideas
  if (at !== null) return <SpotTrainer key={at} opening={opening} spot={spots[at]} onBack={() => setAt(null)} onNext={at + 1 < spots.length ? () => setAt(at + 1) : undefined} />
  return (
    <div className="page">
      <PageHeader title={`Plans and traps: ${opening.name}`} back={{ to: `/practice/openings/${encodeURIComponent(opening.id)}`, label: opening.name }} />
      <section className="card stack">
        <h2>Your plans</h2>
        <ul className="stack">{plans.map((p) => <li key={p}>{p}</li>)}</ul>
        <Speak text={plans.join(' ')} />
        <h2>What the other side wants</h2>
        <p>{theirs}</p>
      </section>
      <section className="section">
        <h2>Find the move</h2>
        <div className="stack">
          {spots.map((s, i) => {
            const card = spotCard(opening, s)
            return <button key={s.name} className="card row spot" onClick={() => setAt(i)}><span className="grow">{s.name}</span>{data.due.includes(card) ? <span className="tag gold">due</span> : data.seen.includes(card) && <span className="small faint">practiced</span>}<span className="tag">{SPOT_KINDS[s.kind]}</span></button>
          })}
        </div>
      </section>
    </div>
  )
}

const ASK: Record<Spot['kind'], string> = { trap: 'Your opponent has just gone wrong. What do you play?', tactic: 'There is a tactic here. What do you play?', idea: 'There is a move worth knowing here. What do you play?', danger: 'One natural move is a mistake here. Find a safe one.' }

function SpotTrainer({ opening, spot, onBack, onNext }: { opening: OpeningCourse; spot: Spot; onBack: () => void; onNext?: () => void }) {
  const { setup, moves } = useMemo(() => spotOf(spot), [spot])
  const color = opening.side === 'white' ? 'w' : 'b'
  /** Moves of the setup shown so far, then moves of the solution. */
  const [ply, setPly] = useState(Math.max(0, setup.length - 3))
  const [step, setStep] = useState(0)
  const [other, setOther] = useState<{ uci: string; san: string } | null>(null)
  const [tried, setTried] = useState<string | null>(null)
  const [said, setSaid] = useState<{ kind: string; title: string; text: string } | null>(null)
  const [show, setShow] = useState(false)
  const [missed, setMissed] = useState(false)
  const [back, setBack] = useState<string | null>(null)
  const [error, setError] = useState('')
  const effort = useEffort()
  const ready = ply === setup.length
  const over = !!other || step === moves.length
  const mine = ready && !over && step % 2 === 0
  const last = step ? moves[step - 1] : setup[ply - 1]
  const fen = last?.after ?? START_FEN
  useEffect(() => {
    if (ready && (mine || over)) { effort.begin(); return }
    const t = setTimeout(() => (ready ? setStep(step + 1) : setPly(ply + 1)), 700)
    return () => clearTimeout(t)
  }, [ply, step, over])

  const save = (ok: boolean) => { api('practice:record', { kind: 'opening', ref: spotCard(opening, spot), themes: ['opening'], ok, ms: effort.ms(), steps: 1 }).then(({ due }) => setBack(comesBack(due))).catch((e) => setError(`This result could not be saved. ${e.message}`)) }
  const miss = () => { if (!missed) { setMissed(true); save(false) } }
  const finish = () => { playSound('correct', 0.15); if (!missed) save(true) }
  const onMove = async (uci: string) => {
    if (uci === moves[step].uci) {
      setSaid(null); setShow(false); setStep(step + 1)
      if (step + 1 === moves.length) finish()
      return
    }
    const san = new Chess(fen).move(uci).san
    setTried(uci); setError('')
    try {
      const judged = await api('openings:judge', { moves: [...setup, ...moves.slice(0, step)].map((m) => m.uci).concat(uci), color })
      const good = judged.verdict === 'best' || judged.verdict === 'good'
      if (good && spot.kind === 'danger') { setOther({ uci, san }); setSaid(null); finish() }
      else if (good) setSaid({ kind: 'info', title: `${san} is playable`, text: 'There is something better here. Look for checks, captures and threats.' })
      else { playSound('wrong', 0.15); miss(); setSaid({ kind: 'bad', title: san === spot.wrong ? `${san} is the move to avoid` : `${san} is not it`, text: judged.says }) }
    } catch (e) { setError((e as Error).message) }
    setTried(null)
  }
  const shown = tried ?? other?.uci
  let board = fen
  if (shown) { const g = new Chess(fen); g.move(shown); board = g.fen() }
  const arrows: Arrow[] = mine && show && !tried ? [{ from: moves[step].uci.slice(0, 2), to: moves[step].uci.slice(2, 4) }] : []
  const spoken = over ? spot.why : ASK[spot.kind]
  useEffect(() => prepare([spoken], [spot.why]), [spoken])
  return (
    <div className="table">
      <div><Board fen={board} orientation={opening.side} movable={mine && !tried ? color : null} onMove={(u) => void onMove(u)} lastMove={shown ?? last?.uci ?? null} arrows={arrows} /></div>
      <aside className="side panel">
        <div className="panel-head"><div><button className="back link" onClick={onBack}>{opening.name}: plans and traps</button><h1>{over ? spot.name : SPOT_KINDS[spot.kind]}</h1></div></div>
        <div className="panel-body">
          <div aria-live="polite" className="stack">
            {!over && <p className="prose">{ASK[spot.kind]}</p>}
            {said && !over && <div className={`note ${said.kind}`}><b>{said.title}</b>{said.text}</div>}
            {tried && <p className="small faint">Checking your move…</p>}
            {over && <div className="note good"><b>{other ? `${other.san} is safe` : `${moves.filter((_, i) => i % 2 === 0).map((m) => m.san).join(', then ')}`}</b>{spot.why}{other && ` The usual choice is ${moves[0].san}.`}</div>}
            {over && back && <p className="small muted">{back}</p>}
          </div>
          <Speak text={spoken} />
          {error && <div className="note bad" role="alert">{error}</div>}
        </div>
        <div className="panel-foot">
          {mine && !show && !tried && <button className="btn quiet" onClick={() => { miss(); setShow(true) }}>Show me</button>}
          {over && onNext && <button className="btn primary" onClick={onNext}>Next position</button>}
          {over && <button className={`btn ${onNext ? '' : 'primary'}`} onClick={onBack}>Back to the plans</button>}
        </div>
      </aside>
    </div>
  )
}
