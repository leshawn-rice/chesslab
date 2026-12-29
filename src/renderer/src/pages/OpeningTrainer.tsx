import { useCallback, useEffect, useMemo, useState } from 'react'
import { Chess } from 'chess.js'
import { Link, useNavigate, useParams } from 'react-router-dom'
import type { PracticeReport } from '@shared/api'
import { lineCard, ownCourses, readLine, spotCard, type OpeningCourse } from '@shared/practice'
import { api } from '../api'
import { comesBack, useEffort } from '../comes-back'
import { playSound, prepare } from '../audio'
import { Speak } from '../components/Speak'
import { botNear, useDrill } from '../drill'
import { useApp } from '../state'
import { Board } from '../components/Board'
import { MiniBoard } from '../components/MiniBoard'
import { MoveList } from '../components/MoveList'
import { Back, Bar, Empty, PageHeader, Segmented } from '../components/ui'

type Cards = Pick<PracticeReport, 'openingsDue' | 'openingsSeen'>

function useOpenings() {
  const [data, setData] = useState<{ openings: OpeningCourse[]; cards: Cards } | null>(null)
  const [error, setError] = useState('')
  const load = useCallback(() => { Promise.all([api('practice:content'), api('practice:report'), api('lines:list')]).then(([c, cards, own]) => setData({ openings: [...ownCourses(own), ...c.openings], cards })).catch((e) => setError(e.message)) }, [])
  useEffect(load, [load])
  return { data, error, load }
}

export function Openings() {
  const { data, error } = useOpenings()
  if (!data) return <div className="page">{error ? <div className="note bad" role="alert">{error}</div> : <p className="faint">Loading…</p>}</div>
  return (
    <div className="page">
      <PageHeader title="Opening trainer" sub="Learn a line move by move, then play it from memory. It comes back later so that you do not forget it." back={{ to: '/practice', label: 'Practice' }} />
      <section className="card row">
        <div className="grow"><h2>My repertoire</h2><p className="muted">The openings you play, for each color, with your own branches and notes.</p></div>
        {data.cards.openingsDue.some((x) => x.startsWith('opening:rep:')) && <Link className="tag gold" to="/practice/repertoire/practice">{data.cards.openingsDue.filter((x) => x.startsWith('opening:rep:')).length} due</Link>}
        <Link className="btn" to="/practice/openings/results">My results</Link>
        <Link className="btn primary" to="/practice/repertoire">Open it</Link>
      </section>
      {(['white', 'black'] as const).map((side) => (
        <section key={side} className="section">
          <h2>With {side === 'white' ? 'White' : 'Black'}</h2>
          <div className="courses">
            {data.openings.filter((o) => o.side === side).sort((a, b) => a.level - b.level).map((o) => {
              const ids = o.lines.map((_, i) => lineCard(o, i))
              const seen = ids.filter((x) => data.cards.openingsSeen.includes(x)).length
              const due = [...ids, ...(o.ideas?.spots.map((s) => spotCard(o, s)) ?? [])].filter((x) => data.cards.openingsDue.includes(x)).length
              return (
                <Link key={o.id} to={`/practice/openings/${encodeURIComponent(o.id)}`} className="card course">
                  <MiniBoard fen={readLine(o.lines[0].pgn).at(-1)!.after} orientation={o.side} />
                  <div>
                    <div className="row"><h3 className="grow">{o.name}</h3>{due > 0 && <span className="tag gold">{due} due</span>}</div>
                    <p className="small muted">{o.idea}</p>
                    <div className="push"><span className="small faint">{o.level ? `From about ${o.level}` : 'Your own'}</span></div>
                    <div className="row"><div className="grow"><Bar value={seen} max={ids.length} label={`${o.name} lines practiced`} /></div><span className="small faint num">{seen} of {ids.length} lines</span></div>
                  </div>
                </Link>
              )
            })}
          </div>
        </section>
      ))}
    </div>
  )
}

export function OpeningPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { data, error, load } = useOpenings()
  const opening = data?.openings.find((o) => o.id === id)
  const [picked, setPicked] = useState<number | null>(null)
  if (!data) return <div className="page">{error ? <div className="note bad" role="alert">{error}</div> : <p className="faint">Loading…</p>}</div>
  if (!opening) return <div className="page"><Empty title="That opening does not exist"><Link className="btn" to="/practice/openings">All openings</Link></Empty></div>
  // Due lines first, then new ones.
  const ids = opening.lines.map((_, i) => lineCard(opening, i))
  const first = [ids.findIndex((x) => data.cards.openingsDue.includes(x)), ids.findIndex((x) => !data.cards.openingsSeen.includes(x)), 0].find((i) => i >= 0)!
  const line = Math.min(picked ?? first, opening.lines.length - 1)
  const remove = async () => {
    await api('lines:delete', opening.lines[line].id!)
    if (opening.lines.length === 1) return navigate('/practice/openings')
    setPicked(null)
    load()
  }
  return <LineTrainer key={opening.lines[line].id ?? line} onRemove={opening.lines[line].id ? remove : undefined} opening={opening} line={line} known={data.cards.openingsSeen.includes(ids[line])} onLine={setPicked} />
}

function LineTrainer({ opening, line, known, onLine, onRemove }: { onRemove?: () => Promise<void>; opening: OpeningCourse; line: number; known: boolean; onLine: (i: number) => void }) {
  const { bots } = useApp()
  const { start, myRating } = useDrill()
  const moves = useMemo(() => readLine(opening.lines[line].pgn), [opening, line])
  const [memory, setMemory] = useState(known)
  const [ply, setPly] = useState(0)
  const [wrong, setWrong] = useState<string | null>(null)
  const [helped, setHelped] = useState(false)
  const [misses, setMisses] = useState(0)
  const [back, setBack] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [removing, setRemoving] = useState(false)
  const effort = useEffort()
  useEffect(() => effort.begin(), [memory])
  const color = opening.side === 'white' ? 'w' : 'b'
  const over = ply >= moves.length
  const next = moves[ply]
  const myTurn = !over && (ply % 2 === 0) === (color === 'w')
  const fen = ply ? moves[ply - 1].after : moves[0].before

  useEffect(() => {
    if (over || myTurn) return
    const t = setTimeout(() => setPly(ply + 1), 600)
    return () => clearTimeout(t)
  }, [ply, over, myTurn, memory])
  useEffect(() => {
    if (!wrong) return
    const t = setTimeout(() => setWrong(null), 800)
    return () => clearTimeout(t)
  }, [wrong])
  useEffect(() => { if (over) playSound('correct', 0.15) }, [over])

  const save = (ok: boolean) => { setBack(null); api('practice:record', { kind: 'opening', ref: lineCard(opening, line), themes: ['opening'], ok, ms: effort.ms(), steps: moves.filter((_, i) => (i % 2 === 0) === (color === 'w')).length }).then(({ due }) => setBack(comesBack(due))).catch((e) => setError(`This result could not be saved. ${e.message}`)) }
  const onMove = (uci: string) => {
    if (uci !== next.uci) { playSound('wrong', 0.15); setWrong(uci); if (!helped) setMisses(misses + 1); return setHelped(true) }
    setHelped(false); setPly(ply + 1)
    // Only playing from memory shows whether the line is known.
    if (memory && ply + 1 >= moves.length) save(misses === 0)
  }
  const again = (fromMemory: boolean) => { effort.begin(); setMemory(fromMemory); setPly(0); setMisses(0); setHelped(false); setWrong(null); setError('') }
  const playOn = () => start({
    startFen: moves[0].before, moves: moves.map((m) => m.uci), color, ...botNear(bots, myRating),
    drill: { id: `opening-${opening.id}`.slice(0, 100), title: `${opening.name}: ${opening.lines[line].name}`, goal: 'play', area: 'opening', brief: 'The opening is over. Now use your position.', plan: [opening.idea] }
  }).catch((e) => setError(e.message))

  const show = !memory || helped
  const mine = moves.slice(0, ply).findLast((_, i) => (i % 2 === 0) === (color === 'w'))
  const saying = (m: { san: string; note?: string | null }) => `${m.san}. ${m.note ?? ''}`
  const spoken = helped ? `This line plays ${next.san}. ${next.note ?? ''}` : over ? 'That is the whole line.' : mine ? saying(mine) : opening.idea
  useEffect(() => {
    const coming = moves.filter((_, i) => i >= ply && (i % 2 === 0) === (color === 'w')).slice(0, 2).map(saying)
    prepare([spoken], coming.length ? coming : ['That is the whole line.'])
  }, [spoken])
  let shown = fen
  if (wrong) { const g = new Chess(fen); g.move(wrong); shown = g.fen() }
  return (
    <div className="table">
      <div><Board fen={shown} orientation={opening.side} movable={myTurn && !wrong ? color : null} onMove={onMove} lastMove={wrong ?? moves[ply - 1]?.uci} arrows={myTurn && show && !wrong ? [{ from: next.uci.slice(0, 2), to: next.uci.slice(2, 4) }] : []} /></div>
      <aside className="side panel">
        <div className="panel-head">
        <div><Back to="/practice/openings" label="Opening trainer" /><h1>{opening.name}</h1></div>
        <label className="field">Line
          <select value={line} onChange={(e) => onLine(Number(e.target.value))}>{opening.lines.map((l, i) => <option key={l.name} value={i}>{l.name}</option>)}</select>
        </label>
        <Segmented fill label="How to practice" value={memory ? 'memory' : 'learn'} onChange={(v) => again(v === 'memory')} options={[['learn', 'Learn it'], ['memory', 'From memory']]} />
        </div>
        <div className="panel-body">
        <div aria-live="polite" className="stack">
          {ply < 2 && !helped && <p className="prose">{opening.idea}</p>}
          {mine && !helped && <div className="note"><b>{mine.san}</b>{mine.note ?? 'Part of the main plan.'}</div>}
          {helped && <div className="note bad"><b>This line plays {next.san}</b>{next.note ?? 'Other moves may be fine, but this is the one to learn here.'}</div>}
          {over && <div className="note good"><b>{memory ? (misses ? `Finished, with ${misses} ${misses === 1 ? 'miss' : 'misses'}` : 'You know this line') : 'That is the whole line'}</b>{memory ? back : 'Now try it from memory.'}</div>}
          {!over && myTurn && !helped && <p className="small faint">{memory ? 'Your move.' : 'Play the move the arrow shows.'}</p>}
        </div>
        <Speak text={spoken} />
        {opening.ideas && <Link className="btn sm start" to={`/practice/openings/${encodeURIComponent(opening.id)}/ideas`}>Plans and traps</Link>}
        {error && <div className="note bad" role="alert">{error}</div>}
        {onRemove && (removing
          ? <div className="row"><span className="grow small muted">Delete this line?</span><button className="btn sm quiet" onClick={() => setRemoving(false)}>Keep</button><button className="btn sm danger" onClick={() => onRemove().catch((e) => setError((e as Error).message))}>Yes, delete</button></div>
          : <button className="btn sm quiet start" onClick={() => setRemoving(true)}>Delete this line</button>)}
        <MoveList sans={moves.slice(0, ply).map((m) => m.san)} ply={ply} onSelect={() => {}} />
        </div>
        {over && (
          <div className="panel-foot">
            {!memory && <button className="btn primary" onClick={() => again(true)}>Play it from memory</button>}
            {memory && misses > 0 && <button className="btn primary" onClick={() => again(true)}>Try again</button>}
            {memory && !misses && line + 1 < opening.lines.length && <button className="btn primary" onClick={() => onLine(line + 1)}>Next line</button>}
            <button className="btn" onClick={playOn}>Play on against a bot</button>
          </div>
        )}
      </aside>
    </div>
  )
}
