import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BookPlus, Flag } from 'lucide-react'
import { Chess } from 'chess.js'
import { Link, useSearchParams } from 'react-router-dom'
import type { Judged, Surprise } from '@shared/api'
import { openingAt } from '@shared/opening-names'
import { positionKey } from '@shared/engine'
import { START_FEN } from '@shared/position'
import { cardId } from '@shared/practice'
import { planRun, practiceState, troubles, type RepCards, type Run } from '@shared/rep-practice'
import { isMine, joined, movesFrom, movesOfPgn, refOf, type RepMove, type Side } from '@shared/repertoire'
import { api } from '../api'
import { playSound, prepare } from '../audio'
import { Board, type Arrow } from '../components/Board'
import { MoveList } from '../components/MoveList'
import { Speak } from '../components/Speak'
import { Empty, PageHeader, Segmented } from '../components/ui'
import { botNear, useDrill } from '../drill'
import { useEffort } from '../comes-back'
import { useApp } from '../state'

type Often = 'never' | 'some' | 'always'
interface Data { all: RepMove[]; cards: RepCards; results: { ref: string; asked: number; missed: number }[] }
/** A move outside the repertoire, and what the person answered. */
interface Odd extends Surprise { fen: string; answer: { uci: string; san: string; fen: string; ok: boolean; judged: Judged } | null }
interface Said { kind: '' | 'good' | 'bad' | 'info'; title: string; text: string; /** Moves after the line so far that can be added to the repertoire. */ add?: string[] }

const sound = (j: Judged) => j.verdict === 'best' || j.verdict === 'good'
const arrow = (uci: string): Arrow => ({ from: uci.slice(0, 2), to: uci.slice(2, 4) })
const after = (fen: string, uci: string) => { const g = new Chess(fen); const m = g.move(uci); return { fen: g.fen(), san: m.san } }

export function RepertoirePractice() {
  const [params, setParams] = useSearchParams()
  const side: Side = params.get('side') === 'black' ? 'black' : 'white'
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState('')
  const [often, setOften] = useState<Often>('some')
  /** Rounds are numbered, because the next line can be the same as the last one. */
  const [{ run, round }, setRound] = useState<{ run: Run | null; round: number }>({ run: null, round: 0 })
  const setRun = (next: Run | null) => setRound((now) => ({ run: next, round: now.round + 1 }))
  const asked = useRef(new Set<string>())
  const load = useCallback(async () => {
    const [all, report, results] = await Promise.all([api('repertoire:get'), api('practice:report'), api('repertoire:results')])
    const next = { all, results, cards: { due: new Set(report.openingsDue), seen: new Set(report.openingsSeen) } }
    setData(next)
    return next
  }, [])
  useEffect(() => { load().catch((e) => setError(e.message)) }, [load])
  if (!data) return <div className="page">{error ? <div className="note bad" role="alert">{error}</div> : <p className="faint">Loading…</p>}</div>
  const next = async () => {
    const { all, cards } = await load()
    const r = planRun(all, side, cards, { deviate: often === 'always' || (often === 'some' && Math.random() < 0.5), skip: asked.current })
    r?.line.filter(isMine).forEach((m) => asked.current.add(m.key))
    setRun(r)
  }
  if (run) return <Line key={round} run={run} side={side} all={data.all} onAll={(all) => setData({ ...data, all })} onNext={next} onStop={() => { setRun(null); void load() }} />

  const state = practiceState(data.all, side, data.cards)
  const hard = troubles(data.all, side, data.results).slice(0, 6)
  return (
    <div className="page">
      <PageHeader title="Practice my repertoire" back={{ to: `/practice/repertoire?side=${side}`, label: 'My repertoire' }} />
      <Segmented label="Color" value={side} onChange={(s) => { asked.current.clear(); setParams({ side: s }, { replace: true }) }} options={[['white', 'With White'], ['black', 'With Black']]} />
      {!state.positions ? <Empty title="There is nothing to practice yet"><p>Add the openings you play with {side === 'white' ? 'White' : 'Black'} first.</p><Link className="btn primary" to={`/practice/repertoire?side=${side}`}>Open my repertoire</Link></Empty> : <>
        <section className="card stack">
          <p>{state.due ? `${state.due} of your ${state.positions} positions ${state.due === 1 ? 'is' : 'are'} due.` : `Nothing is due among your ${state.positions} positions.`}{state.fresh ? ` ${state.fresh} ${state.fresh === 1 ? 'is' : 'are'} new.` : ''} You play your side from memory, and the opponent answers.</p>
          <div className="field">How often should the opponent leave your lines?
            <Segmented label="How often should the opponent leave your lines?" value={often} onChange={setOften} options={[['never', 'Never'], ['some', 'Sometimes'], ['always', 'In every line']]} />
          </div>
          <button className="btn primary start" onClick={() => { setError(''); next().catch((e) => setError((e as Error).message)) }}>Start</button>
        </section>
        {hard.length > 0 && <section className="section">
          <h2>What you miss most</h2>
          <div className="stack">
            {hard.map((t) => <Link key={t.ref} className="card row" to={`/practice/repertoire?side=${side}&at=${t.moves.join()}`}><span className="grow">{t.line}</span><span className="small muted">missed {t.missed} of {t.asked}</span></Link>)}
          </div>
        </section>}
      </>}
      {error && <div className="note bad" role="alert">{error}</div>}
    </div>
  )
}

function Line({ run, side, all, onAll, onNext, onStop }: { run: Run; side: Side; all: RepMove[]; onAll: (m: RepMove[]) => void; onNext: () => Promise<void>; onStop: () => void }) {
  const { bots } = useApp()
  const { start, myRating } = useDrill()
  const { line, leaveAt } = run
  const color = side === 'white' ? 'w' : 'b'
  const from = useMemo(() => movesFrom(all.filter((m) => m.side === side)), [all, side])
  const steps = useMemo(() => { let fen = START_FEN; return line.map((m) => { const before = fen; const a = after(fen, m.uci); fen = a.fen; return { before, after: a.fen, san: a.san, uci: m.uci } }) }, [line])
  const [ply, setPly] = useState(0)
  const [odd, setOdd] = useState<Odd | null>(null)
  const [left, setLeft] = useState(false)
  /** The move being checked, or taken back. */
  const [tried, setTried] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [said, setSaid] = useState<Said | null>(null)
  const [weak, setWeak] = useState<{ ply: number; text: string } | null>(null)
  const [show, setShow] = useState(false)
  const [added, setAdded] = useState<string[]>([])
  const [missed, setMissed] = useState<number[]>([])
  const [error, setError] = useState('')
  const alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])

  const over = ply >= line.length
  const fen = ply ? steps[ply - 1].after : START_FEN
  const next = line[ply]
  const myTurn = !over && isMine(next)
  const played = line.slice(0, ply).map((m) => m.uci)
  const fail = (e: unknown) => { if (alive.current) setError((e as Error).message) }

  useEffect(() => {
    if (over || myTurn || odd) return
    let gone = false
    const go = () => { setSaid(null); setPly(ply + 1) }
    const t = setTimeout(async () => {
      if (left || leaveAt !== ply) return go()
      setLeft(true)
      // A move that comes back to the repertoire by another way is no surprise.
      const known = new Chess(fen).moves({ verbose: true }).filter((m) => from.has(positionKey(m.after)) || from.get(next.key)?.some((r) => r.uci === m.lan)).map((m) => m.lan)
      const s = await api('openings:surprise', { fen, known, rating: myRating }).catch(() => null)
      if (gone || !alive.current) return
      if (!s) return go()
      setSaid(null)
      setOdd({ ...s, fen: after(fen, s.uci).fen, answer: null })
    }, 700)
    return () => { clearTimeout(t); if (left || leaveAt !== ply) gone = true }
  }, [ply, odd, over, myTurn])
  useEffect(() => { if (over) playSound('correct', 0.15) }, [over])

  const effort = useEffort()
  useEffect(() => effort.begin(), [ply, odd?.uci])
  const record = (ref: string, ok: boolean) => { api('practice:record', { kind: 'opening', ref, themes: ['opening'], ok, ms: effort.ms(), steps: 1 }).catch(fail) }
  const miss = () => { if (missed.includes(ply)) return; setMissed([...missed, ply]); record(cardId.repertoire(side, next.key), false) }

  const answerOdd = async (uci: string) => {
    setTried(uci); setBusy(true); setError('')
    try {
      const judged = await api('openings:judge', { moves: [...played, odd!.uci, uci], color })
      if (!alive.current) return
      const ok = sound(judged)
      playSound(ok ? 'correct' : 'wrong', 0.15)
      record(cardId.surprise(side, next.key, odd!.uci), ok)
      setOdd({ ...odd!, answer: { uci, ...after(odd!.fen, uci), ok, judged } })
    } catch (e) { fail(e) }
    setTried(null); setBusy(false)
  }
  const onMove = async (uci: string) => {
    if (odd) return answerOdd(uci)
    if (uci === next.uci) {
      if (!missed.includes(ply)) record(cardId.repertoire(side, next.key), true)
      setSaid({ kind: '', title: next.san, text: next.note || 'That is your move here.' })
      setShow(false); setPly(ply + 1)
      // The person's own choice may be a weak move, so practice points that out.
      api('openings:judge', { moves: [...played, uci], color }).then((j) => { if (alive.current && !sound(j)) setWeak({ ply, text: `Stockfish does not like ${next.san} here. ${j.says}` }) }).catch(() => {})
      return
    }
    const san = after(fen, uci).san
    if (from.get(next.key)?.some((m) => m.uci === uci)) return setSaid({ kind: 'info', title: `${san} is also in your repertoire`, text: 'This line goes on with another of your moves. Which one?' })
    setTried(uci); setBusy(true); setError('')
    try {
      const judged = await api('openings:judge', { moves: [...played, uci], color })
      if (!alive.current) return
      if (sound(judged)) setSaid({ kind: 'info', title: `${san} is a good move too`, text: `${judged.says} It is not the move in your repertoire, so look for that one, or add this one.`, add: [uci] })
      else { playSound('wrong', 0.15); miss(); setShow(true); setSaid({ kind: 'bad', title: `${san} is not the move here`, text: `${judged.says} Your repertoire plays ${next.san}. ${next.note}`.trim() }) }
    } catch (e) { fail(e) }
    setTried(null); setBusy(false)
  }
  const reveal = () => { miss(); setShow(true); setSaid({ kind: 'bad', title: `Your repertoire plays ${next.san}`, text: next.note }) }
  const add = async (ucis: string[]) => {
    try {
      const g = new Chess()
      for (const m of [...played, ...ucis]) g.move(m)
      const { put } = joined(all, movesOfPgn(g.pgn(), side))
      const fresh = new Set(put.map(refOf))
      onAll(await api('repertoire:change', { put, drop: [] }))
      setAdded([...added, ucis.join()])
      setError(fresh.size ? '' : 'You already have that move.')
    } catch (e) { fail(e) }
  }
  const adder = (ucis: string[], label: string) => added.includes(ucis.join()) ? <p className="small muted" role="status">Added to your repertoire.</p> : <button className="btn sm start" onClick={() => void add(ucis)}><BookPlus size={15} /> {label}</button>
  const playOn = () => start({
    startFen: START_FEN, moves: line.map((m) => m.uci), color, ...botNear(bots, myRating),
    drill: { id: 'opening-repertoire', title: `My repertoire: ${openingAt(line.map((m) => m.uci))?.name ?? 'opening'}`.slice(0, 100), goal: 'play', area: 'opening', brief: 'The opening is over. Now use your position.', plan: [] }
  }).catch(fail)

  const answer = odd?.answer
  const best = answer?.judged.best
  const name = openingAt(odd ? [...played, odd.uci] : played)?.name
  const spoken = answer ? `${answer.judged.says} ${!answer.ok && best?.ideas ? `${best.san} ${best.ideas}.` : ''}` : odd ? `Your opponent plays ${odd.san}, which is not in your repertoire. What do you play?` : said ? `${said.title}. ${said.text}` : over ? 'That is the end of this line.' : ''
  useEffect(() => { if (spoken) prepare([spoken], []) }, [spoken])
  const base = answer?.fen ?? odd?.fen ?? fen
  const shown = tried ? after(base, tried).fen : base
  const arrows = answer ? (!answer.ok && best ? [arrow(best.uci)] : []) : !odd && myTurn && show && !tried ? [arrow(next.uci)] : []
  const mine = line.filter(isMine).length
  // A better answer is drawn on the position it belongs to.
  const boardFen = answer && !answer.ok ? odd!.fen : shown
  return (
    <div className="table">
      <div><Board fen={boardFen} orientation={side} movable={!busy && !answer && (odd || myTurn) ? color : null} onMove={(u) => void onMove(u)} lastMove={tried ?? (answer?.ok ? answer.uci : odd?.uci) ?? line[ply - 1]?.uci ?? null} arrows={arrows} /></div>
      <aside className="side panel">
        <div className="panel-head">
          <div><button className="back link" onClick={onStop}>Stop practicing</button><h1>{name ?? 'My repertoire'}</h1></div>
        </div>
        <div className="panel-body">
          <div aria-live="polite" className="stack">
            {odd && !answer && <div className="note info"><b>{odd.san} is not in your repertoire</b>{odd.share ? `About ${odd.share} in 100 players choose it here. ` : ''}What do you play against it?</div>}
            {answer && <div className={`note ${answer.ok ? 'good' : 'bad'}`}><b>{answer.ok ? `${answer.san} is a good answer` : `${answer.san} is not the best answer to ${odd!.san}`}</b>{answer.judged.says}
              {best && best.uci !== answer.uci && (answer.ok ? ` Stockfish likes ${best.san} a little more${best.ideas ? `: it ${best.ideas}` : ''}.` : !answer.judged.says.includes(best.san) ? ` ${best.san} was better${best.ideas ? `: it ${best.ideas}` : ''}.` : '')}</div>}
            {answer && adder([odd!.uci, answer.ok || !best ? answer.uci : best.uci], `Add ${odd!.san} and ${answer.ok || !best ? answer.san : best.san} to my repertoire`)}
            {!odd && said && <div className={`note ${said.kind}`}><b>{said.title}</b>{said.text}</div>}
            {!odd && said?.add && adder(said.add, 'Add it to my repertoire')}
            {weak && !odd && (weak.ply >= ply - 2 || over) && <div className="note"><b>Worth another look</b>{weak.text} <Link to={`/practice/repertoire?side=${side}&at=${line.slice(0, weak.ply + 1).map((m) => m.uci).join()}`}>Open this move</Link></div>}
            {busy && <p className="small faint">Checking your move…</p>}
            {!odd && myTurn && !busy && !said && <p className="small faint">{next.hard && <Flag size={12} className="rep-hard" aria-label="Marked as difficult" />} Your move.</p>}
            {over && <div className="note good"><b>{missed.length ? `Finished, with ${missed.length} ${missed.length === 1 ? 'miss' : 'misses'} in ${mine} moves` : 'You know this line'}</b>{missed.length ? `You missed ${missed.map((i) => line[i].san).join(', ')}. You will see ${missed.length === 1 ? 'it' : 'them'} again soon.` : 'It will come back later so that you do not forget it.'}</div>}
          </div>
          {spoken && <Speak text={spoken} />}
          {error && <div className="note bad" role="alert">{error}</div>}
          <MoveList sans={[...steps.slice(0, ply).map((s) => s.san), ...(odd ? [odd.san] : []), ...(answer?.ok ? [answer.san] : [])]} ply={ply + (odd ? 1 : 0) + (answer?.ok ? 1 : 0)} onSelect={() => {}} />
        </div>
        <div className="panel-foot">
          {!odd && myTurn && !show && !busy && <button className="btn quiet" onClick={reveal}>Show me</button>}
          {answer && <button className="btn primary" onClick={() => setOdd(null)}>Back to my line</button>}
          {over && <><button className="btn primary" onClick={() => { onNext().catch(fail) }}>Next line</button><button className="btn" onClick={() => void playOn()}>Play on against a bot</button></>}
        </div>
      </aside>
    </div>
  )
}
