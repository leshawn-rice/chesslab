import { useEffect, useMemo, useState } from 'react'
import { Chess } from 'chess.js'
import { describePlan, levelFor, openingChoices, settleSide, sideFor, STYLE_LIMIT, STYLES, type PlanDraft } from '@shared/plan'
import { setUp, type PracticeContent } from '@shared/practice'
import { api } from '../api'
import { useDrill } from '../drill'
import { useApp } from '../state'
import { Segmented } from './ui'

const NOTHING: PlanDraft = { opening: null, position: null, color: null, style: null, level: null }

/** Sets up a game with the coach, from a request in plain words or from the lists. */
export function PlanGame() {
  const { bots, settings } = useApp()
  const { start, myRating } = useDrill()
  const [practice, setPractice] = useState<PracticeContent | null>(null)
  const [draft, setDraft] = useState(NOTHING)
  const [request, setRequest] = useState('')
  const [busy, setBusy] = useState(false)
  const [remark, setRemark] = useState('')
  const [error, setError] = useState('')
  const on = !!settings.coachModel && !!settings.coachUrl
  useEffect(() => { api('practice:content').then(setPractice).catch((e) => setError((e as Error).message)) }, [])
  const choices = useMemo(() => (practice ? openingChoices(practice) : []), [practice])
  if (!practice) return error ? <div className="note bad" role="alert">{error}</div> : null

  const usual = Math.round(Math.min(2200, Math.max(400, myRating)) / 100) * 100
  const level = levelFor(draft, usual)
  const side = sideFor(draft, choices, practice)
  const says = describePlan(draft, choices, practice, usual)
  const change = (d: Partial<PlanDraft>) => { setDraft({ ...draft, ...d }); setRemark('') }

  const ask = async () => {
    if (!request.trim() || busy) return
    setBusy(true); setError(''); setRemark('')
    try {
      const r = await api('coach:plan', request.trim())
      const matched = r && (r.draft.opening || r.draft.position || r.draft.style || r.draft.level || r.draft.color)
      if (r) setDraft(r.draft)
      setRemark(!matched ? 'I could not match that to anything I can set up. Pick something close from the lists below, or try other words.' : r.exact ? '' : 'I do not have exactly that. This is the closest I can do.')
    } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  const go = async () => {
    const coach = bots.find((b) => b.id === 'coach')!
    const p = practice.positions.find((x) => x.id === draft.position)
    const at = p ? setUp(p) : { startFen: new Chess().fen(), moves: [] }
    const settled = settleSide(draft)
    const color = sideFor(settled, choices, practice) === 'b' ? 'b' : 'w'
    const plan = { says: describePlan(settled, choices, practice, usual), ...(draft.opening && !p ? { opening: draft.opening } : {}), ...(draft.style ? { style: draft.style } : {}) }
    try {
      await start({ startFen: at.startFen, moves: at.moves, color, bot: coach, rating: level, plan, drill: p && { id: p.id, title: p.title, goal: p.goal, area: p.kind, brief: p.brief, plan: p.plan } })
    } catch (e) { setError((e as Error).message) }
  }
  const positions = (kind: 'endgame' | 'middlegame') => practice.positions.filter((p) => p.kind === kind).map((p) => <option key={p.id} value={`p:${p.id}`}>{p.title}</option>)
  return (
    <section className="card stack" style={{ gap: 14 }} aria-label="Play the coach">
      <h2>Play the coach</h2>
      {on && (
        <form className="row" onSubmit={(e) => { e.preventDefault(); void ask() }}>
          <input className="grow" aria-label="What do you want to practice?" placeholder="I want to practice the Italian Game" maxLength={500} value={request} onChange={(e) => setRequest(e.target.value)} />
          <button className="btn" disabled={busy || !request.trim()}>{busy ? 'Thinking…' : 'Set it up'}</button>
        </form>
      )}
      <div className="plan-fields">
        <label className="field">Practice
          <select value={draft.position ? `p:${draft.position}` : draft.opening ? `o:${draft.opening}` : ''} onChange={(e) => { const v = e.target.value; change({ opening: v.startsWith('o:') ? v.slice(2) : null, position: v.startsWith('p:') ? v.slice(2) : null, color: draft.color === 'random' ? 'random' : null }) }}>
            <option value="">A normal game</option>
            <optgroup label="Openings">{choices.map((c) => <option key={c.name} value={`o:${c.name}`}>{c.name}</option>)}</optgroup>
            <optgroup label="Middlegames">{positions('middlegame')}</optgroup>
            <optgroup label="Endgames">{positions('endgame')}</optgroup>
          </select>
        </label>
        <label className="field">How the coach plays
          <select value={draft.style ?? ''} onChange={(e) => change({ style: (e.target.value || null) as PlanDraft['style'] })}>
            <option value="">No special style</option>
            {STYLES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <label className="field"><span className="row"><span className="grow">Coach’s level</span><b className="num">{level}</b></span>
          <input type="range" aria-label="Coach’s level" min={400} max={draft.style ? STYLE_LIMIT : 2200} step={draft.style ? 50 : 100} value={level} onChange={(e) => change({ level: Number(e.target.value) })} />
        </label>
        {!draft.position && <div className="field">You play<Segmented fill label="You play" value={side} onChange={(c) => change({ color: c })} options={[['w', 'White'], ['b', 'Black'], ['random', 'Random']]} /></div>}
      </div>
      {draft.style && <p className="small faint">With a style, the coach plays at up to {STYLE_LIMIT}.</p>}
      {error && <div className="note bad" role="alert">{error}</div>}
      <div className="note info" role="status"><b>Coach</b>{remark && `${remark} `}{says}</div>
      <button className="btn primary" style={{ alignSelf: 'start' }} disabled={busy} onClick={() => void go()}>Start game</button>
    </section>
  )
}
